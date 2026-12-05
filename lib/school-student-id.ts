export function normaliseAdmissionNo(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, ' ')
}

function slug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function schoolStudentEmail(schoolId: string | bigint, admissionNo: string): string {
  const admissionSlug = slug(normaliseAdmissionNo(admissionNo))
  if (!admissionSlug) throw new Error('Admission number cannot be converted to a school email')
  return `${admissionSlug}@school-${schoolId.toString()}.students.invalid`
}
