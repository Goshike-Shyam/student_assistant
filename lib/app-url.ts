export function getAppUrl(override?: string): string {
  const appUrl =
    override ??
    process.env.NEXT_PUBLIC_APP_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined)

  if (!appUrl) {
    throw new Error('NEXT_PUBLIC_APP_URL or VERCEL_URL must be configured')
  }

  return appUrl.replace(/\/+$/, '')
}
