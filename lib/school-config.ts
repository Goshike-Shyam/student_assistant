import type { Board } from '@/lib/academic-year'

// PLACEHOLDERS, confirm with owner
export const DEFAULT_TRIAL_DAYS = 14
export const DEFAULT_TRIAL_SEAT_CAP = 50
export const SETUP_LINK_DAYS = 7

export const TERMS_VERSION = 'v1'
export const SIGNUP_LINK_HOURS = 48
// DRAFT: legal review before launch.
export const CONSENT_TEXT =
  'I confirm that I am authorised to register this school, that the school accepts the Terms of Service and Privacy Policy, and that the school will obtain any parental consent required by law before students under 18 use Student Assistant.'

export const SCHOOL_BOARDS = [
  'CBSE',
  'ICSE',
  'STATE_BOARD',
  'COMMON_CORE',
  'OTHER',
] as const satisfies readonly Board[]
