import { NextRequest, NextResponse } from 'next/server'
import { callGeminiWithRetry } from '@/lib/ai-with-retry'
import { prisma } from '@/lib/prismaClient'
import { getSubjectLabel } from '@/lib/subjects/config'
import { buildStudentPrompt, normaliseGrade } from '@/lib/ai-prompt-builder'
import { checkStudentQuerySafety } from '@/lib/safety-guard'
import { prisma as safetyPrisma } from '@/lib/prismaClient'
import { getStudentSession } from '@/lib/student-session'
import { authorizeStudentResource } from '@/lib/student-resource-auth'
import { sendEmail } from '@/lib/email'
import { createNotification } from '@/lib/notifications'

type TutorFormat = 'summary' | 'step-by-step' | 'flashcards'
type TutorDepth = 'simple' | 'medium' | 'detailed'
type TutorTab = 'solution' | 'examples' | 'practice'

function normalizeFormat(value: string): TutorFormat {
  if (value === 'flashcards') return 'flashcards'
  if (value === 'step-by-step') return 'step-by-step'
  return 'summary'
}

function normalizeDepth(value: string): TutorDepth {
  if (value === 'simple') return 'simple'
  if (value === 'detailed') return 'detailed'
  return 'medium'
}

function normalizeTab(value: string): TutorTab {
  if (value === 'examples') return 'examples'
  if (value === 'practice') return 'practice'
  return 'solution'
}

function parseFlashcards(text: string): Array<{ front: string; back: string }> {
  return text
    .split('---')
    .map((block) => {
      const frontMatch = block.match(/FRONT:\s*([\s\S]*?)(?:\nBACK:|$)/i)
      const backMatch = block.match(/BACK:\s*([\s\S]*?)$/i)
      return {
        front: frontMatch?.[1]?.trim() ?? '',
        back: backMatch?.[1]?.trim() ?? '',
      }
    })
    .filter((card) => card.front.length > 0 && card.back.length > 0)
}

function parseSources(text: string): string[] {
  const marker = /sources?|further reading/i
  if (!marker.test(text)) return []

  const lines = text.split('\n').map((line) => line.trim())
  const startIndex = lines.findIndex((line) => marker.test(line))
  if (startIndex < 0) return []

  return lines
    .slice(startIndex + 1)
    .filter((line) => line.length > 0)
    .filter((line) => /^[-*\d\.]/.test(line))
    .map((line) => line.replace(/^[-*\d\.\s]+/, '').trim())
    .filter(Boolean)
    .slice(0, 6)
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      query?: string
      childId?: string
      grade?: string
      board?: string
      subject?: string
      format?: string
      depth?: string
      includeDiagrams?: boolean
      showSteps?: boolean
      citeSources?: boolean
      activeTab?: string
    }

    const query = String(body.query ?? '').trim()
    if (!query) {
      return NextResponse.json({ error: 'Query is required' }, { status: 400 })
    }

    const requestedChildId = String(body.childId ?? request.headers.get('x-user-id') ?? '').trim()
    const studentSession = await getStudentSession()
    const childId = studentSession?.userId || requestedChildId
    if (!childId) {
      return NextResponse.json({ error: 'childId is required' }, { status: 400 })
    }

    const access = await authorizeStudentResource(childId)
    if (!access.authorized) return access.response

    const student = await safetyPrisma.user.findUnique({
      where: { id: childId },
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
      const savedQuery = await safetyPrisma.searchQuery.create({
        data: {
          studentId: childId,
          query,
          subject: String(body.subject ?? '').trim() || null,
          isFlagged: true,
          flagReason: `${safety.category}: ${safety.reason}`.slice(0, 200),
        },
      })
      console.warn('[AI-Tutor] Blocked flagged query:', {
        queryId: savedQuery.id,
        studentId: savedQuery.studentId,
        isFlagged: savedQuery.isFlagged,
        flagReason: savedQuery.flagReason,
        category: safety.category,
      })

      if (student.parentEmail?.trim()) {
        const parentEmail = student.parentEmail.trim()
        const parent = await safetyPrisma.user.findFirst({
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
          console.error('[AI-Tutor] Parent safety email failed:', emailError)
        }
      }

      return NextResponse.json({
        blocked: true,
        warning: 'This question violates academic safety guidelines or is outside your grade curriculum. Your parent/guardian has been notified.',
        reason: safety.reason,
      }, { status: 422 })
    }

    const grade = String(student.grade ?? body.grade ?? 'Grade 9').replace(/[^\d]/g, '') || '9'
    const board = String(student.curriculum ?? body.board ?? 'CBSE').trim() || 'CBSE'
    const subject = String(body.subject ?? '').trim() || 'General'

    const format = normalizeFormat(String(body.format ?? 'summary').toLowerCase())
    const depth = normalizeDepth(String(body.depth ?? 'medium').toLowerCase())
    const activeTab = normalizeTab(String(body.activeTab ?? 'solution').toLowerCase())

    const includeDiagrams = Boolean(body.includeDiagrams)
    const showSteps = Boolean(body.showSteps)
    const citeSources = Boolean(body.citeSources)

    const prefs = childId
      ? await prisma.studentPreferences.findUnique({
          where: { childId },
          select: { responseLanguage: true },
        })
      : null
    const responseLanguage = prefs?.responseLanguage ?? 'en'

    const subjectLabel = getSubjectLabel(subject) || subject

    const formatInstructions: Record<TutorFormat, string> = {
      summary: 'Provide a concise summary with key points in bullet format.',
      'step-by-step': 'Provide a detailed step-by-step explanation. Number each step clearly.',
      flashcards: [
        'Generate 5-8 flashcard pairs.',
        'Format each card exactly as:',
        'FRONT: [concept or question]',
        'BACK: [explanation or answer]',
        'Separate cards with ---',
      ].join('\n'),
    }

    const depthInstructions: Record<TutorDepth, string> = {
      simple: 'Use very simple language, short sentences, and beginner-friendly wording.',
      medium: 'Use clear educational language with brief explanations.',
      detailed: 'Provide in-depth explanation with technical details and concept connections.',
    }

    const tabInstructions: Record<TutorTab, string> = {
      solution: 'Focus on solving this question directly and clearly.',
      examples: 'Provide 2-3 worked examples that illustrate this concept.',
      practice: 'Provide 3-5 practice questions with short answers at the end.',
    }

    const extras: string[] = []
    if (includeDiagrams) {
      extras.push('Where useful, include a simple text-based diagram or ASCII visual.')
    }
    if (showSteps) {
      extras.push('Show all intermediate steps explicitly.')
    }
    if (citeSources) {
      extras.push('End your response with a section titled "Further Reading" and list 2-3 trustworthy references.')
    }

    const prompt = buildStudentPrompt({
      grade: normaliseGrade(grade),
      board,
      subject: subjectLabel,
      topic: subjectLabel,
      taskType: 'RESEARCH',
      query,
      responseLanguage,
    })

    const result = await callGeminiWithRetry(prompt, 2000)
    const text = String(result.text ?? '').trim()

    const flashcards = format === 'flashcards' ? parseFlashcards(text) : []
    const sources = citeSources ? parseSources(text) : []

    const words = text.split(/\s+/).filter(Boolean).length
    const confidence = Math.min(95, Math.max(70, words > 220 ? 91 : words > 120 ? 82 : 72))

    return NextResponse.json({
      text,
      confidence,
      format,
      flashcards,
      sources,
    })
  } catch (error) {
    console.error('[AI-Tutor]', error)
    return NextResponse.json({ error: 'AI tutor request failed' }, { status: 500 })
  }
}
