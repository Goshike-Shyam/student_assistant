import { NextResponse } from 'next/server'
import { SchoolJoinError } from '@/lib/school-join'

export const INVALID_JOIN_MESSAGE =
  'This link or code is invalid or has expired. Please ask your school for a new one.'

const fieldErrors: Partial<Record<SchoolJoinError['code'], { field: string; message: string }>> = {
  INVALID_NAME: { field: 'name', message: 'Enter your name using 2 to 100 characters.' },
  INVALID_ADMISSION_NO: {
    field: 'admissionNo',
    message: 'Enter an admission number using letters, numbers, /, _ or -.',
  },
  INVALID_EMAIL: { field: 'email', message: 'Enter a valid email address.' },
  INVALID_PASSWORD: {
    field: 'password',
    message: 'Password must be at least 8 characters and contain a letter and a number.',
  },
  INVALID_TEACHER_PASSWORD: {
    field: 'password',
    message: 'Password must be at least 12 characters and include an uppercase letter, a number, and a symbol.',
  },
  NOTICE_REQUIRED: {
    field: 'noticeAccepted',
    message: 'Please accept the school notice before joining.',
  },
  SECTION_REQUIRED: {
    field: 'sectionId',
    message: 'Choose a section from the current academic year.',
  },
}

export function schoolJoinErrorResponse(error: unknown): NextResponse {
  if (!(error instanceof SchoolJoinError)) {
    return NextResponse.json({ error: 'Unable to complete your request. Please try again.' }, { status: 500 })
  }

  if (error.code === 'SEAT_LIMIT') {
    return NextResponse.json({
      error: 'This school has reached its student limit. Please contact your school administrator.',
      code: error.code,
    }, { status: 409 })
  }

  if (error.code === 'ROLLOVER_IN_PROGRESS') {
    return NextResponse.json({
      code: error.code,
      message: 'Your school is updating its academic year. Please try again later.',
    }, { status: 409 })
  }

  if (error.code === 'ADMISSION_TAKEN') {
    return NextResponse.json({
      error: 'This admission number is already registered. Ask your school administrator to reset your password.',
      code: error.code,
    }, { status: 409 })
  }

  if (error.code === 'EMAIL_EXISTS') {
    return NextResponse.json({
      error: 'An account with this email already exists. Log in, then ask your school administrator to link you by email.',
      code: error.code,
    }, { status: 409 })
  }

  const fieldError = fieldErrors[error.code]
  if (fieldError) {
    return NextResponse.json({
      error: fieldError.message,
      code: error.code,
      field: fieldError.field,
    }, { status: 400 })
  }

  return NextResponse.json({
    error: INVALID_JOIN_MESSAGE,
    code: error.code,
  }, { status: 400 })
}
