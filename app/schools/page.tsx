import type { Metadata } from 'next'
import Link from 'next/link'
import { DEFAULT_TRIAL_DAYS, DEFAULT_TRIAL_SEAT_CAP } from '@/lib/school-config'
import { SchoolsLeadForm } from '@/components/schools/SchoolsLeadForm'

export const metadata: Metadata = {
  title: 'For Schools | Student Assistant',
  description: 'Bring curriculum-aligned AI learning, school-managed classes, and teacher-led support to your school.',
  robots: { index: true, follow: true },
}

const audiences = [
  ['Teachers', 'Create and assign work, then track submissions.'],
  ['Students', 'Get curriculum-aligned practice and AI help.'],
  ['School leaders', 'Manage teachers, students, and classes in one place.'],
  ['Parents', 'Optionally view progress through a family code.'],
]

const steps = [
  'Register your school',
  'Set up grades, sections, and subjects',
  'Invite teachers and students with a code or link',
  'Start learning',
]

export default function SchoolsPage() {
  return (
    <main>
      <section className="relative overflow-hidden border-b border-amber-200 bg-gradient-to-br from-amber-100 via-orange-50 to-white">
        <div aria-hidden="true" className="absolute -right-20 -top-20 h-80 w-80 rounded-full bg-orange-300/30 blur-3xl" />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1.1fr_.9fr] lg:items-center">
          <div>
            <p className="mb-4 inline-flex rounded-full border border-amber-300 bg-white/80 px-4 py-2 text-xs font-bold uppercase tracking-[0.18em] text-amber-800">For schools</p>
            <h1 className="max-w-3xl text-4xl font-black leading-tight text-amber-950 sm:text-6xl">AI learning for your whole school</h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-amber-900">A school-managed learning space where students get AI support, teachers guide learning, and leaders manage the school community.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/schools/start" className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-amber-700 px-6 font-semibold text-white shadow-md transition hover:bg-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-900 focus-visible:ring-offset-2">Start a free school trial</Link>
              <Link href="#contact" className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-amber-400 bg-white px-6 font-semibold text-amber-950 transition hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-900 focus-visible:ring-offset-2">Talk to us</Link>
            </div>
          </div>
          <div className="rounded-3xl border border-amber-200 bg-white/90 p-6 shadow-[0_20px_60px_rgba(120,53,15,.12)] sm:p-8">
            <p className="text-sm font-bold uppercase tracking-[0.15em] text-amber-700">A shared learning space</p>
            <ul className="mt-5 space-y-4 text-sm leading-relaxed text-amber-950">
              <li className="flex gap-3"><span aria-hidden="true" className="text-amber-600">✦</span><span>School leaders control who joins and what is set up.</span></li>
              <li className="flex gap-3"><span aria-hidden="true" className="text-amber-600">✦</span><span>Students can sign in with their admission number, without email.</span></li>
              <li className="flex gap-3"><span aria-hidden="true" className="text-amber-600">✦</span><span>Teachers join through school invitations and support their classes.</span></li>
            </ul>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-sm font-bold uppercase tracking-[0.16em] text-amber-700">Who it helps</p>
          <h2 className="mt-2 text-3xl font-extrabold text-amber-950">Built for the whole school community</h2>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {audiences.map(([title, description]) => (
            <article key={title} className="rounded-2xl border border-amber-200 bg-white p-6 shadow-sm">
              <h3 className="text-lg font-bold text-amber-950">{title}</h3>
              <p className="mt-3 leading-relaxed text-amber-900">{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="bg-amber-100/60 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-8">
          <p className="text-sm font-bold uppercase tracking-[0.16em] text-amber-700">How it works</p>
          <h2 className="mt-2 text-3xl font-extrabold text-amber-950">Start with your school, then grow together</h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, index) => (
              <li key={step} className="rounded-2xl border border-amber-200 bg-white p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 font-bold text-amber-800">{index + 1}</span>
                <p className="mt-4 font-semibold text-amber-950">{step}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-2">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.16em] text-amber-700">What your school gets</p>
            <h2 className="mt-2 text-3xl font-extrabold text-amber-950">Practical tools for school-managed learning</h2>
            <ul className="mt-6 space-y-4 text-amber-950">
              <li className="flex gap-3"><span aria-hidden="true">✓</span>Roster and class management</li>
              <li className="flex gap-3"><span aria-hidden="true">✓</span>Join by invite link or school code</li>
              <li className="flex gap-3"><span aria-hidden="true">✓</span>Student sign-in with admission number (no email needed)</li>
              <li className="flex gap-3"><span aria-hidden="true">✓</span>Teachers approved by your school</li>
              <li className="flex flex-wrap gap-3"><span aria-hidden="true">○</span>Usage analytics <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Coming soon</span></li>
              <li className="flex flex-wrap gap-3"><span aria-hidden="true">○</span>Reports and exports <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Coming soon</span></li>
            </ul>
          </div>
          <div className="rounded-3xl border border-amber-300 bg-gradient-to-br from-amber-100 to-orange-50 p-7 sm:p-9">
            <p className="text-sm font-bold uppercase tracking-[0.16em] text-amber-800">Free school trial</p>
            <h2 className="mt-3 text-3xl font-black text-amber-950">Try it with your school</h2>
            <p className="mt-4 text-lg text-amber-950"><strong>{DEFAULT_TRIAL_DAYS} days</strong>, up to <strong>{DEFAULT_TRIAL_SEAT_CAP} students</strong>, no card needed.</p>
            <p className="mt-3 text-sm leading-relaxed text-amber-900">After the trial, contact us for a school licence. There is no charge to start your trial.</p>
            <Link href="/schools/start" className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-amber-700 px-6 font-semibold text-white hover:bg-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-900 focus-visible:ring-offset-2">Start a free school trial</Link>
          </div>
        </div>
      </section>

      <section className="bg-white py-16">
        <div className="mx-auto max-w-4xl px-4 sm:px-8">
          <p className="text-sm font-bold uppercase tracking-[0.16em] text-amber-700">Frequently asked questions</p>
          <h2 className="mt-2 text-3xl font-extrabold text-amber-950">Good to know</h2>
          <div className="mt-6 space-y-3">
            <details className="rounded-xl border border-amber-200 p-5"><summary className="min-h-[44px] cursor-pointer font-semibold text-amber-950">How long is the trial, and how many students can join?</summary><p className="mt-2 text-amber-900">The trial lasts {DEFAULT_TRIAL_DAYS} days and supports up to {DEFAULT_TRIAL_SEAT_CAP} students.</p></details>
            <details className="rounded-xl border border-amber-200 p-5"><summary className="min-h-[44px] cursor-pointer font-semibold text-amber-950">What happens after the trial?</summary><p className="mt-2 text-amber-900">Contact us to discuss a school licence for continued access.</p></details>
            <details className="rounded-xl border border-amber-200 p-5"><summary className="min-h-[44px] cursor-pointer font-semibold text-amber-950">Do students need an email address?</summary><p className="mt-2 text-amber-900">No. Students can sign in with the school code and their admission number.</p></details>
            <details className="rounded-xl border border-amber-200 p-5"><summary className="min-h-[44px] cursor-pointer font-semibold text-amber-950">How do parents join?</summary><p className="mt-2 text-amber-900">Parents can optionally use a family code to view a learner's progress.</p></details>
            <details className="rounded-xl border border-amber-200 p-5"><summary className="min-h-[44px] cursor-pointer font-semibold text-amber-950">Who obtains consent for students under 18?</summary><p className="mt-2 text-amber-900">The school is responsible, as stated in the declaration shown during school registration.</p></details>
            <details className="rounded-xl border border-amber-200 p-5"><summary className="min-h-[44px] cursor-pointer font-semibold text-amber-950">How is school data handled?</summary><p className="mt-2 text-amber-900">See our <Link href="/privacy-policy" className="underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700">Privacy Policy</Link>.</p></details>
          </div>
        </div>
      </section>

      <section id="contact" className="scroll-mt-6 bg-gradient-to-br from-amber-100 to-orange-50 py-16">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-8 lg:grid-cols-[.8fr_1.2fr]">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.16em] text-amber-700">Talk to us</p>
            <h2 className="mt-2 text-3xl font-extrabold text-amber-950">Let’s find the right next step for your school</h2>
            <p className="mt-4 leading-relaxed text-amber-900">Share a few details and our team will follow up about bringing Student Assistant to your school.</p>
          </div>
          <SchoolsLeadForm />
        </div>
      </section>
    </main>
  )
}
