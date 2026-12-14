# CODEBASE MAP

Scope: repository snapshot read from source. Secrets are intentionally omitted or masked.

## 1. Stack

- Node: `v24.22.3`; npm `11.19.1`; package manager manifest [package.json](package.json).
- Next.js `^16.2.9`, React/React DOM `^19.3.1`, Tailwind CSS `3.4.4`.
- Prisma CLI/client `^4.16.2`, PostgreSQL via Prisma datasource in [prisma/schema.prisma](prisma/schema.prisma).
- Key deps: `@google/genai ^2.10.0`, `@google-cloud/text-to-speech ^6.4.1`, Supabase JS `2.37.0`, Upstash Redis `^1.41.1`, Jose `^6.2.19`, bcryptjs `^2.4.3`, Express `^4.22.2`, Nodemailer `^9.0.3`, Resend `^6.17.2`, ElevenLabs `^1.59.0`, Recharts `^3.9.2`, Sonner `^2.0.7`, Lucide React `0.518.0`, Playwright `^1.64.1`, TypeScript `5.6.2`.
- Scripts: `dev:web`, `dev:api`, `dev`, `prebuild`, `build`, `start`, `lint`, `format`, `prisma:generate`, `postinstall`, `prisma:migrate`, `db:studio`, `seed:admin`, `test`, `test:headed`, `test:debug`, `test:report`, `test:auth`, `test:student` ([package.json](package.json)).

## 2. Directory tree (depth 3)

```text
app/
  layout.tsx; page.tsx; globals.css; gamification-themes.css
  (student)/ library/ settings/
  admin/ ..., schools/[id]/, rollover/
  ai-tutor/ api/ assignments/ change-password/ chat/ dashboard/ feedback/
  join/ login/ parent/ parent-portal/ practice/ privacy-policy/ profile/
  renew/ research/ resources/ school/ schools/ signup/ subscribe/ teacher/
  terms-of-use/
components/
  admin/ assignments/ auth/ gamification/ icons/ join/ parent/ profile/
  school/ schools/ shared/loaders/ subjects/ teacher/ ui/
lib/
  auth, session, school, entitlement, AI, gamification, cache, email, subjects
  cache/ crypto/ emails/ gamification/ profile/ subjects/
server/
  index.ts middleware.ts prisma.ts routes.ts utils.ts
prisma/
  schema.prisma delete_user.sql migrations/
sql/
  school_batch1.sql through school_batch6.sql session_reset.sql
tests/
  e2e/auth.spec.ts e2e/student-flows.spec.ts
  entitlement.spec.ts school-auth.spec.ts school-batch2..6.spec.ts
  session-revocation.spec.ts student-session.spec.ts
scripts/
  check-no-localhost.mjs generate_api_word_doc.py migrate-passwords.ts
  probe-supabase-pooler.ts seed-school-demo.ts seed-super-admin.ts
```

## 3. Routes

### Pages

- `/` [app/page.tsx](app/page.tsx); `/subscribe` [app/subscribe/page.tsx](app/subscribe/page.tsx); `/login` [app/login/page.tsx](app/login/page.tsx); `/signup` [app/signup/page.tsx](app/signup/page.tsx); `/renew` [app/renew/page.tsx](app/renew/page.tsx); `/privacy-policy` [app/privacy-policy/page.tsx](app/privacy-policy/page.tsx); `/terms-of-use` [app/terms-of-use/page.tsx](app/terms-of-use/page.tsx); `/chat` [app/chat/page.tsx](app/chat/page.tsx); `/resources` [app/resources/page.tsx](app/resources/page.tsx); `/parent-portal` [app/parent-portal/page.tsx](app/parent-portal/page.tsx).
- Student: `/dashboard`, `/ai-tutor`, `/practice`, `/progress`, `/research`, `/change-password`, `/library`, `/settings`, `/profile`, `/profile/edit`, `/assignments`, `/assignments/[subject]`, `/assignments/history`, `/assignments/class/[submissionId]`. Files under [app/dashboard/page.tsx](app/dashboard/page.tsx), [app/ai-tutor/page.tsx](app/ai-tutor/page.tsx), [app/practice/page.tsx](app/practice/page.tsx), [app/progress/page.tsx](app/progress/page.tsx), [app/research/page.tsx](app/research/page.tsx), [app/change-password/page.tsx](app/change-password/page.tsx), [app/(student)/library/page.tsx](app/(student)/library/page.tsx), [app/(student)/settings/page.tsx](app/(student)/settings/page.tsx), [app/profile/page.tsx](app/profile/page.tsx), [app/profile/edit/page.tsx](app/profile/edit/page.tsx), [app/assignments/page.tsx](app/assignments/page.tsx), [app/assignments/[subject]/page.tsx](app/assignments/[subject]/page.tsx), [app/assignments/history/page.tsx](app/assignments/history/page.tsx), [app/assignments/class/[submissionId]/page.tsx](app/assignments/class/[submissionId]/page.tsx).
- Parent: `/parent`, `/parent/dashboard`, `/login`-surface `/parent/login`, `/parent/register`, `/parent/assignments`, `/parent/practice`, `/parent/progress`, `/parent/research`, `/parent/reports/assignments`, `/parent/warnings`, `/parent/settings`, `/parent/login-history`. Files under [app/parent/page.tsx](app/parent/page.tsx), [app/parent/dashboard/page.tsx](app/parent/dashboard/page.tsx), [app/parent/login/page.tsx](app/parent/login/page.tsx), [app/parent/register/page.tsx](app/parent/register/page.tsx), [app/parent/settings/page.tsx](app/parent/settings/page.tsx).
- Teacher: `/teacher`, `/teacher/login`, `/teacher/register`, `/teacher/verify-email`, `/teacher/dashboard`, `/teacher/profile`, `/teacher/analytics`, `/teacher/assignments`, `/teacher/assignments/create`, `/teacher/assignments/[id]/review`, `/teacher/assignments/[id]/status`, `/teacher/classes`, `/teacher/classes/create`, `/teacher/classes/join`, `/teacher/classes/[classId]`, `/teacher/classes/[classId]/students`, `/teacher/students`, `/teacher/students/enroll`. Files under [app/teacher/page.tsx](app/teacher/page.tsx), [app/teacher/layout.tsx](app/teacher/layout.tsx).
- Admin: `/admin`, `/admin/login`, `/admin/accept-invite`, `/admin/content`, `/admin/credits`, `/admin/features/podcast`, `/admin/feedback`, `/admin/financials`, `/admin/library`, `/admin/link-parent`, `/admin/progress`, `/admin/settings`, `/admin/users`, `/admin/schools`, `/admin/schools/new`, `/admin/schools/[id]`, `/admin/schools/[id]/rollover`, `/admin/schools/leads`, `/admin/schools/link-requests`, `/admin/schools/overrides`. Files under [app/admin/page.tsx](app/admin/page.tsx), [app/admin/layout.tsx](app/admin/layout.tsx).
- School: `/school`, `/school/login`, `/school/forgot`, `/school/reset/[token]`, `/school/setup/[token]`, `/school/account`, `/school/branding`, `/school/dashboard`, `/school/invites`, `/school/reports`, `/school/reports/print`, `/school/safety`, `/school/setup`, `/school/setup/year-end`, `/school/students`, `/school/teachers`. Files under [app/school/page.tsx](app/school/page.tsx), [app/school/(portal)/layout.tsx](app/school/(portal)/layout.tsx).
- Public school/join: `/schools`, `/schools/start`, `/schools/start/sent`, `/schools/verify/[token]`, `/join`, `/join/start`, `/join/[token]`, `/feedback`. Files under [app/schools/page.tsx](app/schools/page.tsx), [app/join/page.tsx](app/join/page.tsx), [app/feedback/page.tsx](app/feedback/page.tsx).
- Page auth is centralized by [middleware.ts](middleware.ts); public pages include `/`, `/subscribe`, `/login`, `/sign-in`, `/register`, `/teacher/login`, `/teacher/register`, `/teacher/verify-email`, `/teacher/classes/join`, `/admin/login`, `/admin/accept-invite`, `/parent/login`, `/parent/register`, `/renew`, `/schools`, `/api/schools/*`, `/join`, plus `/school/login*` and `/school/setup*`.

