import { redirect } from 'next/navigation'
import { getStudentSession } from '@/lib/student-session'
import { ChangePasswordForm } from '@/components/auth/change-password-form'

export const dynamic = 'force-dynamic'

export default async function ChangePasswordPage() {
  const session = await getStudentSession()
  if (!session) redirect('/login')
  return <ChangePasswordForm />
}
