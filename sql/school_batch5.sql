ALTER TABLE public."User"
  ADD COLUMN IF NOT EXISTS school_joined_at TIMESTAMPTZ NULL;

UPDATE public."User"
SET school_joined_at = "createdAt"
WHERE school_id IS NOT NULL
  AND school_joined_at IS NULL;

CREATE TABLE IF NOT EXISTS public.school_flag_reviews (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  query_id TEXT NOT NULL,
  status VARCHAR(10) DEFAULT 'REVIEWED',
  note VARCHAR(300),
  reviewed_by BIGINT,
  reviewed_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (school_id, query_id)
);

CREATE INDEX IF NOT EXISTS idx_rpt_searchquery_student_created_at
  ON public."SearchQuery" ("studentId", "createdAt");
CREATE INDEX IF NOT EXISTS idx_rpt_practice_attempts_child_created_at
  ON public.practice_attempts (child_id, created_at);
CREATE INDEX IF NOT EXISTS idx_rpt_generated_assignment_child_created_at
  ON public."GeneratedAssignment" ("childId", "createdAt");
CREATE INDEX IF NOT EXISTS idx_rpt_submissions_child
  ON public.teacher_assignment_submissions (child_id);
CREATE INDEX IF NOT EXISTS idx_rpt_submissions_assignment
  ON public.teacher_assignment_submissions (teacher_assignment_id);
CREATE INDEX IF NOT EXISTS idx_rpt_student_sessions_child_started_at
  ON public.student_sessions (child_id, started_at);
CREATE INDEX IF NOT EXISTS idx_rpt_teacher_assignments_class_created_at
  ON public.teacher_assignments (class_id, created_at);

SELECT 'User.school_joined_at' AS item,
       EXISTS (
         SELECT 1
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'User'
           AND column_name = 'school_joined_at'
       ) AS exists
UNION ALL
SELECT 'school_flag_reviews',
       to_regclass('public.school_flag_reviews') IS NOT NULL
UNION ALL
SELECT indexname,
       TRUE
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname LIKE 'idx_rpt_%'
ORDER BY item;