### API routes

Format: `METHODS | shared auth helper or route-local auth | Prisma/raw table focus | file`.

- `/api/admin/accept-invite` GET,POST | route-local | AdminInvite | [app/api/admin/accept-invite/route.ts](app/api/admin/accept-invite/route.ts)
- `/api/admin/accounts/[type]/[id]/revoke-sessions` POST | getAdminSession | Admin,SchoolAdmin,Teacher,User | [app/api/admin/accounts/[type]/[id]/revoke-sessions/route.ts](app/api/admin/accounts/[type]/[id]/revoke-sessions/route.ts)
- `/api/admin/accounts/admin/[id]/deactivate` POST | getAdminSession | Admin | [app/api/admin/accounts/admin/[id]/deactivate/route.ts](app/api/admin/accounts/admin/[id]/deactivate/route.ts)
- `/api/admin/accounts` GET | getAdminSession | Admin | [app/api/admin/accounts/route.ts](app/api/admin/accounts/route.ts)
- `/api/admin/auth/login` POST | route-local | Admin | [app/api/admin/auth/login/route.ts](app/api/admin/auth/login/route.ts)
- `/api/admin/credits` GET | getAdminSession | AiCreditDailySummary,User | [app/api/admin/credits/route.ts](app/api/admin/credits/route.ts)
- `/api/admin/entitlement-overrides` DELETE,GET,POST | route-local | EntitlementOverride,Teacher,User | [app/api/admin/entitlement-overrides/route.ts](app/api/admin/entitlement-overrides/route.ts)
- `/api/admin/features/podcast` GET,POST | getAdminSession | Teacher,User | [app/api/admin/features/podcast/route.ts](app/api/admin/features/podcast/route.ts)
- `/api/admin/feedback` GET,PATCH | getAdminSession | Feedback | [app/api/admin/feedback/route.ts](app/api/admin/feedback/route.ts)
- `/api/admin/invite` POST | getAdminSession | Admin,AdminInvite | [app/api/admin/invite/route.ts](app/api/admin/invite/route.ts)
- `/api/admin/library` DELETE,GET,PATCH,POST,PUT | getAdminSession | LibraryConfig,LibraryItem | [app/api/admin/library/route.ts](app/api/admin/library/route.ts)
- `/api/admin/link-parent-child` DELETE,GET,POST | getAdminSession | User | [app/api/admin/link-parent-child/route.ts](app/api/admin/link-parent-child/route.ts)
- `/api/admin/link-requests/[id]/decision` POST | route-local | SchoolLinkRequest | [app/api/admin/link-requests/[id]/decision/route.ts](app/api/admin/link-requests/[id]/decision/route.ts)
- `/api/admin/link-requests` GET | route-local | SchoolLinkRequest,SchoolSection,Teacher,User | [app/api/admin/link-requests/route.ts](app/api/admin/link-requests/route.ts)
- `/api/admin/notifications/read` POST | getAdminSession | Notification | [app/api/admin/notifications/read/route.ts](app/api/admin/notifications/read/route.ts)
- `/api/admin/notifications` GET | getAdminSession | AiCreditLog,Notification,User | [app/api/admin/notifications/route.ts](app/api/admin/notifications/route.ts)
- `/api/admin/rate-limit/reset` GET,POST | getAdminSession | cache keys | [app/api/admin/rate-limit/reset/route.ts](app/api/admin/rate-limit/reset/route.ts)
- `/api/admin/school-leads` GET,PATCH | route-local | SchoolLead | [app/api/admin/school-leads/route.ts](app/api/admin/school-leads/route.ts)
- `/api/admin/schools/[id]/admin-link` POST | route-local | SchoolAdmin | [app/api/admin/schools/[id]/admin-link/route.ts](app/api/admin/schools/[id]/admin-link/route.ts)
- `/api/admin/schools/[id]/code` POST | route-local | School | [app/api/admin/schools/[id]/code/route.ts](app/api/admin/schools/[id]/code/route.ts)
- `/api/admin/schools/[id]/renew` POST | route-local | licence/school raw tables | [app/api/admin/schools/[id]/renew/route.ts](app/api/admin/schools/[id]/renew/route.ts)
- `/api/admin/schools/[id]/rollover/[[...action]]` DELETE,GET,PATCH,POST | route-local | raw rollover tables | [app/api/admin/schools/[id]/rollover/[[...action]]/route.ts](app/api/admin/schools/[id]/rollover/[[...action]]/route.ts)
- `/api/admin/schools/[id]` GET,PATCH | route-local | School,SchoolAuditLog,Teacher,User | [app/api/admin/schools/[id]/route.ts](app/api/admin/schools/[id]/route.ts)
- `/api/admin/schools` GET,POST | route-local | School,Teacher,User | [app/api/admin/schools/route.ts](app/api/admin/schools/route.ts)
- `/api/admin/users/[id]` GET | getAdminSession | User | [app/api/admin/users/[id]/route.ts](app/api/admin/users/[id]/route.ts)
- `/api/admin/users` GET | getAdminSession | User | [app/api/admin/users/route.ts](app/api/admin/users/route.ts)
- `/api/admin/verify-session` GET | getAdminSession | session-only | [app/api/admin/verify-session/route.ts](app/api/admin/verify-session/route.ts)
- `/api/ai-tutor` POST | route-local | StudentPreferences | [app/api/ai-tutor/route.ts](app/api/ai-tutor/route.ts)
- `/api/assignments/generate` POST | route-local | GeneratedAssignment | [app/api/assignments/generate/route.ts](app/api/assignments/generate/route.ts)
- `/api/assignments/history` GET | route-local | TeacherAssignmentSubmission | [app/api/assignments/history/route.ts](app/api/assignments/history/route.ts)
- `/api/assignments/submit` POST | route-local | GeneratedAssignment,User | [app/api/assignments/submit/route.ts](app/api/assignments/submit/route.ts)
- `/api/auth/logout` POST | route-local | none | [app/api/auth/logout/route.ts](app/api/auth/logout/route.ts)
- `/api/auth/signin` POST | route-local | School,User | [app/api/auth/signin/route.ts](app/api/auth/signin/route.ts)
- `/api/auth/signup` POST | route-local | ChildSubject,User | [app/api/auth/signup/route.ts](app/api/auth/signup/route.ts)
- `/api/auth/verify-password` POST | getTeacherSession,getStudentSession | Teacher,User | [app/api/auth/verify-password/route.ts](app/api/auth/verify-password/route.ts)
- `/api/cron/assignment-reminders` GET | CRON bearer/route-local | AssignmentReminder,TeacherAssignment,TeacherAssignmentSubmission | [app/api/cron/assignment-reminders/route.ts](app/api/cron/assignment-reminders/route.ts)
- `/api/cron/school-notifications` GET | CRON bearer/route-local | JoinRequest,School,SchoolLinkRequest,User | [app/api/cron/school-notifications/route.ts](app/api/cron/school-notifications/route.ts)
- `/api/feedback/public` GET | public | Feedback | [app/api/feedback/public/route.ts](app/api/feedback/public/route.ts)
- `/api/feedback` POST | getTeacherSession/getParentSession/getStudentSession | Feedback | [app/api/feedback/route.ts](app/api/feedback/route.ts)
- `/api/feedback/upload` POST | route-local | local Supabase/filesystem storage | [app/api/feedback/upload/route.ts](app/api/feedback/upload/route.ts)
- `/api/join/info` GET | route-local | AcademicYear,SchoolSection | [app/api/join/info/route.ts](app/api/join/info/route.ts)
- `/api/join/student` POST | route-local | raw/Prisma join tables | [app/api/join/student/route.ts](app/api/join/student/route.ts)
- `/api/join/teacher` POST | route-local | JoinRequest,Teacher | [app/api/join/teacher/route.ts](app/api/join/teacher/route.ts)
- `/api/parent/auth/login` POST | route-local | ParentSession,User | [app/api/parent/auth/login/route.ts](app/api/parent/auth/login/route.ts)
- `/api/parent/auth/logout` POST | route-local | none | [app/api/parent/auth/logout/route.ts](app/api/parent/auth/logout/route.ts)
- `/api/parent/auth/register` POST | route-local | User | [app/api/parent/auth/register/route.ts](app/api/parent/auth/register/route.ts)
- `/api/parent/child/[childId]/assignments` GET | parent-child guard/route-local | GeneratedAssignment,TeacherAssignmentSubmission | [app/api/parent/child/[childId]/assignments/route.ts](app/api/parent/child/[childId]/assignments/route.ts)
- `/api/parent/child/[childId]/login-history` GET | parent-child guard/route-local | StudentXpLog | [app/api/parent/child/[childId]/login-history/route.ts](app/api/parent/child/[childId]/login-history/route.ts)
- `/api/parent/child/[childId]/practice` GET | parent-child guard/route-local | PracticeAttempt | [app/api/parent/child/[childId]/practice/route.ts](app/api/parent/child/[childId]/practice/route.ts)
- `/api/parent/child/[childId]/progress` GET | parent-child guard/route-local | GeneratedAssignment,PracticeAttempt,TeacherAssignmentSubmission | [app/api/parent/child/[childId]/progress/route.ts](app/api/parent/child/[childId]/progress/route.ts)
- `/api/parent/child/[childId]/research` GET | parent-child guard/route-local | SearchQuery | [app/api/parent/child/[childId]/research/route.ts](app/api/parent/child/[childId]/research/route.ts)
- `/api/parent/child/[childId]/warnings` GET | parent-child guard/route-local | SearchQuery | [app/api/parent/child/[childId]/warnings/route.ts](app/api/parent/child/[childId]/warnings/route.ts)
- `/api/parent/dashboard` GET | getParentSession | PracticeAttempt,SearchQuery,User | [app/api/parent/dashboard/route.ts](app/api/parent/dashboard/route.ts)
- `/api/parent/family-code` GET | getParentSession | User/family code | [app/api/parent/family-code/route.ts](app/api/parent/family-code/route.ts)
- `/api/parent/notifications/read` POST | route-local | Notification | [app/api/parent/notifications/read/route.ts](app/api/parent/notifications/read/route.ts)
- `/api/parent/notifications` GET | route-local | Notification,ParentReport,TeacherAssignmentSubmission,User | [app/api/parent/notifications/route.ts](app/api/parent/notifications/route.ts)
- `/api/parent/preferences` GET,POST | route-local | UserFeatureAccess | [app/api/parent/preferences/route.ts](app/api/parent/preferences/route.ts)
- `/api/parent/profile` GET,POST | getParentSession | User | [app/api/parent/profile/route.ts](app/api/parent/profile/route.ts)
- `/api/parent/sessions/revoke` POST | getParentSession | session revocation cache/table | [app/api/parent/sessions/revoke/route.ts](app/api/parent/sessions/revoke/route.ts)
- `/api/podcasts/generate` GET,POST | getTeacherSession | Podcast,User | [app/api/podcasts/generate/route.ts](app/api/podcasts/generate/route.ts)
- `/api/practice/generate` POST | route-local | PracticeTest,PracticeAttempt,User | [app/api/practice/generate/route.ts](app/api/practice/generate/route.ts)
- `/api/practice/history` GET | route-local | PracticeAttempt,PracticeTest | [app/api/practice/history/route.ts](app/api/practice/history/route.ts)
- `/api/practice/metrics` GET | route-local | PracticeAttempt,PracticeTest | [app/api/practice/metrics/route.ts](app/api/practice/metrics/route.ts)
- `/api/practice/search` GET | route-local | PracticeTest | [app/api/practice/search/route.ts](app/api/practice/search/route.ts)
- `/api/practice/subjects` GET | route-local | ChildSubject | [app/api/practice/subjects/route.ts](app/api/practice/subjects/route.ts)
- `/api/practice/submit` POST | route-local | PracticeAttempt,PracticeTest,User | [app/api/practice/submit/route.ts](app/api/practice/submit/route.ts)
- `/api/school/account/password` POST | getSchoolSession | SchoolAdmin | [app/api/school/account/password/route.ts](app/api/school/account/password/route.ts)
- `/api/school/auth/forgot` POST | route-local | SchoolAdmin,SchoolAdminReset | [app/api/school/auth/forgot/route.ts](app/api/school/auth/forgot/route.ts)
- `/api/school/auth/login` POST | route-local | SchoolAdmin | [app/api/school/auth/login/route.ts](app/api/school/auth/login/route.ts)
- `/api/school/auth/logout` POST | route-local | none | [app/api/school/auth/logout/route.ts](app/api/school/auth/logout/route.ts)
- `/api/school/auth/reset` POST | route-local | SchoolAdminReset/SchoolAdmin | [app/api/school/auth/reset/route.ts](app/api/school/auth/reset/route.ts)
- `/api/school/auth/setup` POST | route-local | SchoolAdmin | [app/api/school/auth/setup/route.ts](app/api/school/auth/setup/route.ts)
- `/api/school/classes/[id]` GET,PATCH | route-local | SchoolClass | [app/api/school/classes/[id]/route.ts](app/api/school/classes/[id]/route.ts)
- `/api/school/classes/generate` POST | route-local | AcademicYear | [app/api/school/classes/generate/route.ts](app/api/school/classes/generate/route.ts)
- `/api/school/classes` GET | route-local | SchoolClass | [app/api/school/classes/route.ts](app/api/school/classes/route.ts)
- `/api/school/export` GET | route-local | School/raw report tables | [app/api/school/export/route.ts](app/api/school/export/route.ts)
- `/api/school/grade-subjects` GET,PUT | route-local | School,SchoolGradeSubject | [app/api/school/grade-subjects/route.ts](app/api/school/grade-subjects/route.ts)
- `/api/school/invites/[id]` DELETE,GET | route-local | SchoolInvite | [app/api/school/invites/[id]/route.ts](app/api/school/invites/[id]/route.ts)
- `/api/school/invites` GET,POST | route-local | SchoolInvite,SchoolSection | [app/api/school/invites/route.ts](app/api/school/invites/route.ts)
- `/api/school/lead` POST | requireSchoolSession | SchoolAdmin,SchoolLead | [app/api/school/lead/route.ts](app/api/school/lead/route.ts)
- `/api/school/link-requests/[id]/decision` POST | route-local | AcademicYear,SchoolLinkRequest,SchoolSection | [app/api/school/link-requests/[id]/decision/route.ts](app/api/school/link-requests/[id]/decision/route.ts)
- `/api/school/link-requests` GET | route-local | SchoolLinkRequest,Teacher,User | [app/api/school/link-requests/route.ts](app/api/school/link-requests/route.ts)
- `/api/school/logo` DELETE,POST | route-local | School | [app/api/school/logo/route.ts](app/api/school/logo/route.ts)
- `/api/school/me` GET | requireSchoolSession | SchoolAdmin,User | [app/api/school/me/route.ts](app/api/school/me/route.ts)
- `/api/school/profile` GET,PATCH | route-local | School | [app/api/school/profile/route.ts](app/api/school/profile/route.ts)
- `/api/school/reports/[report]` GET | route-local | raw report queries | [app/api/school/reports/[report]/route.ts](app/api/school/reports/[report]/route.ts)
- `/api/school/rollover/[id]/report.csv` GET | route-local | raw rollover tables | [app/api/school/rollover/[id]/report.csv/route.ts](app/api/school/rollover/[id]/report.csv/route.ts)
- `/api/school/rollover/items` PATCH | route-local | raw rollover item tables | [app/api/school/rollover/items/route.ts](app/api/school/rollover/items/route.ts)
- `/api/school/rollover/retry` POST | route-local | raw rollover tables | [app/api/school/rollover/retry/route.ts](app/api/school/rollover/retry/route.ts)
- `/api/school/rollover` DELETE,GET,POST | route-local | raw rollover tables | [app/api/school/rollover/route.ts](app/api/school/rollover/route.ts)
- `/api/school/rollover/step` POST | route-local | raw rollover tables | [app/api/school/rollover/step/route.ts](app/api/school/rollover/step/route.ts)
- `/api/school/safety/[queryId]` PATCH | route-local | SearchQuery/SchoolFlagReview | [app/api/school/safety/[queryId]/route.ts](app/api/school/safety/[queryId]/route.ts)
- `/api/school/safety` GET | route-local | SearchQuery/SchoolFlagReview | [app/api/school/safety/route.ts](app/api/school/safety/route.ts)
- `/api/school/sections/[id]` DELETE,GET | route-local | SchoolClass,SchoolSection,User | [app/api/school/sections/[id]/route.ts](app/api/school/sections/[id]/route.ts)
- `/api/school/sections` GET,POST | route-local | AcademicYear,School,SchoolSection,User | [app/api/school/sections/route.ts](app/api/school/sections/route.ts)
- `/api/school/sessions/revoke` POST | getSchoolSession | session revocation | [app/api/school/sessions/revoke/route.ts](app/api/school/sessions/revoke/route.ts)
- `/api/school/students/[id]/reset-password` POST | route-local | User | [app/api/school/students/[id]/reset-password/route.ts](app/api/school/students/[id]/reset-password/route.ts)
- `/api/school/students/[id]` DELETE,GET,PATCH | route-local | SchoolSection,User | [app/api/school/students/[id]/route.ts](app/api/school/students/[id]/route.ts)
- `/api/school/students` GET | route-local | SchoolSection,User | [app/api/school/students/route.ts](app/api/school/students/route.ts)
- `/api/school/summary` GET | route-local | AcademicYear,JoinRequest,School,SchoolClass,SchoolGradeSubject,SchoolInvite,SchoolSection,Teacher,User | [app/api/school/summary/route.ts](app/api/school/summary/route.ts)
- `/api/school/teachers/[id]/decision` POST | route-local | School,Teacher | [app/api/school/teachers/[id]/decision/route.ts](app/api/school/teachers/[id]/decision/route.ts)
- `/api/school/teachers/[id]/remove` POST | route-local | SchoolClass,Teacher | [app/api/school/teachers/[id]/remove/route.ts](app/api/school/teachers/[id]/remove/route.ts)
- `/api/school/teachers/[id]` GET | route-local | Teacher | [app/api/school/teachers/[id]/route.ts](app/api/school/teachers/[id]/route.ts)
- `/api/school/teachers/link` POST | route-local | Teacher | [app/api/school/teachers/link/route.ts](app/api/school/teachers/link/route.ts)
- `/api/school/teachers` GET | route-local | JoinRequest,Teacher | [app/api/school/teachers/route.ts](app/api/school/teachers/route.ts)
- `/api/school/years/[id]` PATCH | route-local | AcademicYear | [app/api/school/years/[id]/route.ts](app/api/school/years/[id]/route.ts)
- `/api/school/years` GET,POST | route-local | AcademicYear | [app/api/school/years/route.ts](app/api/school/years/route.ts)
- `/api/schools/brand` GET | route-local/public | School | [app/api/schools/brand/route.ts](app/api/schools/brand/route.ts)
- `/api/schools/lead` POST | route-local/public | SchoolLead | [app/api/schools/lead/route.ts](app/api/schools/lead/route.ts)
- `/api/schools/signup` POST | route-local/public | SchoolAdmin,SchoolSignup | [app/api/schools/signup/route.ts](app/api/schools/signup/route.ts)
- `/api/schools/verify` POST | route-local/public | School,SchoolAdmin,SchoolSignup | [app/api/schools/verify/route.ts](app/api/schools/verify/route.ts)
- `/api/search/history/[studentId]` GET | route-local | SearchQuery | [app/api/search/history/[studentId]/route.ts](app/api/search/history/[studentId]/route.ts)
- `/api/search` POST | getStudentSession | SearchQuery,SearchResponse | [app/api/search/route.ts](app/api/search/route.ts)
- `/api/sessions/end` POST | route-local | none | [app/api/sessions/end/route.ts](app/api/sessions/end/route.ts)
- `/api/sessions/start` POST | route-local | StudentSession | [app/api/sessions/start/route.ts](app/api/sessions/start/route.ts)
- `/api/status` GET | public | none | [app/api/status/route.ts](app/api/status/route.ts)
- `/api/student/change-password` POST | getStudentSession | User | [app/api/student/change-password/route.ts](app/api/student/change-password/route.ts)
- `/api/student/gamification/badges` GET | route-local | StudentBadge | [app/api/student/gamification/badges/route.ts](app/api/student/gamification/badges/route.ts)
- `/api/student/gamification/leaderboard` GET | route-local | ClassEnrollment,StudentPreferences,StudentXpLog | [app/api/student/gamification/leaderboard/route.ts](app/api/student/gamification/leaderboard/route.ts)
- `/api/student/gamification/stats` GET | route-local | StudentPreferences,User,UserFeatureAccess | [app/api/student/gamification/stats/route.ts](app/api/student/gamification/stats/route.ts)
- `/api/student/library/[id]/view` POST | route-local | LibraryItem | [app/api/student/library/[id]/view/route.ts](app/api/student/library/[id]/view/route.ts)
- `/api/student/library` GET | route-local | LibraryItem,User | [app/api/student/library/route.ts](app/api/student/library/route.ts)
- `/api/student/link-parent` POST | getStudentSession | User | [app/api/student/link-parent/route.ts](app/api/student/link-parent/route.ts)
- `/api/student/notifications/read` POST | route-local | Notification | [app/api/student/notifications/read/route.ts](app/api/student/notifications/read/route.ts)
- `/api/student/notifications` GET | route-local | Notification,TeacherAssignmentSubmission | [app/api/student/notifications/route.ts](app/api/student/notifications/route.ts)
- `/api/student/preferences` GET,POST | route-local | StudentPreferences | [app/api/student/preferences/route.ts](app/api/student/preferences/route.ts)
- `/api/student/profile` GET,PUT | getStudentSession | ChildSubject,User | [app/api/student/profile/route.ts](app/api/student/profile/route.ts)
- `/api/student/progress` GET | route-local | PracticeAttempt,SearchQuery,StudentSession,TeacherAssignmentSubmission | [app/api/student/progress/route.ts](app/api/student/progress/route.ts)
- `/api/student/research-history` GET | route-local | SearchQuery | [app/api/student/research-history/route.ts](app/api/student/research-history/route.ts)
- `/api/student/school-link` DELETE,GET,POST | getStudentSession | AcademicYear,SchoolAdmin,SchoolLinkRequest,SchoolSection,User | [app/api/student/school-link/route.ts](app/api/student/school-link/route.ts)
- `/api/student/sessions/revoke` POST | getStudentSession | session revocation | [app/api/student/sessions/revoke/route.ts](app/api/student/sessions/revoke/route.ts)
- `/api/student/teacher-assignments/[id]/submit` POST | route-local | TeacherAssignmentSubmission | [app/api/student/teacher-assignments/[id]/submit/route.ts](app/api/student/teacher-assignments/[id]/submit/route.ts)
- `/api/student/teacher-assignments` GET | route-local | TeacherAssignmentSubmission | [app/api/student/teacher-assignments/route.ts](app/api/student/teacher-assignments/route.ts)
- `/api/subjects` GET | route-local | ChildSubject | [app/api/subjects/route.ts](app/api/subjects/route.ts)
- `/api/teacher/analytics` GET | getTeacherSession | ClassEnrollment,TeacherAssignment,TeacherAssignmentSubmission,TeacherClass | [app/api/teacher/analytics/route.ts](app/api/teacher/analytics/route.ts)
- `/api/teacher/assignments/[id]/remind` POST | getTeacherSession | AssignmentReminder,ParentCommunicationLog,Teacher,TeacherAssignment,TeacherAssignmentSubmission | [app/api/teacher/assignments/[id]/remind/route.ts](app/api/teacher/assignments/[id]/remind/route.ts)
- `/api/teacher/assignments/[id]/review` GET,POST | getTeacherSession | TeacherAssignment,TeacherAssignmentSubmission,User | [app/api/teacher/assignments/[id]/review/route.ts](app/api/teacher/assignments/[id]/review/route.ts)
- `/api/teacher/assignments/[id]` PATCH,PUT | getTeacherSession | Teacher,TeacherAssignment,TeacherAssignmentSubmission | [app/api/teacher/assignments/[id]/route.ts](app/api/teacher/assignments/[id]/route.ts)
- `/api/teacher/assignments/[id]/status` GET | getTeacherSession | TeacherAssignment,TeacherAssignmentSubmission | [app/api/teacher/assignments/[id]/status/route.ts](app/api/teacher/assignments/[id]/status/route.ts)
- `/api/teacher/assignments/generate` POST | getTeacherSession | ClassEnrollment,TeacherAssignment,TeacherAssignmentSubmission,TeacherClass | [app/api/teacher/assignments/generate/route.ts](app/api/teacher/assignments/generate/route.ts)
- `/api/teacher/assignments` GET | getTeacherSession | TeacherAssignment,TeacherAssignmentSubmission | [app/api/teacher/assignments/route.ts](app/api/teacher/assignments/route.ts)
- `/api/teacher/auth/login` POST | route-local | Teacher | [app/api/teacher/auth/login/route.ts](app/api/teacher/auth/login/route.ts)
- `/api/teacher/auth/logout` POST | route-local | none | [app/api/teacher/auth/logout/route.ts](app/api/teacher/auth/logout/route.ts)
- `/api/teacher/auth/register` POST | route-local | Admin,Teacher | [app/api/teacher/auth/register/route.ts](app/api/teacher/auth/register/route.ts)
- `/api/teacher/auth/resend-verification` POST | route-local | Teacher,TeacherVerificationToken | [app/api/teacher/auth/resend-verification/route.ts](app/api/teacher/auth/resend-verification/route.ts)
- `/api/teacher/auth/verify-email` POST | route-local | Teacher,TeacherVerificationToken | [app/api/teacher/auth/verify-email/route.ts](app/api/teacher/auth/verify-email/route.ts)
- `/api/teacher/classes/[classId]/enroll` POST | getTeacherSession | ClassInviteToken,TeacherClass,User | [app/api/teacher/classes/[classId]/enroll/route.ts](app/api/teacher/classes/[classId]/enroll/route.ts)
- `/api/teacher/classes/[classId]/invite-token` POST | getTeacherSession | ClassInviteToken,TeacherClass | [app/api/teacher/classes/[classId]/invite-token/route.ts](app/api/teacher/classes/[classId]/invite-token/route.ts)
- `/api/teacher/classes/[classId]/students` DELETE,GET | getTeacherSession | ClassEnrollment,Teacher,TeacherAssignment,TeacherAssignmentSubmission,TeacherClass | [app/api/teacher/classes/[classId]/students/route.ts](app/api/teacher/classes/[classId]/students/route.ts)
- `/api/teacher/classes` GET,POST | getTeacherSession | Teacher,TeacherClass | [app/api/teacher/classes/route.ts](app/api/teacher/classes/route.ts)
- `/api/teacher/notifications/read` POST | getTeacherSession | Notification | [app/api/teacher/notifications/read/route.ts](app/api/teacher/notifications/read/route.ts)
- `/api/teacher/notifications` GET | getTeacherSession | Notification,TeacherAssignment,TeacherAssignmentSubmission | [app/api/teacher/notifications/route.ts](app/api/teacher/notifications/route.ts)
- `/api/teacher/profile` GET,PUT | getTeacherSession | Teacher | [app/api/teacher/profile/route.ts](app/api/teacher/profile/route.ts)
- `/api/teacher/sessions/revoke` POST | getTeacherSession | session revocation | [app/api/teacher/sessions/revoke/route.ts](app/api/teacher/sessions/revoke/route.ts)
- `/api/teacher/students/[userId]/reset-password` POST | getTeacherSession | Teacher,User | [app/api/teacher/students/[userId]/reset-password/route.ts](app/api/teacher/students/[userId]/reset-password/route.ts)
- `/api/teacher/students` GET | getTeacherSession | TeacherClass | [app/api/teacher/students/route.ts](app/api/teacher/students/route.ts)
- `/api/teacher/students/search` GET | getTeacherSession | User | [app/api/teacher/students/search/route.ts](app/api/teacher/students/search/route.ts)
- `/api/users/[id]/subjects` GET | getAdminSession,getParentSession,getStudentSession | ChildSubject | [app/api/users/[id]/subjects/route.ts](app/api/users/[id]/subjects/route.ts)

