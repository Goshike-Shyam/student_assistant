import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prismaClient'
import { clearSchoolSession, getSchoolSession } from '@/lib/school-auth'
import { StickyFooterBar } from '@/components/shared/StickyFooterBar'
import { SchoolSignOutButton } from './SchoolSignOutButton'
import { SchoolNavigation } from './SchoolNavigation'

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

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950">
      <aside className="hidden w-64 flex-shrink-0 flex-col border-r border-slate-200 bg-white md:flex dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-5 dark:border-slate-800">
          {admin.school.logoUrl ? (
            <img src={admin.school.logoUrl} alt="" width={40} height={40} className="h-10 w-10 rounded-lg object-cover" />
          ) : (
            <div aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100 font-bold text-blue-800">
              {admin.school.name.slice(0, 1).toUpperCase()}
            </div>
          )}
          <span className="truncate font-semibold">{admin.school.name}</span>
        </div>
        <SchoolNavigation />
        <div className="border-t border-slate-200 p-3 dark:border-slate-800"><SchoolSignOutButton /></div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-16 items-center justify-between border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            {admin.school.logoUrl ? (
              <img src={admin.school.logoUrl} alt="" width={36} height={36} className="h-9 w-9 rounded-lg object-cover md:hidden" />
            ) : null}
            <span className="font-semibold md:hidden">{admin.school.name}</span>
            <span className="hidden font-semibold md:inline">School portal</span>
          </div>
          {admin.school.licence?.plan === 'TRIAL' && admin.school.licence.trialEndsAt ? (
            <span className="text-xs text-slate-600 dark:text-slate-300">
              Trial ends {new Date(admin.school.licence.trialEndsAt).toLocaleDateString()}
            </span>
          ) : null}
          <div className="md:hidden"><SchoolSignOutButton /></div>
        </header>
        <main className="flex-1 pb-16 md:pb-0" id="school-main">
          {children}
        </main>
        <div className="md:hidden"><SchoolNavigation mobile /></div>
        <StickyFooterBar />
      </div>
    </div>
  )
}
