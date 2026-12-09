import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getAccess } from '@/lib/entitlement'
import { getStudentSession } from '@/lib/student-session'
import { getSchoolBadge } from '@/lib/school-badge'
import { SchoolBadgeProvider } from '@/components/school/SchoolBadgeContext'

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
  if (access.mustChangePassword && pathname !== '/change-password') {
    redirect('/change-password')
  }
  if (!access.allowed && (access.reason === 'OVERRIDE_DENY' || access.reason?.startsWith('SCHOOL_'))) {
    const reason = access.reason === 'SCHOOL_EXPIRED' || access.reason === 'SCHOOL_SUSPENDED'
      ? '&reason=school'
      : ''
    redirect(`/subscribe?role=student${reason}`)
  }
  const badge = access.schoolId ? await getSchoolBadge(access.schoolId) : null
  return <SchoolBadgeProvider badge={badge}>{children}</SchoolBadgeProvider>
}