There is also a supplemental Express router mounted locally by [server/index.ts](server/index.ts). Route definitions are in [server/routes.ts](server/routes.ts): user CRUD/auth, subjects, assignments/submissions, generated assignments, practice, search/research, gamification, class/teacher, and AI endpoints. This map’s “Every API route” inventory covers Next route handlers under [app/api/](app/api/); Express paths are `/users`, `/auth/signin`, `/users/:id`, `/subjects`, assignment/practice/search and similar paths as declared in [server/routes.ts](server/routes.ts).

## 4. Auth and sessions

| Portal | Cookie | Signer | Expiry |
|---|---|---|---|
| Student | `sa-user-session` | [lib/student-session-token.ts](lib/student-session-token.ts), read via [lib/student-session.ts](lib/student-session.ts) | midnight IST, plus board academic-year expiry; [lib/session-config.ts](lib/session-config.ts) |
| Teacher | `sa-teacher-session` | [lib/teacher-auth.ts](lib/teacher-auth.ts) HMAC-SHA256 | midnight IST; revocation checked |
| Parent | `sa-parent-session` | [lib/parent-auth.ts](lib/parent-auth.ts) HMAC-SHA256 | midnight IST; revocation checked |
| Admin | `sa-admin-session` | [lib/admin-session-token.ts](lib/admin-session-token.ts), read via [lib/admin-auth.ts](lib/admin-auth.ts) | midnight IST; active admin and revocation checked |
| School | `sa-school-session` | [lib/school-auth.ts](lib/school-auth.ts), Jose HS256/JWT | midnight IST via JWT exp and cookie max-age; revocation checked |

