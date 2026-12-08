BEGIN;
ALTER TABLE public.flashcards
  ADD COLUMN IF NOT EXISTS repetitions integer CHECK (repetitions >= 0),
  ADD COLUMN IF NOT EXISTS ease_factor double precision CHECK (ease_factor >= 1.3);
ALTER TABLE public.flashcards DROP CONSTRAINT IF EXISTS flashcards_interval_days_check;
ALTER TABLE public.flashcards ADD CONSTRAINT flashcards_interval_days_check CHECK (interval_days BETWEEN 1 AND 36500);
COMMIT;
