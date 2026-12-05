import { NextResponse } from 'next/server'
import { clearSchoolSession } from '@/lib/school-auth'

export async function POST() {
  await clearSchoolSession()
  return NextResponse.json({ ok: true })
}
