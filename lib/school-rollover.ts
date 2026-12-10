import { createHash } from 'node:crypto'
import { Prisma, type SchoolRolloverItem } from '@prisma/client'
import { prisma } from '@/lib/prismaClient'
import { assignTeacher, generateClasses } from '@/lib/school-sync'
import { logSchoolAudit, type SchoolAuditInput } from '@/lib/school-audit'
import { renderSchoolEmail } from '@/lib/emails/templates'
import { sendSchoolEmail } from '@/lib/emails/send'

export type RolloverActor = { type: 'SCHOOL_ADMIN' | 'PLATFORM_ADMIN'; id: string }
export type RolloverAction = 'PROMOTE' | 'REPEAT' | 'LEAVE'

type RolloverInput = {
  schoolId: bigint
  actor: RolloverActor
}

type SectionMapping = Record<string, string>
type RolloverOptions = {
  newYear: { label: string; startDate: string; endDate: string }
  topGrade: number
  carryTeachers: boolean
  sectionMap: SectionMapping
  warnings: string[]
  phase: 'STRUCTURE' | 'STUDENTS' | 'FINALIZE'
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function makePlanHash(options: RolloverOptions, items: Array<Pick<SchoolRolloverItem, 'userId' | 'fromSectionId' | 'toSectionId' | 'action'>>): string {
  const planOptions = { ...options, phase: undefined }
  const planItems = [...items]
    .sort((a, b) => a.userId.localeCompare(b.userId))
    .map((item) => ({
      userId: item.userId,
      fromSectionId: item.fromSectionId.toString(),
      toSectionId: item.toSectionId?.toString() ?? null,
      action: item.action,
    }))
  return createHash('sha256').update(stableJson({ options: planOptions, items: planItems })).digest('hex')
}

function toCurriculum(board: string): 'CBSE' | 'ICSE' | 'STATE_BOARD' | 'INTERNATIONAL' | 'COMMON_CORE' | 'OTHER' {
  const value = board.trim().toUpperCase()
  if (value === 'CBSE') return 'CBSE'
  if (value === 'ICSE') return 'ICSE'
  if (value === 'STATE' || value === 'STATE_BOARD') return 'STATE_BOARD'
  if (value === 'INTERNATIONAL' || value === 'IGCSE') return 'INTERNATIONAL'
  if (value === 'COMMON_CORE') return 'COMMON_CORE'
  return 'OTHER'
}

function serializeRolloverOptions(value: Prisma.JsonValue): RolloverOptions {
  return value as unknown as RolloverOptions
}

async function findDraft(schoolId: bigint) {
  return prisma.schoolRollover.findFirst({
    where: { schoolId, status: 'DRAFT' },
    include: { items: { orderBy: { userId: 'asc' } } },
  })
}

export async function planRollover(input: RolloverInput & {
  newYear: { label: string; startDate: string; endDate: string }
  topGrade: number
  carryTeachers?: boolean
  sectionMap?: SectionMapping
}) {
  const label = input.newYear.label.trim()
  const startDate = new Date(input.newYear.startDate)
  const endDate = new Date(input.newYear.endDate)
  if (!label || label.length > 20 || !Number.isFinite(startDate.getTime()) || !Number.isFinite(endDate.getTime()) ||
    endDate <= startDate || !Number.isInteger(input.topGrade) || input.topGrade < 1 || input.topGrade > 12) {
    throw new Error('Provide valid year dates, label, and top grade')
  }

  const activeYear = await prisma.academicYear.findFirst({
    where: { schoolId: input.schoolId, status: 'ACTIVE' },
    select: { id: true, startDate: true },
  })
  if (!activeYear) throw new Error('An active academic year is required')
  if (startDate <= activeYear.startDate) throw new Error('The new academic year must start after the active year starts')
  const existingLabel = await prisma.academicYear.findFirst({
    where: { schoolId: input.schoolId, label },
    select: { id: true, status: true },
  })
  if (existingLabel && existingLabel.status !== 'PLANNED') throw new Error('That academic-year label is already in use')

  const sources = await prisma.schoolSection.findMany({
    where: { schoolId: input.schoolId, academicYearId: activeYear.id },
    select: { id: true, grade: true, label: true, board: true },
    orderBy: [{ grade: 'asc' }, { label: 'asc' }],
  })
  if (sources.length === 0) throw new Error('The active academic year has no sections')

  const targetYear = existingLabel
    ? await prisma.academicYear.update({
        where: { id: existingLabel.id },
        data: { startDate, endDate },
      })
    : await prisma.academicYear.create({
        data: { schoolId: input.schoolId, label, startDate, endDate, status: 'PLANNED' },
      })

  const sectionMap: SectionMapping = { ...(input.sectionMap ?? {}) }
  const targetSections: Array<{ from: string; to: string; grade: string; label: string; board: string; count: number }> = []
  for (const source of sources) {
    const targetGrade = Number(source.grade) + 1
    const section = await prisma.schoolSection.upsert({
      where: {
        academicYearId_grade_label: {
          academicYearId: targetYear.id,
          grade: String(targetGrade),
          label: source.label,
        },
      },
      create: {
        schoolId: input.schoolId,
        academicYearId: targetYear.id,
        grade: String(targetGrade),
        label: source.label,
        board: source.board,
      },
      update: {},
      select: { id: true },
    })
    if (!sectionMap[source.id.toString()]) sectionMap[source.id.toString()] = section.id.toString()
    const count = await prisma.user.count({
      where: { schoolId: input.schoolId, role: 'STUDENT', sectionId: source.id },
    })
    targetSections.push({
      from: source.id.toString(),
      to: section.id.toString(),
      grade: String(targetGrade),
      label: source.label,
      board: source.board,
      count,
    })
  }

  const unsectioned = await prisma.user.count({
    where: { schoolId: input.schoolId, role: 'STUDENT', sectionId: null },
  })
  const warnings: string[] = []
  if (unsectioned > 0) warnings.push(`${unsectioned} student(s) without a section are excluded from this rollover.`)

  const sourcesWithoutSubjects = await prisma.schoolGradeSubject.findMany({
    where: {
      schoolId: input.schoolId,
      OR: [...new Map(targetSections.map((section) => [`${section.grade}|${section.board}`, { grade: section.grade, board: section.board }])).values()],
    },
    select: { grade: true, board: true },
    distinct: ['grade', 'board'],
  })
  const configured = new Set(sourcesWithoutSubjects.map((subject) => `${subject.grade}|${subject.board}`))
  for (const target of targetSections) {
    if (!configured.has(`${target.grade}|${target.board}`)) {
      warnings.push(`Grade ${target.grade} (${target.board}) has no configured subjects; students keep their current subjects.`)
    }
  }

  for (const source of sources) {
    const targetSectionId = sectionMap[source.id.toString()]
    if (!targetSectionId || !/^\d+$/.test(targetSectionId)) continue
    const mappedSection = await prisma.schoolSection.findFirst({
      where: {
        id: BigInt(targetSectionId),
        schoolId: input.schoolId,
        academicYearId: targetYear.id,
        grade: String(Number(source.grade) + 1),
      },
      select: { id: true },
    })
    if (!mappedSection) throw new Error(`Target section for ${source.grade}-${source.label} is not in the planned year.`)
  }

  const oldClasses = await prisma.schoolClass.findMany({
    where: { schoolId: input.schoolId, sectionId: { in: sources.map((source) => source.id) } },
    include: { teacher: { select: { id: true, schoolStatus: true } } },
  })
  if (oldClasses.some((schoolClass) => !schoolClass.teacherId || schoolClass.teacher?.schoolStatus !== 'APPROVED')) {
    warnings.push('Some feeder classes have no assigned approved teacher; those teachers will not be carried over.')
  }

  const options: RolloverOptions = {
    newYear: { label, startDate: startDate.toISOString(), endDate: endDate.toISOString() },
    topGrade: input.topGrade,
    carryTeachers: input.carryTeachers !== false,
    sectionMap,
    warnings,
    phase: 'STRUCTURE',
  }

  const rollover = await prisma.$transaction(async (tx) => {
    const currentDraft = await tx.schoolRollover.findFirst({
      where: { schoolId: input.schoolId, status: 'DRAFT' },
      select: { id: true },
    })
    if (currentDraft) await tx.schoolRollover.delete({ where: { id: currentDraft.id } })

    const students = await tx.user.findMany({
      where: { schoolId: input.schoolId, role: 'STUDENT', sectionId: { in: sources.map((source) => source.id) } },
      select: { id: true, sectionId: true, grade: true },
      orderBy: { id: 'asc' },
    })
    const sectionById = new Map(sources.map((section) => [section.id.toString(), section]))
    const items = students.map((student) => {
      const source = sectionById.get(student.sectionId!.toString())!
      const toId = sectionMap[source.id.toString()]
      return {
        userId: student.id,
        fromSectionId: source.id,
        toSectionId: Number(source.grade) >= input.topGrade || !toId ? null : BigInt(toId),
        action: Number(source.grade) >= input.topGrade ? 'LEAVE' : 'PROMOTE',
        status: 'PENDING',
      }
    })
    const hash = makePlanHash(options, items)
    const created = await tx.schoolRollover.create({
      data: {
        schoolId: input.schoolId,
        fromYearId: activeYear.id,
        toYearId: targetYear.id,
        status: 'DRAFT',
        options: options as unknown as Prisma.InputJsonValue,
        planHash: hash,
        actorType: input.actor.type,
        actorId: input.actor.id,
        items: { createMany: { data: items } },
      },
      include: { items: true },
    })
    return created
  })

  const sectionSummaries = targetSections.map((section) => ({
    from: section.from,
    to: section.to,
    grade: section.grade,
    label: section.label,
    count: rollover.items.filter((item) => item.fromSectionId.toString() === section.from).length,
  }))
  return {
    id: rollover.id.toString(),
    sections: sectionSummaries,
    leaving: rollover.items.filter((item) => item.action === 'LEAVE').length,
    warnings,
    planHash: rollover.planHash,
    status: rollover.status,
  }
}

export async function updateItems(input: RolloverInput & {
  userIds: string[]
  action: RolloverAction
  toSectionId?: string
}) {
  const rollover = await findDraft(input.schoolId)
  if (!rollover) throw new Error('A draft rollover is required')
  if (input.userIds.length === 0 || input.userIds.length > 500) throw new Error('Select between 1 and 500 students')
  let destination: bigint | null = null
  if (input.action !== 'LEAVE') {
    if (input.toSectionId && !/^\d+$/.test(input.toSectionId)) throw new Error('Invalid target section')
    const selected = rollover.items.filter((item) => input.userIds.includes(item.userId))
    if (selected.length !== new Set(input.userIds).size) throw new Error('One or more selected students are not in this plan')
    const sources = await prisma.schoolSection.findMany({
      where: { id: { in: selected.map((item) => item.fromSectionId) } },
      select: { id: true, grade: true, label: true, board: true },
    })
    if (input.action === 'REPEAT' && new Set(sources.map((source) => source.grade)).size !== 1) {
      throw new Error('Repeat students from one grade at a time')
    }
    if (input.action === 'REPEAT' && !input.toSectionId) {
      const source = sources[0]
      if (!source) throw new Error('No matching student found in this plan')
      const existing = await prisma.schoolSection.findFirst({
        where: {
          schoolId: input.schoolId,
          academicYearId: rollover.toYearId,
          grade: source.grade,
          label: source.label,
        },
        select: { id: true },
      })
      const target = existing ?? await prisma.schoolSection.create({
        data: {
          schoolId: input.schoolId,
          academicYearId: rollover.toYearId,
          grade: source.grade,
          label: source.label,
          board: source.board,
        },
        select: { id: true },
      })
      destination = target.id
    } else {
      if (!input.toSectionId) throw new Error('A target section is required')
      destination = BigInt(input.toSectionId)
      const target = await prisma.schoolSection.findFirst({
        where: { id: destination, schoolId: input.schoolId, academicYearId: rollover.toYearId },
        select: { id: true, grade: true },
      })
      if (!target) throw new Error('Target section must belong to the planned year')
      if (input.action === 'REPEAT' && sources.some((source) => target.grade !== source.grade)) {
        throw new Error('Repeat must target a planned section of the same grade')
      }
    }
  }
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.schoolRolloverItem.updateMany({
      where: { rolloverId: rollover.id, userId: { in: input.userIds } },
      data: { action: input.action, toSectionId: destination, status: 'PENDING', error: null },
    })
    if (result.count !== new Set(input.userIds).size) throw new Error('One or more selected students are not in this plan')
    const items = await tx.schoolRolloverItem.findMany({
      where: { rolloverId: rollover.id },
      select: { userId: true, fromSectionId: true, toSectionId: true, action: true },
    })
    const options = serializeRolloverOptions(rollover.options)
    const planHash = makePlanHash(options, items)
    await tx.schoolRollover.update({ where: { id: rollover.id }, data: { planHash } })
    return { planHash, changed: result.count }
  })
  return updated
}

