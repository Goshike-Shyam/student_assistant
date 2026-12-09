'use client'

import { useEffect } from 'react'
import { SchoolBadge } from '@/components/school/SchoolBadge'

type Filters = { from: string; to: string; grade?: string; sectionId?: string; subjectId?: string }
type UsageData = {
  summary: Record<string, number>
  daily: Array<{ date: string; research: number; practice: number; assignments: number; sessions: number }>
  byGradeSection: Array<{ grade: string; section: string; activityCount: number; activeStudents: number }>
  bySubject: Array<{ subject: string; activityCount: number; activeStudents: number }>
  inactiveStudents: Array<{ name: string; admissionNo: string | null; grade: string; section: string; lastActive: string | null }>
}
type PrintProps = {
  report: string
  schoolName: string
  logoUrl: string | null
  filters: Filters
  generatedAt: string
  data: unknown
}

function Table({ headers, rows }: { headers: string[]; rows: Array<Array<string | number>> }) {
  return (
    <table className="print-table">
      <thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead>
      <tbody>{rows.length ? rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>) : <tr><td colSpan={headers.length}>No activity in this period.</td></tr>}</tbody>
    </table>
  )
}

export function PrintReportClient({ report, schoolName, logoUrl, filters, generatedAt, data }: PrintProps) {
  useEffect(() => {
    const timer = window.setTimeout(() => window.print(), 350)
    return () => window.clearTimeout(timer)
  }, [])

  const usage = data as UsageData
  const title = report === 'usage' ? 'Usage report'
    : report === 'outcomes' || report === 'students' ? 'Learning outcomes report'
      : report === 'safety' ? 'Safety overview'
        : report === 'assignments' ? 'Class assignments report'
          : 'Teachers report'
  const filterLabels = [
    `Date range: ${filters.from} to ${filters.to}`,
    filters.grade ? `Grade: ${filters.grade}` : null,
    filters.sectionId ? `Section ID: ${filters.sectionId}` : null,
    filters.subjectId ? `Subject: ${filters.subjectId}` : null,
  ].filter(Boolean).join(' · ')

  return (
    <main className="print-report mx-auto max-w-5xl space-y-6 p-5 text-slate-900">
      <style>{`
        @page { size: A4; margin: 16mm; }
        @media print {
          body { background: white !important; color: #111827 !important; }
          .print-report { max-width: none !important; padding: 0 !important; }
          .print-only-hidden { display: none !important; }
          .print-table { width: 100%; border-collapse: collapse; font-size: 9pt; }
          .print-table th, .print-table td { border: 1px solid #9ca3af; padding: 5px 6px; text-align: left; vertical-align: top; }
          .print-table thead { display: table-header-group; }
          .print-table tr { break-inside: avoid; page-break-inside: avoid; }
          .print-section { break-inside: avoid; page-break-inside: avoid; }
          .print-footer { position: fixed; bottom: -8mm; left: 0; right: 0; text-align: center; font-size: 8pt; color: #475569; }
        }
      `}</style>
      <header className="border-b-2 border-amber-600 pb-4">
        <div className="flex items-center gap-3">
          <SchoolBadge name={schoolName} logoUrl={logoUrl} size={52} />
          <div><p className="text-sm font-semibold">Student Assistant · Veda AI</p><h1 className="text-2xl font-bold">{schoolName}</h1></div>
        </div>
        <h2 className="mt-4 text-xl font-semibold">{title}</h2>
        <p className="mt-1 text-sm">{filterLabels}</p>
        <p className="mt-1 text-xs text-slate-600">Generated {new Date(generatedAt).toLocaleString()}</p>
      </header>
      {report === 'usage' ? (
        <div className="space-y-5">
          <section className="print-section"><h3 className="mb-2 font-semibold">Summary</h3><Table headers={['Metric', 'Value']} rows={Object.entries(usage.summary).map(([key, value]) => [key, value])} /></section>
          <section className="print-section"><h3 className="mb-2 font-semibold">Daily activity</h3><Table headers={['Date', 'Research', 'Practice', 'Assignments', 'Sessions']} rows={usage.daily.map((row) => [row.date, row.research, row.practice, row.assignments, row.sessions])} /></section>
          <section className="print-section"><h3 className="mb-2 font-semibold">Activity by grade and section</h3><Table headers={['Grade', 'Section', 'Activity', 'Active students']} rows={usage.byGradeSection.map((row) => [row.grade, row.section, row.activityCount, row.activeStudents])} /></section>
          <section className="print-section"><h3 className="mb-2 font-semibold">Activity by subject</h3><Table headers={['Subject', 'Activity', 'Active students']} rows={usage.bySubject.map((row) => [row.subject, row.activityCount, row.activeStudents])} /></section>
          <section className="print-section"><h3 className="mb-2 font-semibold">Inactive students</h3><Table headers={['Student', 'Admission number', 'Grade', 'Section', 'Last active']} rows={usage.inactiveStudents.map((row) => [row.name, row.admissionNo ?? '—', row.grade, row.section, row.lastActive ?? 'No activity'])} /></section>
        </div>
      ) : report === 'teachers' || report === 'assignments' ? (
        <section className="print-section"><h3 className="mb-2 font-semibold">{report === 'teachers' ? 'Approved teachers' : 'Class assignments'}</h3>{report === 'teachers' ? (
          <Table headers={['Teacher', 'Email', 'Classes', 'Assignments', 'Published', 'Submission rate', 'Pending review', 'Average review hours']} rows={(data as { teachers: Array<Record<string, unknown>> }).teachers.map((row) => [String(row.name), String(row.email), Number(row.classes), Number(row.assignmentsCreated), Number(row.published), `${Number(row.submissionRate)}%`, Number(row.pendingReview), row.averageReviewHours == null ? '—' : Number(row.averageReviewHours)])} />
        ) : (
          <Table headers={['Teacher', 'Class', 'Subject', 'Topic', 'Due date', 'Assigned', 'Submitted', 'Reviewed', 'Released', 'Overdue']} rows={(data as { assignments: Array<Record<string, unknown>> }).assignments.map((row) => [String(row.teacher), String(row.className), String(row.subject), String(row.topic), new Date(String(row.dueDate)).toLocaleDateString(), Number(row.assigned), Number(row.submitted), Number(row.reviewed), Number(row.released), Number(row.overdue)])} />
        )}</section>
      ) : report === 'safety' ? (
        <section className="print-section"><h3 className="mb-2 font-semibold">Flagged searches (truncated)</h3><p className="mb-3 text-xs">Only the first 80 characters of each search are shown; full conversations and AI responses are not available.</p><Table headers={['Date', 'Student', 'Admission number', 'Section', 'Reason', 'Search excerpt', 'Status', 'Note']} rows={(data as { items: Array<Record<string, unknown>> }).items.map((row) => [new Date(String(row.date)).toLocaleString(), String(row.studentName), String(row.admissionNo ?? '—'), String(row.section), String(row.reason), String(row.query), String(row.status), String(row.note ?? '—')])} /></section>
      ) : (
        <div className="space-y-5">
          <section className="print-section"><h3 className="mb-2 font-semibold">Practice averages by grade</h3><Table headers={['Grade', 'Average %', 'Attempts', 'Below 50%', '50–74%', '75% and above']} rows={(data as { averagePracticeByGrade: Array<Record<string, unknown>> }).averagePracticeByGrade.map((row) => [String(row.grade), row.averagePercent == null ? '—' : `${Number(row.averagePercent).toFixed(1)}%`, Number(row.attempts), Number(row.below50), Number(row.from50To74), Number(row.atLeast75)])} /></section>
          <section className="print-section"><h3 className="mb-2 font-semibold">Students</h3><Table headers={['Student', 'Admission number', 'Grade', 'Section', 'Last active', 'Research', 'Practice attempts', 'Practice average', 'Class submitted', 'Class assigned']} rows={(data as { students: Array<Record<string, unknown>> }).students.map((row) => [String(row.name), String(row.admissionNo ?? '—'), String(row.grade), String(row.section), row.lastActive ? new Date(String(row.lastActive)).toLocaleString() : 'No activity', Number(row.researchQueries), Number(row.practiceAttempts), row.averagePracticePercent == null ? '—' : `${Number(row.averagePracticePercent).toFixed(1)}%`, Number(row.classAssignmentsSubmitted), Number(row.classAssignmentsAssigned)])} /></section>
        </div>
      )}
      <div className="print-only-hidden flex justify-end"><button type="button" onClick={() => window.print()} className="min-h-[44px] rounded-lg bg-amber-600 px-4 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500">Print / Save as PDF</button></div>
      <footer className="print-footer">Generated by Student Assistant (Veda AI)</footer>
    </main>
  )
}