- Middleware/proxy: [middleware.ts](middleware.ts) matcher is `/`, `/subscribe/:path*`, `/schools/:path*`, `/api/schools/:path*`, `/join/:path*`, `/admin/:path*`, `/school/:path*`, `/teacher/:path*`, `/parent/:path*`, `/dashboard/:path*`, `/research/:path*`, `/assignments/:path*`, `/practice/:path*`, `/progress/:path*`, `/profile/:path*`, `/ai-tutor/:path*`, `/change-password/:path*`, `/resources/:path*`, `/library/:path*`, `/chat/:path*`.
- Public paths are listed in middleware; school login/setup are public, while other `/school/*` paths require a cookie. Session revocation is [lib/session-revocation.ts](lib/session-revocation.ts).

## 5. Data

- ID conventions: core `User`, course/assignment/search models use UUID `String`; school, teacher, admin, library, notifications, rollover and AI credit summaries use `BigInt`; practice/test strings use UUID; student preference/badge XP use string child IDs.
- Core: `User` (account/profile/trial/school/section), `Course`, `Enrollment`, `Assignment`, `Submission`.
- Research/practice: `SearchQuery`, `SearchResponse`, `SearchAttachment`, `ConversationHistory`, `GeneratedAssignment`, `PracticeTest`, `PracticeAttempt`.
- Parent/community: `ParentReport`, `ChildSubject`, `ParentSession`, `ParentCommunicationLog`, `Notification`.
- AI/usage: `AiCreditLog`, `AiCreditDailySummary`, `Podcast`, `UserFeatureAccess`.
- School/onboarding: `School`, `SchoolLicence`, `SchoolAdmin`, `SchoolSignup`, `SchoolConsent`, `SchoolLead`, `AcademicYear`, `SchoolGradeSubject`, `SchoolSection`, `SchoolClass`, `SchoolInvite`, `JoinRequest`, `SchoolLinkRequest`, `SchoolRollover`, `SchoolRolloverItem`, `SchoolAuditLog`, `SchoolEmailLog`, `SchoolAdminReset`, `SchoolFlagReview`, `EntitlementOverride`.
- Teacher/classes: `Teacher`, `TeacherClass`, `TeacherClassSubject`, `ClassEnrollment`, `TeacherAssignment`, `TeacherAssignmentSubmission`, `AssignmentReminder`, `ClassInviteToken`, `TeacherQuestionBank`, `TeacherVerificationToken`.
- Library/feedback/gamification: `LibraryItem`, `LibraryConfig`, `Feedback`, `StudentXpLog`, `StudentBadge`, `StudentPreferences`, `StudentSession`.
- Complete model fields and relations are in [prisma/schema.prisma](prisma/schema.prisma).
- Feature tables: auth/profile `User`, `Teacher`, `ParentSession`, `SchoolAdmin`; classes `TeacherClass`, `ClassEnrollment`; assignments `TeacherAssignment*`, `GeneratedAssignment`; practice `PracticeTest`, `PracticeAttempt`; research `SearchQuery`, `SearchResponse`, `ConversationHistory`; gamification `StudentXpLog`, `StudentBadge`, `StudentPreferences`; notifications `Notification`; library `LibraryItem`; feedback `Feedback`; school operations `School*`, `AcademicYear`, `SchoolSection`, `SchoolClass`.
- DB mismatch/watch items: Prisma is source of truth, but runtime/manual SQL creates public-schema tables and backfills missing columns. [prisma/migrations/20261005000100_backfill_missing_runtime_columns/migration.sql](prisma/migrations/20261005000100_backfill_missing_runtime_columns/migration.sql) acknowledges runtime/schema drift and supports legacy `children`, `parents`, `users`, `assignments`, `queries` alongside Prisma names. Gamification docs explicitly note [docs/10_gamification_spec.md](docs/10_gamification_spec.md) can reference a `children` table. `lib/gamification/xp.ts` has a parent-preference fallback, and password migration tooling documents a possible legacy `password`/`passwordHash` mismatch in [scripts/migrate-passwords.ts](scripts/migrate-passwords.ts).

