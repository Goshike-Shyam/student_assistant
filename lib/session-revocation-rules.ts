export function isSessionTimestampRevoked(
  iatSeconds: number | undefined,
  validAfterSeconds: number,
): boolean {
  if (validAfterSeconds === 0) return false
  if (typeof iatSeconds !== 'number' || !Number.isFinite(iatSeconds)) return true
  return iatSeconds < validAfterSeconds
}
