import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { requireSchoolSession } from '@/lib/school-auth'
import { getEffectiveSchoolStatus } from '@/lib/school-status'

export async function GET() {
  const session = await requireSchoolSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const admin = await prisma.schoolAdmin.findFirst({
      where: { id: BigInt(session.sub), schoolId: BigInt(session.schoolId) },
      select: {
        school: {
          select: {
            id: true,
            name: true,
            schoolCode: true,
            boards: true,
            city: true,
            status: true,
            logoUrl: true,
            openStudentJoin: true,
            openTeacherJoin: true,
            licence: true,
          },
        },
      },
    })
    if (!admin) return NextResponse.json({ error: 'School account not found' }, { status: 404 })

    const seatsUsed = await prisma.user.count({
      where: { schoolId: BigInt(session.schoolId), role: 'STUDENT' },
    })
    const school = admin.school
    return NextResponse.json({
      school: {
        ...school,
        id: school.id.toString(),
        licence: school.licence
          ? {
              ...school.licence,
              id: school.licence.id.toString(),
              schoolId: school.licence.schoolId.toString(),
            }
          : null,
        effectiveStatus: getEffectiveSchoolStatus(school.status, school.licence),
      },
      seatsUsed,
      maxStudents: school.licence?.maxStudents ?? 0,
    })
  } catch (error) {
    console.error('[school/me] Failed:', error)
    return NextResponse.json({ error: 'Failed to load school profile' }, { status: 500 })
  }
}
