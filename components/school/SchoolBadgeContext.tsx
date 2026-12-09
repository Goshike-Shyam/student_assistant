'use client'

import { createContext, useContext } from 'react'
import type { CachedSchoolBadge } from '@/lib/cache/session-cache'

const SchoolBadgeContext = createContext<CachedSchoolBadge | null>(null)

export function SchoolBadgeProvider({
  badge,
  children,
}: {
  badge: CachedSchoolBadge | null
  children: React.ReactNode
}) {
  return <SchoolBadgeContext.Provider value={badge}>{children}</SchoolBadgeContext.Provider>
}

export function useSchoolBadge(): CachedSchoolBadge | null {
  return useContext(SchoolBadgeContext)
}
