export const SCHOOL_EMAIL_TYPES = [
  'SCHOOL_WELCOME',
  'SETUP_LINK',
  'TEACHER_REQUEST_PENDING',
  'TEACHER_DECISION',
  'LINK_REQUEST_PENDING',
  'LINK_REQUEST_DECISION',
  'LINK_PLATFORM_QUEUE',
  'TRIAL_REMINDER',
  'LICENCE_REMINDER',
  'SEAT_ALERT',
  'ROLLOVER_DONE',
  'ADMIN_PASSWORD_RESET',
] as const

export type SchoolEmailType = (typeof SCHOOL_EMAIL_TYPES)[number]

export interface SchoolEmailTemplateInput {
  type: SchoolEmailType
  schoolName: string
  message: string
  url?: string
  linkText?: string
}

export interface RenderedSchoolEmail {
  subject: string
  html: string
  text: string
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const SUBJECTS: Record<SchoolEmailType, string> = {
  SCHOOL_WELCOME: 'Welcome to Student Assistant',
  SETUP_LINK: 'Your school setup link',
  TEACHER_REQUEST_PENDING: 'A teacher is waiting for your decision',
  TEACHER_DECISION: 'Your teacher request has been decided',
  LINK_REQUEST_PENDING: 'A school link request needs your review',
  LINK_REQUEST_DECISION: 'Your school link request has been decided',
  LINK_PLATFORM_QUEUE: 'A school link request needs platform review',
  TRIAL_REMINDER: 'A reminder about your school trial',
  LICENCE_REMINDER: 'A reminder about your school licence',
  SEAT_ALERT: 'Your school is nearing its student seat limit',
  ROLLOVER_DONE: 'Your academic year rollover is complete',
  ADMIN_PASSWORD_RESET: 'Reset your school administrator password',
}

export function renderSchoolEmail(input: SchoolEmailTemplateInput): RenderedSchoolEmail {
  const schoolName = escapeHtml(input.schoolName)
  const message = escapeHtml(input.message)
  const link = input.url ? escapeHtml(input.url) : null
  const linkText = escapeHtml(input.linkText ?? 'Open Student Assistant')
  const title = escapeHtml(SUBJECTS[input.type])
  const linkHtml = link
    ? `<p style="margin:24px 0"><a href="${link}" style="display:inline-block;background:#174ea6;color:#ffffff;padding:12px 18px;text-decoration:underline;border-radius:4px">${linkText}</a></p><p style="font-size:14px;line-height:1.5">If the button does not work, copy this address into your browser:<br><a href="${link}" style="color:#174ea6;word-break:break-all">${link}</a></p>`
    : ''
  const footer = `You received this because you manage ${schoolName} on Student Assistant (Veda AI).`
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#f4f6f8;color:#17212b;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f6f8;padding:24px 8px"><tr><td align="center"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#ffffff"><tr><td style="padding:28px"><p style="margin:0 0 16px;color:#174ea6;font-size:14px;font-weight:bold">Student Assistant</p><h1 style="margin:0 0 20px;font-size:24px;line-height:1.3;color:#17212b">${title}</h1><p style="margin:0 0 16px">${message}</p>${linkHtml}<p style="margin:28px 0 0;padding-top:16px;border-top:1px solid #d9e0e7;color:#45515d;font-size:14px">${footer}</p></td></tr></table></td></tr></table></body></html>`
  const text = `${SUBJECTS[input.type]}\n\n${input.message}${input.url ? `\n\n${input.linkText ?? 'Open Student Assistant'}: ${input.url}` : ''}\n\n${footer}`
  return { subject: SUBJECTS[input.type], html, text }
}
