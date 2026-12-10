import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prismaClient'
import { getSchoolSession } from '@/lib/school-auth'
import { SchoolBrandingClient } from './SchoolBrandingClient'

export default async function SchoolBrandingPage() {
  const session = await getSchoolSession()
  if (!session) redirect('/school/login')
  const admin = await prisma.schoolAdmin.findUnique({
    where: { id: BigInt(session.sub) },
    select: { school: { select: { name: true, logoUrl: true, schoolCode: true, loginBrandingEnabled: true } } },
  })
  if (!admin) redirect('/school/login')
  return (
    <SchoolBrandingClient
      schoolName={admin.school.name}
      initialLogoUrl={admin.school.logoUrl}
      schoolCode={admin.school.schoolCode}
      initialLoginBrandingEnabled={admin.school.loginBrandingEnabled}
    />
  )
}
