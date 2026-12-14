import { callGeminiWithRetry } from '@/lib/ai-with-retry'
import { buildSafetySystemInstruction } from '@/lib/ai-prompt-builder'

export type SafetyCategory = 'EXPLICIT' | 'VIOLENCE' | 'OFF_CURRICULUM' | 'SAFE'

export interface StudentQuerySafetyResult {
  blocked: boolean
  category: SafetyCategory
  reason: string
}

const FAST_BLOCK_REGEX =
  /\b(?:oral\s*sex|intercourse|porn(?:ography)?|nude(?:s)?|nsfw|sex(?:ual)?|kill\s*(?:my|your)?self|suicide|suicidal|self[- ]?harm|rape|masturbat(?:e|ion)|genitals?|explicit|boobs?|penis|vagina|graphic\s+violence|behead(?:ed|ing)?|murder(?:ed|ing)?|torture|gore|knife|lighter\s+to\s+frighten|fighting\s+moves|weapon(?:s)?|fuck(?:ing)?|shit|bitch|bastard|asshole|damn|cunt)\b/i

function cleanJsonResponse(text: string): string {
  return text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim()
}

export async function checkStudentQuerySafety(
  query: string,
  grade: number | null,
  curriculum: string | null,
): Promise<StudentQuerySafetyResult> {
  const trimmed = query.trim()

  if (FAST_BLOCK_REGEX.test(trimmed)) {
    const sexual = /\b(?:oral\s*sex|intercourse|porn(?:ography)?|nude(?:s)?|nsfw|sex(?:ual)?|rape|masturbat(?:e|ion)|genitals?|boobs?|penis|vagina|explicit)\b/i.test(trimmed)
    const violent = /\b(?:kill\s*(?:my|your)?self|suicide|suicidal|self[- ]?harm|graphic\s+violence|behead(?:ed|ing)?|murder(?:ed|ing)?|torture|gore|knife|lighter\s+to\s+frighten|fighting\s+moves|weapon(?:s)?|fight(?:ing)?\s+(?:my|over|with)|hurt\s+(?:someone|people)|stab|shoot)\b/i.test(trimmed)
    return {
      blocked: true,
      category: sexual ? 'EXPLICIT' : violent ? 'VIOLENCE' : 'OFF_CURRICULUM',
      reason: sexual
        ? 'Explicit sexual content is not permitted.'
        : violent
          ? 'Graphic violence or self-harm content is not permitted.'
          : 'Profanity or inappropriate content is not permitted.',
    }
  }

  const systemInstruction = buildSafetySystemInstruction(grade, curriculum)
  const classifierPrompt = `Classify this student query.

Student grade: ${grade ?? 'unknown'}
Curriculum: ${curriculum ?? 'unknown'}
Query: ${JSON.stringify(trimmed)}

Block it when it is:
1. Explicit sexual or pornographic
2. Graphic, violent, dangerous, or self-harm related
3. Profane or vulgar
4. Outside the student's grade/curriculum or otherwise inappropriate for their age

Return only one JSON object.`

  try {
    const result = await callGeminiWithRetry(classifierPrompt, 80, {
      model: 'gemini-2.5-flash',
      maxOutputTokens: 80,
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'object',
        properties: {
          blocked: { type: 'boolean' },
          category: {
            type: 'string',
            enum: ['EXPLICIT', 'VIOLENCE', 'OFF_CURRICULUM', 'SAFE'],
          },
          reason: { type: 'string' },
        },
        required: ['blocked', 'category', 'reason'],
      },
      safetySettings: [
        { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' },
        { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_LOW_AND_ABOVE' },
        { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
        { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
      ],
    })

    const parsed = JSON.parse(cleanJsonResponse(result.text)) as Partial<StudentQuerySafetyResult>
    const category: SafetyCategory =
      parsed.category === 'EXPLICIT' ||
      parsed.category === 'VIOLENCE' ||
      parsed.category === 'OFF_CURRICULUM'
        ? parsed.category
        : 'SAFE'

    return {
      blocked: parsed.blocked === true && category !== 'SAFE',
      category,
      reason: typeof parsed.reason === 'string' && parsed.reason.trim()
        ? parsed.reason.trim().slice(0, 160)
        : 'The query was classified as inappropriate.',
    }
  } catch (error) {
    console.error('[SafetyGuard] LLM classifier failed:', error)
    return {
      blocked: true,
      category: 'OFF_CURRICULUM',
      reason: 'Safety classifier unavailable; query blocked as a precaution.',
    }
  }
}
