import { NextRequest, NextResponse } from 'next/server'
import { awardXP } from '@/lib/gamification/xp'
import { saveResearchToLibrary } from '@/lib/library'
import { logAiCredit } from '@/lib/ai-credit-logger'
import { prisma } from '@/lib/prismaClient'
import { callGeminiWithRetry } from '@/lib/ai-with-retry'
import { getStudentSession } from '@/lib/student-session'
import { authorizeStudentResource } from '@/lib/student-resource-auth'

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
    const studentId = requestedStudentId || studentSession?.userId
    if (!studentId) {
      return NextResponse.json({ error: 'studentId is required' }, { status: 400 })
    }

    const access = await authorizeStudentResource(studentId)
    if (!access.authorized) return access.response

    const subject = typeof body.subject === 'string' ? body.subject : ''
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