async function promoteStudent(schoolId: bigint, userId: string, sectionId: bigint) {
  await prisma.$transaction(async (tx) => {
    const student = await tx.user.findFirst({
      where: { id: userId, schoolId, role: 'STUDENT' },
      select: { id: true },
    })
    if (!student) throw new Error('Student no longer belongs to this school')
    const target = await tx.schoolSection.findFirst({
      where: { id: sectionId, schoolId, academicYear: { status: 'PLANNED' } },
      select: { id: true, grade: true, board: true },
    })
    if (!target) throw new Error('Planned target section was not found')
    const subjects = await tx.schoolGradeSubject.findMany({
      where: { schoolId, grade: target.grade, board: target.board },
      select: { subjectId: true },
    })
    await tx.user.update({
      where: { id: userId },
      data: {
        sectionId: target.id,
        grade: Number(target.grade),
        curriculum: toCurriculum(target.board),
      },
    })
    if (subjects.length > 0) {
      await tx.childSubject.deleteMany({ where: { childId: userId } })
      await tx.childSubject.createMany({
        data: subjects.map(({ subjectId }) => ({ childId: userId, subjectName: subjectId })),
        skipDuplicates: true,
      })
    }
    const classes = await tx.schoolClass.findMany({
      where: { schoolId, sectionId: target.id, teacherClassId: { not: null } },
      select: { teacherClassId: true },
    })
    for (const row of classes) {
      if (row.teacherClassId === null) continue
      await tx.classEnrollment.createMany({
        data: [{ classId: row.teacherClassId, childId: userId }],
        skipDuplicates: true,
      })
    }
    const { invalidateStudentCache } = await import('@/lib/cache/session-cache')
    await invalidateStudentCache(userId)
  })
}

