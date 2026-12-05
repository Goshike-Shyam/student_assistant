'use client'

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react'
import { FullOverlay, InlineSpinner, SkeletonBlock } from '@/components/shared/loaders'
import { getSubjectsFor } from '@/lib/subjects/config'

const SCHOOL_BOARDS = ['CBSE', 'ICSE', 'STATE_BOARD', 'COMMON_CORE', 'OTHER']
const GRADES = Array.from({ length: 12 }, (_, index) => String(index + 1))
const STEPS = [
  { id: 'profile', label: 'Profile' },
  { id: 'year', label: 'Academic year' },
  { id: 'subjects', label: 'Grades and subjects' },
  { id: 'sections', label: 'Sections' },
  { id: 'classes', label: 'Classes' },
]

interface Profile {
  name: string
  city: string | null
  boards: string[]
  logoUrl: string | null
}
interface Year { id: string; label: string; status: string; startDate: string; endDate: string }
interface Section { id: string; grade: string; label: string; board: string; studentCount: number; academicYear: { status: string } }
interface SchoolClass {
  id: string
  subjectId: string
  subject: string
  teacher: { id: string; name: string; email: string } | null
  studentCount: number
}
interface ClassGroup { section: { id: string; grade: string; label: string; board: string }; classes: SchoolClass[] }
interface Teacher { id: string; name: string; email: string; status: string | null }

async function requestJson(url: string, init?: RequestInit) {
  const response = await fetch(url, init)
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'Request failed')
  return data
}

