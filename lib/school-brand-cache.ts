import { cacheDel, cacheGet, cacheSet } from '@/lib/cache/provider'

export type PublicSchoolBrand = { found: false } | { found: true; name: string; logoUrl: string | null }

function cacheKey(code: string): string {
  return `sa:school-brand:${code}`
}

export async function getCachedPublicSchoolBrand(code: string): Promise<PublicSchoolBrand | null> {
  return cacheGet<PublicSchoolBrand>(cacheKey(code))
}

export async function setCachedPublicSchoolBrand(code: string, value: PublicSchoolBrand): Promise<void> {
  await cacheSet(cacheKey(code), value, value.found ? 300 : 60)
}

export async function invalidatePublicSchoolBrand(code: string): Promise<void> {
  await cacheDel(cacheKey(code))
}
