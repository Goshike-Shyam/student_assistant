-- Account-wide session revocation support.
-- Apply to public; do not use prisma db push.

ALTER TABLE public."User"
  ADD COLUMN IF NOT EXISTS sessions_valid_after TIMESTAMPTZ NULL;
ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS sessions_valid_after TIMESTAMPTZ NULL;
ALTER TABLE public.admins
  ADD COLUMN IF NOT EXISTS sessions_valid_after TIMESTAMPTZ NULL;
ALTER TABLE public.school_admins
  ADD COLUMN IF NOT EXISTS sessions_valid_after TIMESTAMPTZ NULL;

SELECT table_name || '.sessions_valid_after' AS verified_object
FROM information_schema.columns
WHERE table_schema = 'public'
  AND column_name = 'sessions_valid_after'
  AND table_name IN ('User', 'teachers', 'admins', 'school_admins')
ORDER BY table_name;
