import { NextRequest, NextResponse } from 'next/server'
import { awardXP } from '@/lib/gamification/xp'
import { saveResearchToLibrary } from '@/lib/library'
import { logAiCredit } from '@/lib/ai-credit-logger'
import { prisma } from '@/lib/prismaClient'
import { callGeminiWithRetry } from '@/lib/ai-with-retry'
import { getStudentSession } from '@/lib/student-session'
import { authorizeStudentResource } from '@/lib/student-resource-auth'
import { checkStudentQuerySafety } from '@/lib/safety-guard'
import { sendEmail } from '@/lib/email'
import { createNotification } from '@/lib/notifications'

export const dynamic = 'force-dynamic'

type ResearchSource = {
  title: string
  url: string
  publisher?: string
  type?: string
}

function cleanJsonResponse(text: string): string {
  return text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim()
}

function normalizeSources(raw: unknown): ResearchSource[] {
  if (!Array.isArray(raw)) return []

  return raw
    .map((item: any) => ({
      title: String(item?.title || 'Source'),
      url: String(item?.url || ''),
      publisher: item?.publisher ? String(item.publisher) : '',
      type: item?.type ? String(item.type) : 'website',
    }))
    .filter((source) => source.url.startsWith('http'))
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json() as {
      studentId?: unknown
      query?: unknown
      subject?: unknown
      voiceInput?: unknown
    }
    const query = typeof body.query === 'string' ? body.query.trim() : ''
    if (!query) {
      return NextResponse.json({ error: 'Query is required' }, { status: 400 })
    }

    const studentSession = await getStudentSession()
    const requestedStudentId =
      typeof body.studentId === 'string' ? body.studentId.trim() : ''
    const studentId = studentSession?.userId || requestedStudentId
    if (!studentId) {
      return NextResponse.json({ error: 'studentId is required' }, { status: 400 })
    }

    const access = await authorizeStudentResource(studentId)
    if (!access.authorized) return access.response
    const subject = typeof body.subject === 'string' ? body.subject : ''

    const student = await prisma.user.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        name: true,
        grade: true,
        curriculum: true,
        parentEmail: true,
      },
    })
    if (!student) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const safety = await checkStudentQuerySafety(
      query,
      student.grade,
      student.curriculum,
    )
    if (safety.blocked) {
      const savedQuery = await prisma.searchQuery.create({
        data: {
          studentId,
          query,
          subject: subject || null,
          voiceInput: body.voiceInput === true,
          isFlagged: true,
          flagReason: `${safety.category}: ${safety.reason}`.slice(0, 200),
        },
      })

      if (student.parentEmail?.trim()) {
        const parentEmail = student.parentEmail.trim()
        const parent = await prisma.user.findFirst({
          where: {
            role: 'PARENT',
            email: {
              equals: parentEmail,
              mode: 'insensitive',
            },
          },
          select: { id: true },
        })

        if (parent) {
          await createNotification({
            userId: parent.id,
            userRole: 'PARENT',
            priority: 'high',
            category: 'system',
            title: 'Safety Alert: Restricted Query Blocked',
            body: `${student.name} (Grade ${student.grade ?? 'N/A'}) submitted a flagged query: "${query}"`,
            href: '/parent/warnings',
          })
        }

        const timestamp = new Date().toISOString()
        try {
          await sendEmail({
            to: parentEmail,
            subject: `Safety alert for ${student.name}`,
            html: `
              <div style="font-family:sans-serif;max-width:520px;margin:0 auto">
                <h2 style="color:#b91c1c">Safety Alert: Restricted Query Blocked</h2>
                <p><strong>Student:</strong> ${student.name}</p>
                <p><strong>Timestamp:</strong> ${timestamp}</p>
                <p><strong>Query:</strong> ${query.replace(/[&<>]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char] ?? char)}</p>
                <p><strong>Flag reason:</strong> ${safety.category}: ${safety.reason}</p>
              </div>`,
          })
        } catch (emailError) {
          console.error('[POST /api/search] Parent safety email failed:', emailError)
        }
      }

      console.warn('[POST /api/search] Blocked flagged query:', {
        queryId: savedQuery.id,
        studentId: savedQuery.studentId,
        isFlagged: savedQuery.isFlagged,
        flagReason: savedQuery.flagReason,
        category: safety.category,
      })
      return NextResponse.json({
        blocked: true,
        warning: 'This question violates academic safety guidelines or is outside your grade curriculum. Your parent/guardian has been notified.',
        reason: safety.reason,
      }, { status: 422 })
    }

    const board = access.student.curriculum || 'CBSE'
    const grade = access.student.grade ? String(access.student.grade) : '9'
    const prompt = `
You are a ${board} Grade ${grade} ${subject || 'General'} teacher.
Answer this student query: "${query}"

Provide a clear, grade-appropriate explanation.

Return ONLY valid JSON, no markdown:
{
  "response": "Your detailed explanation here",
  "summary": "One sentence summary",
  "sources": [
    {
      "title": "Source title",
      "url": "https://actual-url.com",
      "publisher": "Publisher name",
      "type": "article|textbook|video|website"
    }
  ],
  "key_concepts": ["concept1", "concept2"],
  "grade_note": "Why this is appropriate for Grade ${grade}"
}

Rules for sources:
- Include 2-4 real, verifiable sources only
- Sources must directly relate to "${query}"
- Prefer: Khan Academy, NCERT, BBC Bitesize, National Geographic, Britannica, Wikipedia
- For CBSE/ICSE: include ncert.nic.in when relevant
- NEVER invent URLs — only use real domains
- If unsure of exact URL, use the homepage domain e.g. https://www.khanacademy.org
`

    let response = ''
    let summary = ''
    let keyConcepts: string[] = []
    let sources: ResearchSource[] = []

    try {
      const result = await callGeminiWithRetry(prompt, 2048)
      const parsed = JSON.parse(cleanJsonResponse(result.text))

      response = String(parsed?.response || '').trim()
      summary = String(parsed?.summary || '').trim()
      keyConcepts = Array.isArray(parsed?.key_concepts)
        ? parsed.key_concepts.map((concept: unknown) => String(concept))
        : []
      sources = normalizeSources(parsed?.sources)
      if (!response) throw new Error('Empty response in Gemini payload')

      const promptTokens = Math.ceil(prompt.length / 4)
      const completionTokens = Math.ceil(result.text.length / 4)
      logAiCredit({
        userId: studentId,
        userRole: 'STUDENT',
        feature: 'QUERY',
        promptTokens,
        completionTokens,
      }).catch(console.error)
    } catch (error) {
      console.error('[POST /api/search] Gemini API error:', error)
      response = `I could not fetch a complete research response right now for ${subject || 'this topic'}. Please try again in a moment.`
      summary = 'Research service temporarily unavailable.'
      keyConcepts = []
      sources = []
    }

    const savedQuery = await prisma.searchQuery.create({
      data: {
        studentId,
        query,
        subject: subject || null,
        voiceInput: body.voiceInput === true,
      },
    })

    awardXP(studentId, 'RESEARCH_QUERY', savedQuery.id.toString()).catch(() => {})

    await prisma.searchResponse.create({
      data: {
        queryId: savedQuery.id,
        response,
        resourceLinks: sources.map((source) => JSON.stringify({
          title: source.title,
          publisher: source.publisher || '',
          type: source.type || 'website',
        })),
        sourceLinks: sources.map((source) => source.url),
      },
    })

    saveResearchToLibrary({
      grade: String(access.student.grade ?? 10),
      board: String(access.student.curriculum ?? 'CBSE'),
      subjectId: String(subject || 'general'),
      query,
      response,
      queryId: savedQuery.id,
    }).catch(console.error)

    return NextResponse.json({
      queryId: savedQuery.id,
      response,
      summary,
      sources,
      keyConcepts,
      message: 'Search completed successfully',
    }, { status: 201 })
  } catch (error) {
    console.error('[POST /api/search] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
