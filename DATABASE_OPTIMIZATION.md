# 7ask — Database Optimization Report

**Updated:** 2026-12-13

## Verified Implementation Areas

- SQLite uses an account-scoped transaction mutex and account-scoped caching for personal domain data.
- SQLite initialization enables WAL mode on native platforms and defines indexes for sessions, habits, completions, XP, tasks, cards, exams, notes, goals and local reminders.
- Messaging uses the `get_inbox_summaries` RPC and local inbox/message cache to avoid per-conversation API waterfalls.
- Focus World uses the `get_world_activity` aggregate RPC and avoids per-room presence fan-out in the discovery UI.
- Postgres migrations include messaging and social indexes where available in `supabase/migrations/20261213000500_messaging_social_upgrade.sql`.

## Not Verified

- Live `pg_stat_statements`, `EXPLAIN` and `EXPLAIN ANALYZE` require authorized database access.
- Migration deployment and RLS behavior for the latest messaging/social schema require two authorized accounts.
- Supabase Realtime publication behavior and live RLS require remote deployment.
- No database CPU, I/O, lock or connection saturation measurements are fabricated.

## Safe Optimization Policy

- Index changes must be justified by live query plans and write-amplification cost.
- RLS policies remain enabled; query-side filters complement, but do not replace, authorization.
- Prefer cursor pagination and narrow RPC projections over full-table reads.
- Add maintained aggregates or distributed caching only after measured aggregate cost becomes a bottleneck.
- Partition tables only after sustained measured hot-table pressure and staging validation.
