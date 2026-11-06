DO $$
DECLARE
  missing_tables TEXT[];
BEGIN
  SELECT array_agg(required.table_name)
  INTO missing_tables
  FROM (VALUES
    ('profiles'),
    ('subjects'),
    ('focus_sessions'),
    ('study_goals'),
    ('achievements'),
    ('user_achievements'),
    ('daily_statistics'),
    ('user_preferences')
  ) AS required(table_name)
  WHERE pg_catalog.to_regclass('public.' || required.table_name) IS NULL;

  IF missing_tables IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot reload PostgREST schema; missing public tables: %', missing_tables;
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
