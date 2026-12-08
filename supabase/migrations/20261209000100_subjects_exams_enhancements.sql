BEGIN;

-- Subjects enhancements: description, archive status, archived_at
ALTER TABLE public.subjects
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_subjects_user_archived
  ON public.subjects (user_id, is_archived, created_at);

-- Examinations enhancements: start/end time, reminder timestamp, preparation start date
ALTER TABLE public.exams
  ADD COLUMN IF NOT EXISTS start_time TEXT,
  ADD COLUMN IF NOT EXISTS end_time TEXT,
  ADD COLUMN IF NOT EXISTS reminder_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS prep_start_date DATE;

COMMIT;