export default function SchoolSetupPage() {
  const [step, setStep] = useState('profile')
  const [profile, setProfile] = useState<Profile | null>(null)
  const [years, setYears] = useState<Year[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [classGroups, setClassGroups] = useState<ClassGroup[]>([])
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [gradeSubjects, setGradeSubjects] = useState<Array<{ grade: string; board: string; subjectId: string }>>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [name, setName] = useState('')
  const [city, setCity] = useState('')
  const [boards, setBoards] = useState<string[]>([])
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoPreview, setLogoPreview] = useState('')
  const [yearForm, setYearForm] = useState({ label: '', startDate: '', endDate: '' })
  const [subjectGrade, setSubjectGrade] = useState('9')
  const [subjectBoard, setSubjectBoard] = useState('CBSE')
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([])
  const [sectionGrade, setSectionGrade] = useState('9')
  const [sectionBoard, setSectionBoard] = useState('CBSE')
  const [sectionLabels, setSectionLabels] = useState('A,B')

  const subjectGroups = useMemo(() => getSubjectsFor(subjectBoard, subjectGrade), [subjectBoard, subjectGrade])
  const configuredSubjects = useMemo(
    () => new Set(gradeSubjects.filter((row) => row.grade === subjectGrade && row.board === subjectBoard).map((row) => row.subjectId)),
    [gradeSubjects, subjectGrade, subjectBoard],
  )

  useEffect(() => {
    setSelectedSubjects([...configuredSubjects])
  }, [configuredSubjects])

  async function load() {
    setLoading(true)
    setError('')
    try {
      const [profileData, yearData, sectionData, classData, teacherData, subjectData] = await Promise.all([
        requestJson('/api/school/profile'),
        requestJson('/api/school/years'),
        requestJson('/api/school/sections'),
        requestJson('/api/school/classes'),
        requestJson('/api/school/teachers'),
        requestJson('/api/school/grade-subjects'),
      ])
      setProfile(profileData)
      setName(profileData.name)
      setCity(profileData.city ?? '')
      setBoards(profileData.boards)
      setYears(yearData)
      setSections(sectionData)
      setClassGroups(classData)
      setTeachers(teacherData.teachers.filter((teacher: Teacher) => teacher.status === 'APPROVED'))
      setGradeSubjects(subjectData)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load setup')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [])

  function toggleBoard(board: string) {
    setBoards((current) => current.includes(board) ? current.filter((value) => value !== board) : [...current, board])
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault()
    setSaving(true); setError(''); setNotice('')
    try {
      const updated = await requestJson('/api/school/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, city, boards }),
      })
      setProfile(updated)
      if (logoFile) {
        const formData = new FormData()
        formData.set('file', logoFile)
        const uploaded = await requestJson('/api/school/logo', { method: 'POST', body: formData })
        setProfile((current) => current ? { ...current, logoUrl: uploaded.logoUrl } : current)
        setLogoFile(null)
      }
      setNotice('Profile saved.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save profile')
    } finally { setSaving(false) }
  }

  function chooseLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null
    setLogoFile(file)
    setLogoPreview(file ? URL.createObjectURL(file) : '')
  }

  async function saveYear(event: FormEvent) {
    event.preventDefault()
    setSaving(true); setError(''); setNotice('')
    try {
      await requestJson('/api/school/years', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(yearForm),
      })
      setYearForm({ label: '', startDate: '', endDate: '' })
      setYears(await requestJson('/api/school/years'))
      setNotice('Academic year saved.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save academic year')
    } finally { setSaving(false) }
  }

  async function activateYear(yearId: string) {
    setSaving(true); setError('')
    try {
      await requestJson(`/api/school/years/${yearId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activate: true }),
      })
      setYears(await requestJson('/api/school/years'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to activate year')
    } finally { setSaving(false) }
  }

  async function saveSubjects(event: FormEvent) {
    event.preventDefault()
    setSaving(true); setError(''); setNotice('')
    try {
      await requestJson('/api/school/grade-subjects', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grade: subjectGrade, board: subjectBoard, subjectIds: selectedSubjects }),
      })
      setGradeSubjects(await requestJson('/api/school/grade-subjects'))
      setNotice('Grade subjects saved.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save subjects')
    } finally { setSaving(false) }
  }

  async function createSections(event: FormEvent) {
    event.preventDefault()
    setSaving(true); setError(''); setNotice('')
    try {
      const labels = sectionLabels.split(',').map((label) => label.trim()).filter(Boolean)
      await requestJson('/api/school/sections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grade: sectionGrade, board: sectionBoard, labels }),
      })
      setSections(await requestJson('/api/school/sections'))
      setNotice('Sections created.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create sections')
    } finally { setSaving(false) }
  }

  async function generateClasses(sectionId?: string) {
    setGenerating(true); setError('')
    try {
      await requestJson('/api/school/classes/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sectionId ? { sectionId } : {}),
      })
      setClassGroups(await requestJson('/api/school/classes'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to generate classes')
    } finally { setGenerating(false) }
  }

  async function assign(classId: string, teacherId: string) {
    setError('')
    try {
      await requestJson(`/api/school/classes/${classId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ teacherId }),
      })
      setClassGroups(await requestJson('/api/school/classes'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to assign teacher')
    }
  }

  if (loading) return <div className="mx-auto max-w-5xl space-y-5 p-6"><SkeletonBlock variant="text" count={2} /><SkeletonBlock variant="card" count={3} /></div>

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <header>
        <h1 className="text-2xl font-bold">School setup</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Complete each step in any order. Each section saves independently.</p>
      </header>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5" aria-label="Setup steps">
        {STEPS.map((item, index) => (
          <li key={item.id}>
            <button type="button" onClick={() => setStep(item.id)} aria-current={step === item.id ? 'step' : undefined} className={`min-h-[44px] w-full rounded-lg border px-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${step === item.id ? 'border-blue-700 bg-blue-50 font-semibold text-blue-900 dark:bg-slate-800 dark:text-cyan-200' : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'}`}>
              <span className="mr-2">{index + 1}.</span>{item.label}
            </button>
          </li>
        ))}
      </ol>
      {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
      {notice ? <p role="status" aria-live="polite" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p> : null}

      {step === 'profile' ? (
        <section id="profile" className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold">1. School profile</h2>
          <form onSubmit={saveProfile} className="mt-4 space-y-4">
            <div>
              <label htmlFor="school-name" className="mb-1 block text-sm font-medium">School name</label>
              <input id="school-name" required maxLength={150} value={name} onChange={(event) => setName(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950" />
            </div>
            <div>
              <label htmlFor="school-city" className="mb-1 block text-sm font-medium">City</label>
              <input id="school-city" maxLength={100} value={city} onChange={(event) => setCity(event.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950" />
            </div>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Boards</legend>
              <div className="flex flex-wrap gap-3">
                {SCHOOL_BOARDS.map((board) => (
                  <label key={board} className="flex min-h-[44px] items-center gap-2 rounded-lg px-2">
                    <input type="checkbox" checked={boards.includes(board)} onChange={() => toggleBoard(board)} className="h-4 w-4 accent-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500" />
                    {board}
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor="school-logo" className="mb-1 block text-sm font-medium">School logo (PNG, JPG, WebP; up to 512 KB)</label>
              <input id="school-logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={chooseLogo} className="block min-h-[44px] w-full rounded-lg border border-slate-300 p-2 text-sm dark:border-slate-600" />
            </div>
            {(logoPreview || profile?.logoUrl) ? <img src={logoPreview || profile?.logoUrl || ''} alt={`${name || 'School'} logo preview`} className="h-20 w-20 rounded-xl border border-slate-200 object-cover" /> : null}
            <InlineSpinner loading={saving} label="Save profile" loadingLabel="Saving…" type="submit" className="rounded-lg bg-blue-700 px-5 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" />
          </form>
        </section>
      ) : null}

      {step === 'year' ? (
        <section id="year" className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold">2. Academic year</h2>
          <form onSubmit={saveYear} className="mt-4 grid gap-3 sm:grid-cols-3">
            <div><label htmlFor="year-label" className="mb-1 block text-sm font-medium">Label</label><input id="year-label" required maxLength={20} value={yearForm.label} onChange={(e) => setYearForm({ ...yearForm, label: e.target.value })} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950" /></div>
            <div><label htmlFor="year-start" className="mb-1 block text-sm font-medium">Start date</label><input id="year-start" type="date" required value={yearForm.startDate} onChange={(e) => setYearForm({ ...yearForm, startDate: e.target.value })} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950" /></div>
            <div><label htmlFor="year-end" className="mb-1 block text-sm font-medium">End date</label><input id="year-end" type="date" required value={yearForm.endDate} onChange={(e) => setYearForm({ ...yearForm, endDate: e.target.value })} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950" /></div>
            <InlineSpinner loading={saving} label="Save academic year" loadingLabel="Saving…" type="submit" className="rounded-lg bg-blue-700 px-5 font-semibold text-white sm:col-span-3" />
          </form>
          <ul className="mt-5 divide-y divide-slate-200 dark:divide-slate-700">
            {years.map((year) => <li key={year.id} className="flex min-h-[56px] items-center justify-between gap-3 py-2"><span>{year.label} · {year.status}</span>{year.status !== 'ACTIVE' ? <button type="button" onClick={() => void activateYear(year.id)} className="min-h-[44px] rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Activate</button> : null}</li>)}
          </ul>
        </section>
      ) : null}

      {step === 'subjects' ? (
        <section id="subjects" className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold">3. Grades and subjects</h2>
          <form onSubmit={saveSubjects} className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label htmlFor="subject-grade" className="mb-1 block text-sm font-medium">Grade</label><select id="subject-grade" value={subjectGrade} onChange={(e) => { setSubjectGrade(e.target.value); setSelectedSubjects([]) }} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950">{GRADES.map((grade) => <option key={grade}>{grade}</option>)}</select></div>
              <div><label htmlFor="subject-board" className="mb-1 block text-sm font-medium">Board</label><select id="subject-board" value={subjectBoard} onChange={(e) => { setSubjectBoard(e.target.value); setSelectedSubjects([]) }} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950">{(profile?.boards ?? []).map((board) => <option key={board}>{board}</option>)}</select></div>
            </div>
            <div className="space-y-4">
              {subjectGroups.map((group) => (
                <fieldset key={`${group.group}-${group.stream ?? ''}`}>
                  <legend className="mb-2 font-semibold">{group.group}{group.stream ? ` · ${group.stream}` : ''}</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {group.subjects.map((subject) => {
                      const checked = selectedSubjects.includes(subject.id)
                      const alreadySaved = configuredSubjects.has(subject.id)
                      return <label key={subject.id} className="flex min-h-[44px] items-center gap-3 rounded-lg border border-slate-200 px-3 dark:border-slate-700"><input type="checkbox" checked={checked} onChange={() => setSelectedSubjects((current) => checked ? current.filter((id) => id !== subject.id) : [...current, subject.id])} className="h-4 w-4 accent-blue-700" /><span>{subject.label}</span>{alreadySaved ? <span className="ml-auto text-xs text-emerald-700">Saved</span> : null}</label>
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">Select the complete subject set for this grade and board; saving replaces the current set.</p>
            <InlineSpinner loading={saving} label="Save subjects" loadingLabel="Saving…" type="submit" className="rounded-lg bg-blue-700 px-5 font-semibold text-white" />
          </form>
        </section>
      ) : null}

      {step === 'sections' ? (
        <section id="sections" className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold">4. Sections</h2>
          <form onSubmit={createSections} className="mt-4 grid gap-3 sm:grid-cols-3">
            <div><label htmlFor="section-grade" className="mb-1 block text-sm font-medium">Grade</label><select id="section-grade" value={sectionGrade} onChange={(e) => setSectionGrade(e.target.value)} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950">{GRADES.map((grade) => <option key={grade}>{grade}</option>)}</select></div>
            <div><label htmlFor="section-board" className="mb-1 block text-sm font-medium">Board</label><select id="section-board" value={sectionBoard} onChange={(e) => setSectionBoard(e.target.value)} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950">{(profile?.boards ?? []).map((board) => <option key={board}>{board}</option>)}</select></div>
            <div><label htmlFor="section-labels" className="mb-1 block text-sm font-medium">Section labels</label><input id="section-labels" value={sectionLabels} onChange={(e) => setSectionLabels(e.target.value)} placeholder="A,B,C" className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950" /></div>
            <InlineSpinner loading={saving} label="Create sections" loadingLabel="Saving…" type="submit" className="rounded-lg bg-blue-700 px-5 font-semibold text-white sm:col-span-3" />
          </form>
          <ul className="mt-5 grid gap-2 sm:grid-cols-2">
            {sections.map((section) => <li key={section.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700"><strong>{section.grade}-{section.label}</strong><span className="ml-2 text-sm text-slate-500">{section.board}</span><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{section.studentCount} students</p></li>)}
          </ul>
        </section>
      ) : null}

      {step === 'classes' ? (
        <section id="classes" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-lg font-semibold">5. Classes</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{teachers.length ? 'Generate and assign classes to approved teachers.' : 'Link a teacher first to assign generated classes.'}</p></div>
            <InlineSpinner loading={generating} label="Generate classes" loadingLabel="Generating…" type="button" onClick={() => void generateClasses()} className="rounded-lg bg-blue-700 px-5 font-semibold text-white" />
          </div>
          {classGroups.map((group) => (
            <div key={group.section.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <h3 className="font-semibold">Grade {group.section.grade}-{group.section.label}</h3>
              <div className="mt-3 divide-y divide-slate-200 dark:divide-slate-700">
                {group.classes.map((schoolClass) => <div key={schoolClass.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{schoolClass.subject}</p><p className="text-sm text-slate-500">{schoolClass.studentCount} students</p></div><label className="min-w-56"><span className="sr-only">Teacher for {schoolClass.subject} in {group.section.grade}-{group.section.label}</span><select value={schoolClass.teacher?.id ?? ''} onChange={(event) => { if (event.target.value) void assign(schoolClass.id, event.target.value) }} className="min-h-[44px] w-full rounded-lg border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-600 dark:bg-slate-950"><option value="">Select teacher</option>{teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name} · {teacher.email}</option>)}</select></label></div>)}
              </div>
            </div>
          ))}
          {classGroups.length === 0 ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">Save grade subjects and create sections before generating classes.</p> : null}
        </section>
      ) : null}
      <FullOverlay visible={generating} message="Generating classes" subMessage="This may take a moment." />
    </div>
  )
}
