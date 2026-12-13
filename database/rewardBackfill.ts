// The existing unique (user_id, source_key) index also protects concurrent imports.
// Generate event IDs only for missing rewards, never for the entire session history.
export const backfillRewardSql = `
  WITH events(source_key, amount, reason, created_at) AS (
    SELECT 'session:' || id, 10, 'Completed focus session', coalesce(nullif(end_time, ''), start_time)
    FROM local_sessions
    WHERE user_id = $owner AND status = 'completed' AND session_type != 'break'
      AND duration_seconds >= $minimum
    UNION ALL
    SELECT 'task:' || id, 5, 'Completed task: ' || title, completed_at
    FROM local_study_tasks WHERE user_id = $owner AND completed_at IS NOT NULL
    UNION ALL
    SELECT 'daily_goal:' || stat_date, 20, 'Met daily focus goal (' || stat_date || ')',
      coalesce(nullif(created_at, ''), stat_date || 'T23:59:00.000Z')
    FROM local_daily_stats WHERE user_id = $owner AND goal_achieved = 1
    UNION ALL
    SELECT 'detox:' || id, 25, 'Completed digital detox', coalesce(nullif(ended_at, ''), started_at)
    FROM local_detox_sessions WHERE user_id = $owner AND completed = 1
  )
  INSERT OR IGNORE INTO local_xp_events (id, user_id, source_key, amount, reason, created_at)
  SELECT lower(hex(randomblob(16))), $owner, source_key, amount, reason, created_at
  FROM events WHERE NOT EXISTS (
    SELECT 1 FROM local_xp_events WHERE user_id = $owner AND source_key = events.source_key
  )`;