## 6. Conventions

- Root layout contract: [app/layout.tsx](app/layout.tsx) — server component, imports `globals.css` first, retains skip-link and `<main id="main-content">`, uses `StudentSchoolAccess`, `SiteHeader`, `StudentShell`, theme, analytics and toaster.
- Loaders: [components/shared/loaders/FullOverlay.tsx](components/shared/loaders/FullOverlay.tsx), [components/shared/loaders/InlineSpinner.tsx](components/shared/loaders/InlineSpinner.tsx), [components/shared/loaders/SkeletonBlock.tsx](components/shared/loaders/SkeletonBlock.tsx), exports [components/shared/loaders/index.ts](components/shared/loaders/index.ts). No app-wide `loading.tsx` files were found.
- Rate limit: [lib/rate-limit.ts](lib/rate-limit.ts); Redis helper [lib/cache/provider.ts](lib/cache/provider.ts). Keys: `sa:rl:<FEATURE>:child:<id>`, `:ip:<ip>`, `:child-ip:<id>` and public keys such as `sa:rl:SCHOOL_SIGNUP:ip:<ip>`, `...:email:<hash>`, `...:admin:<id>`, `...:account:<hash>`.
- Cache keys: `sa:ai:<hash>`, `sa:sess:student:<id>`, `sa:sess:teacher:<id>`, `sa:sess:school-badge:<id>`, `sa:pod:segments:<id>` in [lib/cache/provider.ts](lib/cache/provider.ts); AI TTL is 24h in [lib/cache/ai-cache.ts](lib/cache/ai-cache.ts).
- AI: Gemini helper/retry contract [lib/ai-with-retry.ts](lib/ai-with-retry.ts), prompt builder [lib/ai-prompt-builder.ts](lib/ai-prompt-builder.ts), credit logging [lib/ai-credit-logger.ts](lib/ai-credit-logger.ts), cache [lib/cache/ai-cache.ts](lib/cache/ai-cache.ts), TTS abstraction [lib/tts-provider.ts](lib/tts-provider.ts), Edge/ElevenLabs/Google implementations [lib/edge-tts.ts](lib/edge-tts.ts), [lib/elevenlabs-tts.ts](lib/elevenlabs-tts.ts), [lib/tts.ts](lib/tts.ts).
- i18n: no i18n framework or locale dictionary setup was found; UI language is fixed to English (`lang="en"` in [app/layout.tsx](app/layout.tsx)).
- Subjects: static board/grade maps [lib/subjects-seed.ts](lib/subjects-seed.ts) and [lib/subjects/config.ts](lib/subjects/config.ts); selector [components/shared/SubjectSelector.tsx](components/shared/SubjectSelector.tsx).
- Shared components: UI primitives [components/ui/](components/ui), shared panels/loaders/theme/footer/notifications/subject [components/shared/](components/shared), teacher/parent/school shells and sidebar components in their portal folders.

