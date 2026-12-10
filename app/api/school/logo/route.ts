import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { requireSchool } from '@/lib/school-guard'
import { invalidateSchoolBadgeCache } from '@/lib/cache/session-cache'
import { invalidatePublicSchoolBrand } from '@/lib/school-brand-cache'

const MAX_LOGO_BYTES = 512 * 1024

function identifyImage(bytes: Uint8Array): { contentType: string; extension: string } | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { contentType: 'image/png', extension: 'png' }
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { contentType: 'image/jpeg', extension: 'jpg' }
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
  ) {
    return { contentType: 'image/webp', extension: 'webp' }
  }
  return null
}

export async function POST(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const storageUrl = process.env.SUPABASE_URL?.replace(/\/+$/, '')
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!storageUrl || !serviceKey) {
    return NextResponse.json({ error: 'Logo upload not configured' }, { status: 501 })
  }

  let file: File | null
  try {
    const formData = await request.formData()
    const candidate = formData.get('file')
    file = candidate instanceof File ? candidate : null
  } catch {
    return NextResponse.json({ error: 'Upload a PNG, JPG, or WebP image' }, { status: 400 })
  }
  if (!file || file.size === 0 || file.size > MAX_LOGO_BYTES) {
    return NextResponse.json({ error: 'Logo must be an image no larger than 512 KB' }, { status: 400 })
  }

  const bytes = new Uint8Array(await file.arrayBuffer())
  const image = identifyImage(bytes)
  if (!image) return NextResponse.json({ error: 'Only PNG, JPG, and WebP files are supported' }, { status: 400 })

  const objectPath = `${guarded.context.schoolId}/${randomUUID()}.${image.extension}`
  const uploadResponse = await fetch(`${storageUrl}/storage/v1/object/school-logos/${objectPath}`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': image.contentType,
      'x-upsert': 'true',
    },
    body: bytes,
  })
  if (!uploadResponse.ok) {
    const details = await uploadResponse.text()
    console.error('[school/logo POST] Supabase Storage upload failed:', uploadResponse.status, details)
    return NextResponse.json({ error: 'Logo upload failed' }, { status: 502 })
  }

  const logoUrl = `${storageUrl}/storage/v1/object/public/school-logos/${objectPath}`
  try {
    await prisma.school.update({
      where: { id: guarded.context.schoolId },
      data: { logoUrl },
    })
    await invalidateSchoolBadgeCache(guarded.context.schoolId)
    const updatedSchool = await prisma.school.findUnique({
      where: { id: guarded.context.schoolId },
      select: { schoolCode: true },
    })
    if (updatedSchool) await invalidatePublicSchoolBrand(updatedSchool.schoolCode)
    logSchoolAudit({
      actorType: 'SCHOOL_ADMIN',
      actorId: guarded.context.adminId.toString(),
      schoolId: guarded.context.schoolId,
      action: 'LOGO_UPDATED',
      target: 'school',
    })
    return NextResponse.json({ logoUrl })
  } catch (error) {
    console.error('[school/logo POST] Failed to save uploaded logo URL:', error)
    return NextResponse.json({ error: 'Logo uploaded but could not be saved' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const school = await prisma.school.findUnique({
    where: { id: guarded.context.schoolId },
    select: { logoUrl: true, schoolCode: true },
  })
  if (!school) return NextResponse.json({ error: 'School not found' }, { status: 404 })

  await prisma.school.update({
    where: { id: guarded.context.schoolId },
    data: { logoUrl: null },
  })
  await invalidateSchoolBadgeCache(guarded.context.schoolId)
  await invalidatePublicSchoolBrand(school.schoolCode)

  const storageUrl = process.env.SUPABASE_URL?.replace(/\/+$/, '')
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const publicPrefix = storageUrl
    ? `${storageUrl}/storage/v1/object/public/school-logos/`
    : null
  if (school.logoUrl && publicPrefix && serviceKey && school.logoUrl.startsWith(publicPrefix)) {
    const objectPath = school.logoUrl.slice(publicPrefix.length)
    if (objectPath.startsWith(`${guarded.context.schoolId}/`)) {
      try {
        const response = await fetch(
          `${storageUrl}/storage/v1/object/school-logos/${objectPath.split('/').map(encodeURIComponent).join('/')}`,
          {
            method: 'DELETE',
            headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
          },
        )
        if (!response.ok) {
          console.error('[school/logo DELETE] Supabase Storage delete failed:', response.status)
        }
      } catch (error) {
        console.error('[school/logo DELETE] Supabase Storage delete failed:', error)
      }
    }
  }

  logSchoolAudit({
    actorType: 'SCHOOL_ADMIN',
    actorId: guarded.context.adminId.toString(),
    schoolId: guarded.context.schoolId,
    action: 'LOGO_REMOVED',
    target: 'school',
  })
  return NextResponse.json({ ok: true })
}