async function leaveSchool(schoolId: bigint, userId: string) {
  await prisma.$transaction(async (tx) => {
    const student = await tx.user.findFirst({
      where: { id: userId, schoolId, role: 'STUDENT' },
      select: { id: true, sectionId: true },
    })
    if (!student) throw new Error('Student no longer belongs to this school')
    if (student.sectionId) {
      const classes = await tx.schoolClass.findMany({
        where: { schoolId, sectionId: student.sectionId, teacherClassId: { not: null } },
        select: { teacherClassId: true },
      })
      const classIds = classes.flatMap((item) => item.teacherClassId === null ? [] : [item.teacherClassId])
      if (classIds.length) {
        await tx.classEnrollment.deleteMany({ where: { childId: userId, classId: { in: classIds } } })
      }
    }
    await tx.user.update({
      where: { id: userId },
      data: { schoolId: null, sectionId: null, admissionNo: null },
    })
    const { invalidateStudentCache } = await import('@/lib/cache/session-cache')
    await invalidateStudentCache(userId)
  })
}

async function runStructure(rollover: NonNullable<Awaited<ReturnType<typeof findDraft>>>, options: RolloverOptions) {
  const sections = await prisma.schoolSection.findMany({
    where: { schoolId: rollover.schoolId, academicYearId: rollover.toYearId },
    select: { id: true },
  })
  await generateClasses(rollover.schoolId, rollover.toYearId)
  if (options.carryTeachers) {
    const items = await prisma.schoolRolloverItem.findMany({
      where: { rolloverId: rollover.id },
      select: { fromSectionId: true, toSectionId: true },
      distinct: ['fromSectionId', 'toSectionId'],
    })
    for (const item of items) {
      if (!item.toSectionId) continue
      const [oldClasses, newClasses] = await Promise.all([
        prisma.schoolClass.findMany({
          where: { schoolId: rollover.schoolId, sectionId: item.fromSectionId, teacherId: { not: null } },
          select: { subjectId: true, teacherId: true, teacher: { select: { schoolStatus: true } } },
        }),
        prisma.schoolClass.findMany({
          where: { schoolId: rollover.schoolId, sectionId: item.toSectionId },
          select: { id: true, subjectId: true },
        }),
      ])
      const teacherBySubject = new Map(oldClasses
        .filter((schoolClass) => schoolClass.teacherId && schoolClass.teacher?.schoolStatus === 'APPROVED')
        .map((schoolClass) => [schoolClass.subjectId, schoolClass.teacherId!]))
      for (const newClass of newClasses) {
        const teacherId = teacherBySubject.get(newClass.subjectId)
        if (teacherId) await assignTeacher(rollover.schoolId, newClass.id, teacherId)
      }
    }
  }
  await prisma.schoolRollover.update({
    where: { id: rollover.id },
    data: { options: { ...options, phase: 'STUDENTS' } as unknown as Prisma.InputJsonValue },
  })
  return sections.length
}