## 7. Environments

- Vercel: [vercel.json](vercel.json) enables GitHub integration and two cron routes; no rewrite otherwise. [next.config.mjs](next.config.mjs) rewrites `/api/express/:path*` to `API_URL/api/:path*` when configured.
- DB: Prisma datasource uses `DATABASE_URL` and `DIRECT_URL` in [prisma/schema.prisma](prisma/schema.prisma). Runtime pooler selection in [lib/prisma.ts](lib/prisma.ts) prefers `DATABASE_POOLER_URL`, then `SUPABASE_POOLER_URL`, then `DATABASE_URL`; migrations use `DIRECT_URL`.
- Schemas: code and SQL extensively use `public`; no `veda_prod` schema declaration was found. `veda_prod` is only mentioned as a production-DB guard substring in [scripts/seed-school-demo.ts](scripts/seed-school-demo.ts). Prisma/migrations and [sql/school_batch1.sql](sql/school_batch1.sql) onward target public explicitly.
- Applied/operational split: Prisma migrations under [prisma/migrations/](prisma/migrations), manual batches [sql/school_batch1.sql](sql/school_batch1.sql)–[sql/school_batch6.sql](sql/school_batch6.sql), session reset [sql/session_reset.sql](sql/session_reset.sql), study-library manual SQL [prisma/migrations/20261021_study_library_manual.sql](prisma/migrations/20261021_study_library_manual.sql). Seed scripts: [scripts/seed-super-admin.ts](scripts/seed-super-admin.ts), [scripts/seed-school-demo.ts](scripts/seed-school-demo.ts).
- Env names — local/Vercel/shared: `DATABASE_URL`, `DATABASE_POOLER_URL`, `SUPABASE_POOLER_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `GEMINI_API_KEY`, `ELEVENLABS_API_KEY`, `ELEVENLABS_MODEL_ID`, `ELEVENLABS_HOST_VOICE_ID`, `ELEVENLABS_COHOST_VOICE_ID`, `ELEVENLABS_ANSWER_VOICE_ID`, `TTS_PROVIDER`, `GOOGLE_TTS_CLIENT_EMAIL`, `GOOGLE_TTS_PRIVATE_KEY`, `GOOGLE_TTS_PROJECT_ID`, `RESEND_API_KEY`, `EMAIL_FROM`, `STUDENT_SESSION_SECRET`, `TEACHER_SESSION_SECRET`, `PARENT_SESSION_SECRET`, `SCHOOL_AUTH_SECRET`, `ADMIN_SESSION_SECRET`, `NEXTAUTH_SECRET`, `CRON_SECRET`, `API_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_GAMIFICATION_ENABLED`, `VERCEL_URL`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `MOBILE_ENCRYPTION_KEY`, `SALES_NOTIFY_EMAIL`, `SUPER_ADMIN_NAME`, `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD`, `PORT`, `NODE_ENV`.
- Test-only env names: `TEST_BASE_URL`, `TEST_STUDENT_EMAIL`, `TEST_STUDENT_PASSWORD`, `TEST_PARENT_EMAIL`, `TEST_PARENT_PASSWORD`, `TEST_TEACHER_EMAIL`, `TEST_TEACHER_PASSWORD`, `TEST_ADMIN_EMAIL`, `TEST_ADMIN_PASSWORD`, `SCHOOL_E2E_*`, `SCHOOL_BATCH2_E2E`, `SCHOOL_BATCH3_E2E`, `SCHOOL_BATCH4_RATE_LIMIT_E2E`, `SCHOOL_BATCH5_E2E`, `SESSION_L1_TTL_MS`, `CI`.
- Connection strings and private values are masked: no URLs, passwords, tokens or keys are stored in this map.

## 8. Tests

- Playwright config: [playwright.config.ts](playwright.config.ts), Chromium, base URL `TEST_BASE_URL` or `http://localhost:3000`, local webServer `npm run dev:web`, screenshots/video/trace on failure.
- Unit-ish/e2e specs: [tests/entitlement.spec.ts](tests/entitlement.spec.ts), [tests/school-auth.spec.ts](tests/school-auth.spec.ts), [tests/school-batch2.spec.ts](tests/school-batch2.spec.ts) through batch6, [tests/session-revocation.spec.ts](tests/session-revocation.spec.ts), [tests/student-session.spec.ts](tests/student-session.spec.ts), [tests/e2e/auth.spec.ts](tests/e2e/auth.spec.ts), [tests/e2e/student-flows.spec.ts](tests/e2e/student-flows.spec.ts).
- Run: `npm test`, `npm run test:headed`, `npm run test:debug`, `npm run test:report`, `npm run test:auth`, `npm run test:student` ([package.json](package.json)).

