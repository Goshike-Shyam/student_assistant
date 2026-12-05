import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getAccess } from '@/lib/entitlement'
import { getStudentSession } from '@/lib/student-session'

const STUDENT_ROUTES = [
  '/dashboard',
  '/research',
  '/assignments',
  '/practice',
  '/progress',
  '/settings',
  '/profile',
  '/ai-tutor',
  '/resources',
  '/library',
  '/chat',
]

export async function StudentSchoolAccess({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers()
  const pathname = requestHeaders.get('x-pathname') ?? ''
  if (!STUDENT_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))) {
    return <>{children}</>
  }

  const student = await getStudentSession()
  if (!student) return <>{children}</>

  const access = await getAccess('student', student.userId)
  if (!access.allowed && (access.reason === 'OVERRIDE_DENY' || access.reason?.startsWith('SCHOOL_'))) {
    const reason = access.reason === 'SCHOOL_EXPIRED' || access.reason === 'SCHOOL_SUSPENDED'
      ? '&reason=school'
      : ''
    redirect(`/subscribe?role=student${reason}`)
  }
  return <>{children}</>
}
