export interface SchoolLicenceDates {
  plan: string
  endsAt: Date | string | null
  trialEndsAt: Date | string | null
}

export function getEffectiveSchoolStatus(
  status: string,
  licence: SchoolLicenceDates | null | undefined,
  now: Date = new Date(),
): { status: 'TRIAL' | 'ACTIVE' | 'EXPIRED' | 'SUSPENDED'; expiredByDate: boolean } {
  if (status === 'SUSPENDED') return { status: 'SUSPENDED', expiredByDate: false }
  if (status === 'EXPIRED' || !licence) return { status: 'EXPIRED', expiredByDate: false }

  const expiry = status === 'TRIAL' ? licence.trialEndsAt : licence.endsAt
  const expiredByDate = !expiry || new Date(expiry).getTime() <= now.getTime()
  if (expiredByDate) return { status: 'EXPIRED', expiredByDate: true }
  return { status: status === 'TRIAL' ? 'TRIAL' : 'ACTIVE', expiredByDate: false }
}