export async function executeStep(input: RolloverInput & { confirm?: string; planHash?: string }) {
  let rollover = await prisma.schoolRollover.findFirst({
    where: { schoolId: input.schoolId, status: { in: ['DRAFT', 'RUNNING'] } },
    include: { items: true },
  })
  if (!rollover) throw new Error('No active rollover was found')
  if (rollover.status === 'DRAFT') {
    if (input.confirm !== 'PROMOTE' || input.planHash !== rollover.planHash) {
      const error = new Error('Confirmation or plan hash does not match')
      Object.assign(error, { status: 409, code: 'PLAN_CONFIRMATION_REQUIRED' })
      throw error
    }
    const claimed = await prisma.schoolRollover.updateMany({
      where: { id: rollover.id, status: 'DRAFT', planHash: input.planHash },
      data: { status: 'RUNNING', startedAt: new Date() },
    })
    if (claimed.count !== 1) {
      const error = new Error('Rollover has already started or the plan has changed')
      Object.assign(error, { status: 409, code: 'ROLLOVER_STATE_CHANGED' })
      throw error
    }
    rollover = await prisma.schoolRollover.findUniqueOrThrow({
      where: { id: rollover.id },
      include: { items: true },
    })
  }
  const options = serializeRolloverOptions(rollover.options)
  if (options.phase === 'STRUCTURE') {
    const sections = await runStructure(rollover, options)
    return { phase: 'STUDENTS', done: 0, failed: 0, total: rollover.items.length, sections }
  }

  if (options.phase === 'STUDENTS') {
    const pending = await prisma.schoolRolloverItem.findMany({
      where: { rolloverId: rollover.id, status: 'PENDING' },
      orderBy: { id: 'asc' },
      take: 25,
    })
    for (const item of pending) {
      try {
        if (item.action === 'LEAVE') await leaveSchool(rollover.schoolId, item.userId)
        else if (item.toSectionId) await promoteStudent(rollover.schoolId, item.userId, item.toSectionId)
        else throw new Error('Target section is missing')
        await prisma.schoolRolloverItem.update({
          where: { id: item.id },
          data: { status: 'DONE', error: null },
        })
      } catch (error) {
        const message = (error instanceof Error ? error.message : 'Student could not be processed').slice(0, 300)
        await prisma.schoolRolloverItem.update({
          where: { id: item.id },
          data: { status: 'FAILED', error: message },
        })
      }
    }
    const [remaining, done, failed, total] = await Promise.all([
      prisma.schoolRolloverItem.count({ where: { rolloverId: rollover.id, status: 'PENDING' } }),
      prisma.schoolRolloverItem.count({ where: { rolloverId: rollover.id, status: 'DONE' } }),
      prisma.schoolRolloverItem.count({ where: { rolloverId: rollover.id, status: 'FAILED' } }),
      prisma.schoolRolloverItem.count({ where: { rolloverId: rollover.id } }),
    ])
    if (remaining === 0) {
      await prisma.schoolRollover.update({
        where: { id: rollover.id },
        data: { options: { ...options, phase: 'FINALIZE' } as unknown as Prisma.InputJsonValue },
      })
      return { phase: 'FINALIZE', done, failed, total }
    }
    return { phase: 'STUDENTS', done, failed, total }
  }

  const [done, failed, total] = await Promise.all([
    prisma.schoolRolloverItem.count({ where: { rolloverId: rollover.id, status: 'DONE' } }),
    prisma.schoolRolloverItem.count({ where: { rolloverId: rollover.id, status: 'FAILED' } }),
    prisma.schoolRolloverItem.count({ where: { rolloverId: rollover.id } }),
  ])
  await prisma.$transaction(async (tx) => {
    await tx.academicYear.updateMany({
      where: { id: rollover!.fromYearId, schoolId: input.schoolId, status: 'ACTIVE' },
      data: { status: 'ARCHIVED' },
    })
    const activated = await tx.academicYear.updateMany({
      where: { id: rollover!.toYearId, schoolId: input.schoolId, status: 'PLANNED' },
      data: { status: 'ACTIVE' },
    })
    if (activated.count !== 1) {
      const targetYear = await tx.academicYear.findFirst({
        where: { id: rollover!.toYearId, schoolId: input.schoolId, status: 'ACTIVE' },
        select: { id: true },
      })
      if (!targetYear) throw new Error('Planned academic year is no longer available')
    }
    const oldTeacherClasses = await tx.schoolClass.findMany({
      where: { schoolId: input.schoolId, section: { academicYearId: rollover!.fromYearId }, teacherClassId: { not: null } },
      select: { teacherClassId: true },
    })
    const teacherClassIds = oldTeacherClasses.flatMap((row) => row.teacherClassId === null ? [] : [row.teacherClassId])
    if (teacherClassIds.length > 0) {
      await tx.teacherClass.updateMany({
        where: { id: { in: teacherClassIds } },
        data: { archivedAt: new Date() },
      })
    }
    await tx.schoolRollover.update({
      where: { id: rollover!.id },
      data: {
        status: failed > 0 ? 'PARTIAL' : 'DONE',
        finishedAt: new Date(),
        counts: { done, failed, total } as Prisma.InputJsonValue,
      },
    })
  })
  const audit: SchoolAuditInput = {
    actorType: input.actor.type,
    actorId: input.actor.id,
    schoolId: input.schoolId,
    action: 'SCHOOL_ROLLOVER_COMPLETED',
    target: rollover.id.toString(),
    meta: { done, failed, total },
  }
  logSchoolAudit(audit)
  const school = await prisma.school.findUnique({
    where: { id: input.schoolId },
    select: { name: true, admins: { select: { id: true, email: true } } },
  })
  if (school) {
    const template = renderSchoolEmail({
      type: 'ROLLOVER_DONE',
      schoolName: school.name,
      message: `The academic year rollover is complete. ${done} student(s) were processed successfully and ${failed} failed out of ${total}.`,
    })
    for (const admin of school.admins) {
      await sendSchoolEmail({
        type: 'ROLLOVER_DONE',
        to: admin.email,
        schoolId: input.schoolId,
        dedupeKey: `ROLLOVER_DONE:${rollover.id}:admin:${admin.id}`,
        ...template,
      })
    }
  }
  return { phase: 'DONE', done, failed, total }
}