## 9. Git

- Branch: `develop`
- Last 20 subjects:
  1. `a9bbd0d All batches of School onboarding implemented`
  2. `f8d1ef3 Batch 3,4,5 implementation for School Onboarding`
  3. `9740ac9 Fixed Express issue, upgraded TTS library`
  4. `4b942d2 Express API Issue fix 2`
  5. `9bf85fb Empty Commit`
  6. `d9a69e1 Vercel.jspn contents fixed`
  7. `17142cf Express URL issue and Batch 1 &2 for School Onboarding`
  8. `f7e9a40 Implemented Study Library Building`
  9. `9d44918 Feedback page Implementation and Project Docs update`
  10. `52091fd Implemented homepage, fixed login and DB issues`
  11. `9e0e1c0 Password field issue, AI Tutor page issues fixed`
  12. `42a62c3 IGCSE addition, Parent registration issue fixes`
  13. `c655842 Resolved QA bugs, enhanced Assignment/Practice History pages, enhanced Query prompts`
  14. `59561fd Parent portal, DB issues fixed`
  15. `bfecf2c Subject labels fixed, Teach Edit profile Fixed`
  16. `cc74c74 Edit profile page lock, Gemini Upgrade`
  17. `4ee6300 Implemented Profile Edit for Student and Teacher, fixed login issues, resolved Password encryption`
  18. `004d383 Upstash cache implementation, AI Tutor Page implementation`
  19. `9ef9f3b Additional subjects added and subjects selection moved to a dropdown`
  20. `6ea6d62 Added Gamification and Production SignUp issue resolved`

