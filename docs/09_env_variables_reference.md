# Environment Variables Reference

Source: codebase `process.env.*`, Prisma `env("...")`, and `.env.example`.

| Variable Name | Type / Format | Environment (Local / Vercel) | Description | Secret |
|---|---|---|---|---|
| `DATABASE_URL` | PostgreSQL URL | Local + Vercel | Primary Prisma datasource URL fallback | Yes |
| `DATABASE_POOLER_URL` | PostgreSQL URL (pooler) | Vercel (preferred), Local optional | Runtime DB URL for serverless pooling | Yes |
| `SUPABASE_POOLER_URL` | PostgreSQL URL (pooler) | Vercel (preferred), Local optional | Alternate pooled runtime DB URL | Yes |
| `DIRECT_URL` | PostgreSQL URL (direct) | Local + CI/CD | Migration/direct connection URL (ops convention) | Yes |
| `NEXT_PUBLIC_SUPABASE_URL` | URL | Local + Vercel | Supabase project URL used by browser client | No |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Token string | Local + Vercel | Public Supabase anon key for browser auth calls | No |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Token string | Local + Vercel | Alternate publishable key variant in `.env.example` | No |
| `SUPABASE_URL` | URL | Local + Vercel | Server-side Supabase endpoint alias in `.env.example` | No |
| `SUPABASE_SERVICE_ROLE_KEY` | Token string | Local + Vercel | Privileged Supabase key for server-side storage/API operations | Yes |
| `GEMINI_API_KEY` | API key | Local + Vercel | Google GenAI key for Gemini content generation | Yes |
| `TTS_PROVIDER` | Enum (`edge` / `elevenlabs`) | Local + Vercel | Provider switch contract for TTS abstraction | No |
| `ELEVENLABS_API_KEY` | API key | Local + Vercel | ElevenLabs API authentication | Yes |
| `ELEVENLABS_MODEL_ID` | Model ID string | Local + Vercel | Default ElevenLabs voice model id | No |
| `ELEVENLABS_HOST_VOICE_ID` | Voice ID string | Local + Vercel | Host voice configuration | No |
| `ELEVENLABS_COHOST_VOICE_ID` | Voice ID string | Local + Vercel | Co-host voice configuration | No |
| `ELEVENLABS_ANSWER_VOICE_ID` | Voice ID string | Local + Vercel | Q&A answer voice configuration | No |
| `GOOGLE_TTS_CLIENT_EMAIL` | Service account email | Local + Vercel | Google TTS service account identity | Yes |
| `GOOGLE_TTS_PRIVATE_KEY` | PEM private key text | Local + Vercel | Google TTS signing/private key material | Yes |
| `GOOGLE_TTS_PROJECT_ID` | GCP project id | Local + Vercel | Google TTS project context | No |
| `RESEND_API_KEY` | API key | Local + Vercel | Email delivery provider key | Yes |
| `EMAIL_FROM` | Email address | Local + Vercel | Sender identity for transactional emails | No |
| `TEACHER_SESSION_SECRET` | Long random string | Local + Vercel | HMAC secret for `sa-teacher-session` token signing | Yes |
| `PARENT_SESSION_SECRET` | Long random string | Local + Vercel | HMAC secret for `sa-parent-session` token signing | Yes |
| `STUDENT_SESSION_SECRET` | Long random string (minimum 32 characters) | Local + Vercel | HMAC secret for signed `sa-user-session` tokens | Yes |
| `SCHOOL_AUTH_SECRET` | Random string, minimum 32 characters | Local + Vercel | HS256 signing secret for `sa-school-session` | Yes |
| `CRON_SECRET` | Token string | Vercel + caller | Bearer secret for scheduled reminder endpoint | Yes |
| `SUPER_ADMIN_NAME` | String | Local bootstrap + secure env | Seed script/admin bootstrap display name | No |
| `SUPER_ADMIN_EMAIL` | Email | Local bootstrap + secure env | Seed script/admin bootstrap account email | No |
| `SUPER_ADMIN_PASSWORD` | Password string | Local bootstrap + secure env | Seed script/admin bootstrap password | Yes |
| `API_URL` | URL origin | Local `.env.local` + Vercel | Optional server-only Express origin for `/api/express/*` rewrites | No |
| `NEXT_PUBLIC_APP_URL` | URL | Local `.env.local` + Vercel | Base URL used for generated links; falls back to `VERCEL_URL` | Required when `VERCEL_URL` is unavailable |
| `NEXT_PUBLIC_GAMIFICATION_ENABLED` | Boolean-like string (`false` disables) | Local + Vercel | Global gamification feature flag | No |
| `NODE_ENV` | Enum (`development`, `production`, `test`) | Local + Vercel | Runtime mode; affects secure cookie behavior | No |
| `PORT` | Integer | Local (Express) | Express supplemental server port | No |

## Notes
- Excluded noise sources: dependency/build outputs and tool internals (for example `.next`, `node_modules`, transpiled artifacts, and framework/runtime-injected env keys such as many `__NEXT_*` entries) were intentionally excluded from the env inventory.
- Public variables (`NEXT_PUBLIC_*`) are exposed to browser code and must never contain secrets.
- Browser API requests use same-origin `/api/*`; `API_URL` is server-only and must not use a `NEXT_PUBLIC_` prefix.
- Keep local-only origins such as localhost in the ignored `.env.local`, never in committed env examples.
- Configure `STUDENT_SESSION_SECRET` as a unique random value of at least 32 characters in production.
- Configure `SCHOOL_AUTH_SECRET` as a unique random value of at least 32 characters in production.
- Service account keys and API keys must be rotated if exposure is suspected.
- Pooler URLs should include `pgbouncer=true`, `connection_limit=1`, and `sslmode=require` for serverless runtime stability.
- Feedback attachments currently use local filesystem pathing in dev (`public/uploads/feedback`); production rollout should prefer Supabase Storage credentials already covered by `SUPABASE_SERVICE_ROLE_KEY`.