export async function retryFailed(input: RolloverInput) {
  const rollover = await prisma.schoolRollover.findFirst({
    where: { schoolId: input.schoolId, status: 'PARTIAL' },
    select: { id: true, status: true },
  })
  if (!rollover) throw new Error('No partial rollover was found')
  await prisma.schoolRolloverItem.updateMany({
    where: { rolloverId: rollover.id, status: 'FAILED' },
    data: { status: 'PENDING', error: null },
  })
  const options = await prisma.schoolRollover.findUniqueOrThrow({
    where: { id: rollover.id },
    select: { options: true },
  })
  await prisma.schoolRollover.update({
    where: { id: rollover.id },
    data: {
      status: 'RUNNING',
      finishedAt: null,
      options: { ...serializeRolloverOptions(options.options), phase: 'STUDENTS' },
    },
  })
  return { id: rollover.id.toString(), status: 'RUNNING' }
}

export async function cancelDraft(input: RolloverInput) {
  const draft = await findDraft(input.schoolId)
  if (!draft) throw new Error('No draft rollover was found')
  await prisma.schoolRollover.delete({ where: { id: draft.id } })
  return { ok: true }
}

export async function getStatus(input: RolloverInput) {
  const rollover = await prisma.schoolRollover.findFirst({
    where: { schoolId: input.schoolId },
    orderBy: { createdAt: 'desc' },
  })
  if (!rollover) return null
  const [items, sourceSections, targetSections] = await Promise.all([
    prisma.schoolRolloverItem.findMany({
    where: { rolloverId: rollover.id },
    include: {
      fromSection: { select: { grade: true, label: true } },
      toSection: { select: { grade: true, label: true } },
    },
    orderBy: { id: 'asc' },
    }),
    prisma.schoolSection.findMany({
      where: { schoolId: input.schoolId, academicYearId: rollover.fromYearId },
      select: { id: true, grade: true, label: true, board: true },
      orderBy: [{ grade: 'asc' }, { label: 'asc' }],
    }),
    prisma.schoolSection.findMany({
      where: { schoolId: input.schoolId, academicYearId: rollover.toYearId },
      select: { id: true, grade: true, label: true, board: true },
      orderBy: [{ grade: 'asc' }, { label: 'asc' }],
    }),
  ])
  const users = await prisma.user.findMany({
    where: { id: { in: items.map((item) => item.userId) }, role: 'STUDENT' },
    select: { id: true, name: true, admissionNo: true },
  })
  const userById = new Map(users.map((user) => [user.id, user]))
  const counts = {
    total: items.length,
    pending: items.filter((item) => item.status === 'PENDING').length,
    done: items.filter((item) => item.status === 'DONE').length,
    failed: items.filter((item) => item.status === 'FAILED').length,
    leaving: items.filter((item) => item.action === 'LEAVE').length,
  }
  return {
    id: rollover.id.toString(),
    status: rollover.status,
    fromYearId: rollover.fromYearId.toString(),
    toYearId: rollover.toYearId.toString(),
    options: rollover.options,
    planHash: rollover.planHash,
    counts,
    warnings: serializeRolloverOptions(rollover.options).warnings ?? [],
    sections: {
      from: sourceSections.map((section) => ({ ...section, id: section.id.toString() })),
      to: targetSections.map((section) => ({ ...section, id: section.id.toString() })),
    },
    items: items.map((item) => ({
      id: item.id.toString(),
      userId: item.userId,
      name: userById.get(item.userId)?.name ?? '',
      admissionNo: userById.get(item.userId)?.admissionNo ?? '',
      from: `${item.fromSection.grade}-${item.fromSection.label}`,
      to: item.toSection ? `${item.toSection.grade}-${item.toSection.label}` : null,
      action: item.action,
      status: item.status,
      error: item.error,
    })),
  }
}

