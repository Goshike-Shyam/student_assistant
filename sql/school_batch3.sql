-- School Batch 3 join settings and pending teacher-request uniqueness.
-- Apply to public; no Prisma db push is required.

ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS open_student_join BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS open_teacher_join BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS uq_join_requests_pending
  ON public.join_requests (school_id, teacher_id)
  WHERE status = 'PENDING';

SELECT expected.object_name,
       CASE
         WHEN expected.object_type = 'column' THEN
           EXISTS (
             SELECT 1
             FROM information_schema.columns c
             WHERE c.table_schema = 'public'
               AND c.table_name = expected.table_name
               AND c.column_name = expected.column_name
           )
         ELSE
           EXISTS (
             SELECT 1
             FROM pg_indexes i
             WHERE i.schemaname = 'public'
               AND i.indexname = expected.object_name
           )
       END AS is_present
FROM (VALUES
  ('column', 'schools.open_student_join', 'schools', 'open_student_join'),
  ('column', 'schools.open_teacher_join', 'schools', 'open_teacher_join'),
  ('index', 'uq_join_requests_pending', NULL, NULL)
) AS expected(object_type, object_name, table_name, column_name);
