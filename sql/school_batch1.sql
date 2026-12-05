CREATE TABLE IF NOT EXISTS public.schools (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  school_code VARCHAR(12) UNIQUE NOT NULL,
  boards TEXT NOT NULL DEFAULT '',
  city VARCHAR(100),
  status VARCHAR(12) NOT NULL DEFAULT 'TRIAL'
    CHECK (status IN ('TRIAL', 'ACTIVE', 'EXPIRED', 'SUSPENDED')),
  logo_url VARCHAR(500),
  created_via VARCHAR(10) NOT NULL DEFAULT 'SALES'
    CHECK (created_via IN ('SALES', 'SELF')),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.school_licences (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT UNIQUE NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  plan VARCHAR(10) NOT NULL CHECK (plan IN ('TRIAL', 'LICENCE')),
  max_students INT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  trial_ends_at TIMESTAMPTZ,
  invoice_ref VARCHAR(100),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.school_admins (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255),
  invite_token_hash VARCHAR(64) UNIQUE,
  invite_expires_at TIMESTAMPTZ,
  password_set_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.entitlement_overrides (
  id BIGSERIAL PRIMARY KEY,
  user_type VARCHAR(10) NOT NULL CHECK (user_type IN ('student', 'teacher', 'parent')),
  user_id VARCHAR(40) NOT NULL,
  mode VARCHAR(5) NOT NULL CHECK (mode IN ('ALLOW', 'DENY')),
  reason VARCHAR(300) NOT NULL,
  expires_at TIMESTAMPTZ,
  set_by VARCHAR(60),
  created_at TIMESTAMPTZ DEFAULT now(),
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.school_audit_log (
  id BIGSERIAL PRIMARY KEY,
  actor_type VARCHAR(15) NOT NULL CHECK (actor_type IN ('PLATFORM_ADMIN', 'SCHOOL_ADMIN', 'SYSTEM')),
  actor_id VARCHAR(40),
  action VARCHAR(60) NOT NULL,
  school_id BIGINT REFERENCES public.schools(id) ON DELETE SET NULL,
  target VARCHAR(100),
  meta JSONB,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public."User"
  ADD COLUMN IF NOT EXISTS school_id BIGINT,
  ADD COLUMN IF NOT EXISTS admission_no VARCHAR(40),
  ADD COLUMN IF NOT EXISTS section_id BIGINT;

ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS school_id BIGINT,
  ADD COLUMN IF NOT EXISTS school_status VARCHAR(10);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'user_school_id_fkey'
      AND conrelid = 'public."User"'::regclass
  ) THEN
    ALTER TABLE public."User" ADD CONSTRAINT user_school_id_fkey
      FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'teachers_school_id_fkey'
      AND conrelid = 'public.teachers'::regclass
  ) THEN
    ALTER TABLE public.teachers ADD CONSTRAINT teachers_school_id_fkey
      FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE SET NULL;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_user_school_id ON public."User"(school_id);
CREATE INDEX IF NOT EXISTS idx_teachers_school_id ON public.teachers(school_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_school_admission
  ON public."User"(school_id, admission_no)
  WHERE school_id IS NOT NULL AND admission_no IS NOT NULL;

SELECT expected.object_name,
       CASE
         WHEN expected.object_type = 'table' THEN
           EXISTS (
             SELECT 1 FROM information_schema.tables t
             WHERE t.table_schema = 'public' AND t.table_name = expected.object_name
           )
         ELSE
           EXISTS (
             SELECT 1 FROM information_schema.columns c
             WHERE c.table_schema = 'public'
               AND c.table_name = expected.table_name
               AND c.column_name = expected.column_name
           )
       END AS exists
FROM (VALUES
  ('table', 'schools', NULL, NULL),
  ('table', 'school_licences', NULL, NULL),
  ('table', 'school_admins', NULL, NULL),
  ('table', 'entitlement_overrides', NULL, NULL),
  ('table', 'school_audit_log', NULL, NULL),
  ('column', '"User".school_id', 'User', 'school_id'),
  ('column', '"User".admission_no', 'User', 'admission_no'),
  ('column', '"User".section_id', 'User', 'section_id'),
  ('column', 'teachers.school_id', 'teachers', 'school_id'),
  ('column', 'teachers.school_status', 'teachers', 'school_status')
) AS expected(object_type, object_name, table_name, column_name);
