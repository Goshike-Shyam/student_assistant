-- School Batch 2 structure and onboarding tables.
-- Apply to public; no Prisma db push is required.

ALTER TYPE public."CurriculumType" ADD VALUE IF NOT EXISTS 'COMMON_CORE';
ALTER TYPE public."CurriculumType" ADD VALUE IF NOT EXISTS 'OTHER';

CREATE TABLE IF NOT EXISTS public.academic_years (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  label VARCHAR(20) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_academic_years_school_label UNIQUE (school_id, label)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_academic_years_active_school
  ON public.academic_years (school_id) WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_academic_years_school_id ON public.academic_years (school_id);

CREATE TABLE IF NOT EXISTS public.school_grade_subjects (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  grade VARCHAR(10) NOT NULL,
  board VARCHAR(30) NOT NULL,
  subject_id VARCHAR(60) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_school_grade_subject UNIQUE (school_id, grade, board, subject_id)
);
CREATE INDEX IF NOT EXISTS idx_school_grade_subjects_school_id
  ON public.school_grade_subjects (school_id);

CREATE TABLE IF NOT EXISTS public.school_sections (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_year_id BIGINT NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
  grade VARCHAR(10) NOT NULL,
  label VARCHAR(10) NOT NULL,
  board VARCHAR(30) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_school_section_year_grade_label UNIQUE (academic_year_id, grade, label)
);
CREATE INDEX IF NOT EXISTS idx_school_sections_school_id ON public.school_sections (school_id);

CREATE TABLE IF NOT EXISTS public.school_classes (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  section_id BIGINT NOT NULL REFERENCES public.school_sections(id) ON DELETE CASCADE,
  subject_id VARCHAR(60) NOT NULL,
  teacher_id BIGINT NULL REFERENCES public.teachers(id) ON DELETE SET NULL,
  teacher_class_id BIGINT NULL REFERENCES public.teacher_classes(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_school_class_section_subject UNIQUE (section_id, subject_id)
);
CREATE INDEX IF NOT EXISTS idx_school_classes_school_id ON public.school_classes (school_id);
CREATE INDEX IF NOT EXISTS idx_school_classes_teacher_id ON public.school_classes (teacher_id);

CREATE TABLE IF NOT EXISTS public.school_invites (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  role VARCHAR(10) NOT NULL CHECK (role IN ('TEACHER', 'STUDENT')),
  token_hash VARCHAR(64) NOT NULL UNIQUE,
  label VARCHAR(100) NOT NULL,
  section_id BIGINT NULL REFERENCES public.school_sections(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  max_uses INT NULL,
  use_count INT NOT NULL DEFAULT 0,
  revoked_at TIMESTAMPTZ NULL,
  created_by BIGINT NOT NULL REFERENCES public.school_admins(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_school_invites_school_id ON public.school_invites (school_id);

CREATE TABLE IF NOT EXISTS public.join_requests (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  teacher_id BIGINT NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  status VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  decided_by BIGINT NULL,
  decided_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_join_requests_school_id ON public.join_requests (school_id);

ALTER TABLE public."User"
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_user_section_id ON public."User" (section_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'fk_user_school_section'
      AND conrelid = 'public."User"'::regclass
  ) THEN
    ALTER TABLE public."User"
      ADD CONSTRAINT fk_user_school_section
      FOREIGN KEY (section_id) REFERENCES public.school_sections(id) ON DELETE SET NULL;
  END IF;
END
$$;

SELECT table_name AS verified_object
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN (
    'academic_years',
    'school_grade_subjects',
    'school_sections',
    'school_classes',
    'school_invites',
    'join_requests'
  )
UNION ALL
SELECT '"User".must_change_password'
WHERE EXISTS (
  SELECT 1
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'User'
    AND column_name = 'must_change_password'
)
ORDER BY verified_object;