function safeCsv(value: string | null | undefined): string {
  const normalized = value ?? ''
  const safe = /^[\s]*[=+\-@]/.test(normalized) ? `'${normalized}` : normalized
  return `"${safe.replace(/"/g, '""')}"`
}

export async function reportCsv(input: { schoolId: bigint; rolloverId: bigint }) {
  const rollover = await prisma.schoolRollover.findFirst({
    where: { id: input.rolloverId, schoolId: input.schoolId },
    select: { id: true },
  })
  if (!rollover) return null
  const items = await prisma.schoolRolloverItem.findMany({
    where: { rolloverId: rollover.id },
    include: {
      fromSection: { select: { grade: true, label: true } },
      toSection: { select: { grade: true, label: true } },
    },
    orderBy: { userId: 'asc' },
  })
  const users = await prisma.user.findMany({
    where: { id: { in: items.map((item) => item.userId) } },
    select: { id: true, name: true, admissionNo: true },
  })
  const userById = new Map(users.map((user) => [user.id, user]))
  const rows = [
    ['admission_no', 'name', 'from', 'to', 'action', 'status', 'error'],
    ...items.map((item) => {
      const user = userById.get(item.userId)
      return [
        user?.admissionNo ?? '',
        user?.name ?? '',
        `${item.fromSection.grade}-${item.fromSection.label}`,
        item.toSection ? `${item.toSection.grade}-${item.toSection.label}` : '',
        item.action,
        item.status,
        item.error ?? '',
      ]
    }),
  ]
  return rows.map((row) => row.map((field) => safeCsv(field)).join(',')).join('\r\n')
}
