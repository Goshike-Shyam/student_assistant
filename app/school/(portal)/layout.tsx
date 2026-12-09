import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prismaClient'
import { clearSchoolSession, getSchoolSession } from '@/lib/school-auth'
import { StickyFooterBar } from '@/components/shared/StickyFooterBar'
import { SchoolSignOutButton } from './SchoolSignOutButton'
import { SchoolNavigation } from './SchoolNavigation'
import { SchoolTrialBanner } from '@/components/school/SchoolTrialBanner'
import { SchoolBadge } from '@/components/school/SchoolBadge'
import { AppLogo } from '@/components/ui/app-logo'
import Link from 'next/link'

export default async function SchoolPortalLayout({ children }: { children: ReactNode }) {
  const session = await getSchoolSession()
  if (!session) redirect('/school/login')

  const admin = await prisma.schoolAdmin.findUnique({
    where: { id: BigInt(session.sub) },
    select: {
      schoolId: true,
      school: {
        select: {
          id: true,
          name: true,
          schoolCode: true,
          status: true,
          logoUrl: true,
          licence: {
            select: { plan: true, endsAt: true, trialEndsAt: true, maxStudents: true },
          },
        },
      },
    },
  })
  if (!admin || admin.schoolId.toString() !== session.schoolId) {
    await clearSchoolSession()
    redirect('/school/login')
  }
  if (admin.school.status === 'SUSPENDED') {
    await clearSchoolSession()
    redirect('/school/login?reason=suspended')
  }
  const seatsUsed = admin.school.licence?.plan === 'TRIAL'
    ? await prisma.user.count({
        where: { schoolId: admin.school.id, role: 'STUDENT' },
      })
    : 0

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950">
      <aside className="hidden w-64 flex-shrink-0 flex-col border-r border-slate-200 bg-white md:flex dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-5 dark:border-slate-800">
          <SchoolBadge name={admin.school.name} logoUrl={admin.school.logoUrl} size={40} />
          <span className="truncate font-semibold">{admin.school.name}</span>
        </div>
        <SchoolNavigation />
        <div className="border-t border-slate-200 p-3 dark:border-slate-800"><SchoolSignOutButton /></div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-16 items-center justify-between border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <Link href="/school/dashboard" className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              <AppLogo size={32} alt="" ariaHidden />
              <span className="font-semibold">Student Assistant</span>
            </Link>
            <span aria-hidden="true" className="h-8 border-l border-slate-300 dark:border-slate-700" />
            <SchoolBadge name={admin.school.name} logoUrl={admin.school.logoUrl} size={36} />
            <span className="hidden truncate font-medium md:inline">{admin.school.name}</span>
          </div>
          <div className="md:hidden"><SchoolSignOutButton /></div>
        </header>
        {admin.school.licence?.plan === 'TRIAL' ? (
          <SchoolTrialBanner
            schoolName={admin.school.name}
            trialEndsAt={admin.school.licence.trialEndsAt?.toISOString() ?? null}
            seatsUsed={seatsUsed}
            seatCap={admin.school.licence.maxStudents}
          />
        ) : null}
        <main className="flex-1 pb-16 md:pb-0" id="school-main">
          {children}
        </main>
        <div className="md:hidden"><SchoolNavigation mobile /></div>
        <StickyFooterBar />
      </div>
    </div>
  )
}
