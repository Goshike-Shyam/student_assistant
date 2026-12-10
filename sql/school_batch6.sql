-- School Batch 6 rollover, linking, mail, reset, and branding support.
-- Apply to public; do not use prisma db push.

ALTER TABLE public.academic_years
  DROP CONSTRAINT IF EXISTS academic_years_status_check;
ALTER TABLE public.academic_years
  ADD CONSTRAINT academic_years_status_check
  CHECK (status IN ('PLANNED', 'ACTIVE', 'ARCHIVED'));
CREATE UNIQUE INDEX IF NOT EXISTS uq_academic_years_planned_school
  ON public.academic_years (school_id) WHERE status = 'PLANNED';

ALTER TABLE public.teacher_classes
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ NULL;
CREATE INDEX IF NOT EXISTS idx_teacher_classes_teacher_archived
  ON public.teacher_classes (teacher_id, archived_at);

ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS login_branding_enabled BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.school_rollovers (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  from_year_id BIGINT NOT NULL REFERENCES public.academic_years(id),
  to_year_id BIGINT NOT NULL REFERENCES public.academic_years(id),
  status VARCHAR(10) NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'RUNNING', 'DONE', 'PARTIAL', 'FAILED', 'CANCELLED')),
  options JSONB NOT NULL DEFAULT '{}'::jsonb,
  plan_hash VARCHAR(64) NOT NULL,
  counts JSONB,
  actor_type VARCHAR(15) NOT NULL,
  actor_id VARCHAR(40) NOT NULL,
  started_at TIMESTAMPTZ NULL,
  finished_at TIMESTAMPTZ NULL,
  error VARCHAR(300) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_school_rollovers_in_progress
  ON public.school_rollovers (school_id) WHERE status IN ('DRAFT', 'RUNNING');

CREATE TABLE IF NOT EXISTS public.school_rollover_items (
  id BIGSERIAL PRIMARY KEY,
  rollover_id BIGINT NOT NULL REFERENCES public.school_rollovers(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  from_section_id BIGINT NOT NULL REFERENCES public.school_sections(id),
  to_section_id BIGINT NULL REFERENCES public.school_sections(id),
  action VARCHAR(8) NOT NULL CHECK (action IN ('PROMOTE', 'REPEAT', 'LEAVE')),
  status VARCHAR(8) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'DONE', 'FAILED')),
  error VARCHAR(300) NULL,
  CONSTRAINT uq_school_rollover_item_user UNIQUE (rollover_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_school_rollover_items_rollover_status
  ON public.school_rollover_items (rollover_id, status);

CREATE TABLE IF NOT EXISTS public.school_link_requests (
  id BIGSERIAL PRIMARY KEY,
  user_type VARCHAR(8) NOT NULL CHECK (user_type IN ('student', 'teacher')),
  user_id VARCHAR(40) NOT NULL,
  school_id BIGINT NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  admission_no VARCHAR(40) NULL,
  section_id BIGINT NULL REFERENCES public.school_sections(id) ON DELETE SET NULL,
  status VARCHAR(16) NOT NULL
    CHECK (status IN ('PENDING_SCHOOL', 'PENDING_PLATFORM', 'APPROVED', 'REJECTED', 'CANCELLED', 'FAILED')),
  has_paid_plan BOOLEAN NOT NULL DEFAULT false,
  plan_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  initiated_by VARCHAR(12) NOT NULL CHECK (initiated_by IN ('USER', 'SCHOOL_ADMIN')),
  school_decided_by BIGINT NULL,
  school_decided_at TIMESTAMPTZ NULL,
  school_note VARCHAR(300) NULL,
  platform_decided_by BIGINT NULL,
  platform_decided_at TIMESTAMPTZ NULL,
  decision_mode VARCHAR(16) NULL CHECK (decision_mode IS NULL OR decision_mode IN ('KEEP_BOTH', 'SCHOOL_REPLACES', 'REJECT')),
  platform_note VARCHAR(300) NULL,
  error VARCHAR(300) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_school_link_requests_pending_user
  ON public.school_link_requests (user_type, user_id)
  WHERE status IN ('PENDING_SCHOOL', 'PENDING_PLATFORM');
CREATE INDEX IF NOT EXISTS idx_school_link_requests_school_status
  ON public.school_link_requests (school_id, status);

CREATE TABLE IF NOT EXISTS public.school_email_log (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NULL REFERENCES public.schools(id) ON DELETE SET NULL,
  type VARCHAR(30) NOT NULL,
  to_email VARCHAR(255) NOT NULL,
  dedupe_key VARCHAR(120) NOT NULL UNIQUE,
  status VARCHAR(8) NOT NULL CHECK (status IN ('SENT', 'FAILED', 'SKIPPED')),
  error VARCHAR(300) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.school_admin_resets (
  id BIGSERIAL PRIMARY KEY,
  admin_id BIGINT NOT NULL REFERENCES public.school_admins(id) ON DELETE CASCADE,
  token_hash VARCHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_school_admin_resets_admin_created
  ON public.school_admin_resets (admin_id, created_at);

SELECT verified_object
FROM (
  SELECT table_name AS verified_object
  FROM information_schema.tables
  WHERE table_schema = 'public'
    AND table_name IN (
      'school_rollovers',
      'school_rollover_items',
      'school_link_requests',
      'school_email_log',
      'school_admin_resets'
    )
  UNION ALL
  SELECT 'teacher_classes.archived_at'
  WHERE EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'teacher_classes' AND column_name = 'archived_at'
  )
  UNION ALL
  SELECT 'schools.login_branding_enabled'
  WHERE EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'schools' AND column_name = 'login_branding_enabled'
  )
  UNION ALL
  SELECT 'academic_years.status: PLANNED'
  WHERE EXISTS (
    SELECT 1 FROM information_schema.check_constraints
    WHERE constraint_schema = 'public' AND constraint_name = 'academic_years_status_check'
      AND check_clause LIKE '%PLANNED%'
  )
  UNION ALL
  SELECT indexname
  FROM pg_indexes
  WHERE schemaname = 'public'
    AND indexname IN (
      'uq_academic_years_active_school',
      'uq_academic_years_planned_school',
      'uq_school_rollovers_in_progress',
      'uq_school_link_requests_pending_user'
    )
) AS verification
ORDER BY verified_object;
