BEGIN;

ALTER TABLE public.study_goals
  DROP CONSTRAINT IF EXISTS study_goals_subject_id_fkey;
ALTER TABLE public.study_goals
  DROP CONSTRAINT IF EXISTS study_goals_user_subject_owner_fkey;
ALTER TABLE public.study_goals
  ADD CONSTRAINT study_goals_user_subject_owner_fkey
  FOREIGN KEY (user_id, subject_id)
  REFERENCES public.subjects (user_id, id)
  ON DELETE CASCADE
  NOT VALID;

CREATE INDEX IF NOT EXISTS idx_study_goals_user_subject
  ON public.study_goals (user_id, subject_id);

COMMIT;