## 10. Known issues and TODOs

- PDF/DOCX assignment downloads are placeholders/TODO in [components/assignments/AssignmentToolbar.tsx](components/assignments/AssignmentToolbar.tsx).
- Parent assignment report page uses placeholder statistics and TODO API fetch in [app/parent/reports/assignments/page.tsx](app/parent/reports/assignments/page.tsx).
- Admin settings [app/admin/settings/page.tsx](app/admin/settings/page.tsx) is UI-only: save/security/API controls do not have wired persistence.
- Teacher dashboard recent activity is explicitly placeholder in [app/teacher/dashboard/page.tsx](app/teacher/dashboard/page.tsx).
- Login illustration is placeholder in [app/login/page.tsx](app/login/page.tsx); chart/activity/admin dashboards contain placeholder surfaces noted in source.
- [DECISION_LOG.md](DECISION_LOG.md) records historically unresolved debt: plain-text student passwords, missing Express JWT verification, Prisma connectivity, missing LLM rate limiting, placeholder assignment-history/parent reports, and pagination gaps. Validate current code before relying on historical status.
- [lib/prisma.ts](lib/prisma.ts) contains a hard-coded fallback pooler connection string. It is a secret-bearing credential and should be rotated/removed; use environment variables only.
- Public env example [`.env.example`](.env.example) and local example [`.env.local.example`](.env.local.example) contain example/previous credential-looking values; rotate exposed credentials and keep real secrets untracked.
- README notes feedback uploads currently use `public/uploads/feedback` and production should use durable object storage ([README.md](README.md)).
- Express auth is weaker: [server/routes.ts](server/routes.ts) includes user/password signin and the route comments/decision log warn that Express endpoints lack JWT verification; it is separate from Next cookie auth.
- `getPrismaDatabaseUrl` automatically forces connection pool parameters in [lib/prisma.ts](lib/prisma.ts); runtime and migration URL conventions must stay aligned via `DATABASE_POOLER_URL`/`SUPABASE_POOLER_URL` and `DIRECT_URL`.
