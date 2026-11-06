BEGIN;

INSERT INTO public.achievements (id, title, description, icon, threshold, achievement_type)
VALUES
  ('first_session', 'First Step', 'Complete your first focus session', '🌱', 1, 'sessions'),
  ('sessions_10', 'Getting Started', 'Complete 10 focus sessions', '🎯', 10, 'sessions'),
  ('sessions_50', 'Focused Mind', 'Complete 50 focus sessions', '🧠', 50, 'sessions'),
  ('sessions_100', 'Century Focus', 'Complete 100 focus sessions', '💯', 100, 'sessions'),
  ('hours_5', '5 Hours Deep', 'Accumulate 5 hours of focus time', '⏰', 5, 'hours'),
  ('hours_10', 'Dedicated Learner', 'Accumulate 10 hours of focus time', '📚', 10, 'hours'),
  ('hours_50', 'Scholar', 'Accumulate 50 hours of focus time', '🎓', 50, 'hours'),
  ('hours_100', 'Master', 'Accumulate 100 hours of focus time', '🏆', 100, 'hours'),
  ('streak_7', 'Week Warrior', 'Maintain a 7-day study streak', '🔥', 7, 'streak'),
  ('streak_30', 'Monthly Champion', 'Maintain a 30-day study streak', '⚡', 30, 'streak'),
  ('streak_100', 'Unstoppable', 'Maintain a 100-day study streak', '🌟', 100, 'streak'),
  ('days_7', 'Weekly Habit', 'Study on 7 different days', '📅', 7, 'days'),
  ('days_30', 'Monthly Regular', 'Study on 30 different days', '📆', 30, 'days')
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  threshold = EXCLUDED.threshold,
  achievement_type = EXCLUDED.achievement_type;

COMMIT;
