import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { headers } from 'next/headers'
import { getParentSession } from '@/lib/parent-auth'
import { ParentSidebar } from '@/components/parent/ParentSidebar'
import { ParentTopBar } from '@/components/parent/ParentTopBar'
import { prisma } from '@/lib/prismaClient'
import { TrialBanner } from '@/components/shared/TrialBanner'
import { getAccess } from '@/lib/entitlement'

const PUBLIC_PARENT_PATHS = [
  '/parent/login',
  '/parent/register',
]

export default async function ParentLayout({ children }: { children: ReactNode }) {
  const reqHeaders = await headers()
  const pathname = reqHeaders.get('x-pathname') ?? ''
  const isPublicParentRoute = !pathname || PUBLIC_PARENT_PATHS.some((path) => pathname.startsWith(path))

  if (isPublicParentRoute) {
    return <>{children}</>
  }

  const session = await getParentSession()
  if (!session) {
    redirect('/parent/login')
  }

  const parent = await prisma.user.findUnique({
    where: { id: session.parentId },
    select: { trialEndsAt: true, subscriptionStatus: true },
  })
  const access = await getAccess('parent', session.parentId)
  if (!access.allowed && (access.reason === 'OVERRIDE_DENY' || access.reason?.startsWith('SCHOOL_'))) {
    const schoolReason = access.reason === 'SCHOOL_EXPIRED' || access.reason === 'SCHOOL_SUSPENDED'
      ? '&reason=school'
      : ''
    redirect(`/subscribe?role=parent${schoolReason}`)
  }

  return (
    <div className="flex flex-col h-screen overflow-hidden">
      <ParentTopBar />
      {access.source === 'PERSONAL' ? (
        <TrialBanner
          trialEndsAt={parent?.trialEndsAt}
          subscriptionStatus={parent?.subscriptionStatus}
        />
      ) : null}
      <div className="flex flex-1 overflow-hidden min-h-0">
        <ParentSidebar />
        <main id="parent-main" className="flex-1 overflow-y-auto bg-gray-50 dark:bg-slate-900">
          {children}
        </main>
      </div>
    </div>
  )
}
