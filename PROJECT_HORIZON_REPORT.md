# Project Horizon 1.0 · Integration assessment, 21 December 2026

**Release decision — hold.** The local calendar and Android JavaScript export pass their checks. Cross-device synchronization and native execution still need work. No production changes were applied.

## What changed

The original editors exposed one due date. The task queue treated that timestamp as the unit of work, while the existing hierarchy stopped at weeks. Creating a separate row per scheduled day would duplicate completion and time totals.

| Phase | Implementation and evidence |
|---|---|
| 1 · Audit | Traced the study task repository, Adaptive workspace, session ledger, planner hierarchy and cloud queue. |
| 2 · Storage | Three SQLite indexes support period, parent and task links. The study task stores a versioned hz1 rule in recurrence_rule. A professional task carries its schedule in the existing Adaptive workspace. The schedule retains full effort even where legacy estimates are capped. |
| 3 · Task editors | Both editors accept single days, ranges including multi-year work, selected dates, repeats and flexible deadlines. Long-term work uses a range. The calendar passes the selected day into creation. |
| 4 · Plans | Year, quarter, month, ISO week and day views share one calendar. A plan may stand alone or link to a higher level. Daily goals use a weekly cloud row with an exact date key for compatibility. |
| 5 · Distribution | Manual placement or a preview of even, early, deadline-weighted or lowest-load-first placement. Existing blocks and timed exams reserve intervals. Automatic proposals use a five-minute gap, per-day target, session limits and a maximum 366-day window. Open schedules default to 28 days. Remaining minutes indicate shortfall within that window. |
| 6 · Recovery and progress | Moves require confirmation. Completed and locked blocks resist moves. Occurrence exceptions handle move, skip and completion. Descendant tasks are deduplicated by ID. Scheduled time, recorded focus and canonical completion remain distinct. |
| 7 · Personas | Study tasks retain subjects and exams. Work tasks retain projects and dependency checks. The main planner uses those existing records. The concurrent standalone prototype is preserved behind /planner/horizon?legacy=1 with independent storage. |
| 8 · Focus | Linked timers take block duration. Enabling strict focus requires a separate in-app choice that explains persistence. Existing Taskling activity remains in place. No new learning model was added. |
| 9 · Offline and reminders | Study schedule changes from the calendar use the existing SQLite transaction and queue. Local reminders reconcile up to 32 upcoming opted-in blocks with existing permission and quiet hours. The study home and widget snapshot filter scheduled work by date. Professional schedules remain local. |
| 10 · UI | Calendar, plan form, task editors, task list and work navigation updated. Classic study tools are still available. |
| 11 · Performance | The calendar caches up to 128 identical rule expansions per calculation and initially renders 20 task cards. A local Node sample for 1,000 and 10,000 identical full-year range lookups took 7.2 ms and 13.1 ms respectively. This measures cached date-set lookups only, excluding rendering, database reads, counting and varied rules. |
| 12 · Verification | Results below apply to the integrated workspace, including concurrent changes. |

## Verified by static inspection / unit tests only

- Full npm suite passed 218 of 218. TypeScript, Expo lint, git diff whitespace checks and Expo Android export passed. Export directory was 19 MB. This is a bundle size, not APK size.
- Eight calendar tests include leap years, ISO boundaries, recurrence, manual placement, capacity, history, rollups and a repeated SQLite index migration over sample legacy rows.
- Disposable PGlite ran migrations 00600 and 00700 twice against fixture tables. Legacy rows survived. Owner isolation, rejection of foreign links and stale schedule rejection passed. The first migration was renumbered to avoid the Adaptive membership collision. The second adds link checks and an index. Neither migration was deployed.

## Verified on web only

The local planner rendered December 2026. Year, quarter, week and day navigation worked, and the day form displayed parent selection, target minutes and save controls. No live records were submitted. Before-and-after screenshots are unavailable. The separate headless capture process closed during launch.

## Verified on Android device / emulator

None. ADB listed no attached device or emulator. No app was installed and no Android permission was changed.

## Not verified and remaining limitations

- Verify device restart, alarms, timezone travel, widget refresh, timer attribution, Shield and accessibility on Android. Local wall-clock reminders use the current device zone.
- Professional cross-device sync, live Supabase round trips, multi-device merge handling and production migration rollout remain outstanding. The standalone prototype's records are not merged into the main planner.
- Automatic recovery of missed work, whole-series editing scopes, complete per-period attribution of actual focus, external calendar availability, drag-and-drop and device performance remain incomplete. Plan focus totals currently use linked tasks' lifetime totals. The preview lists the first ten blocks and a count for the rest.
- The template and milestone utilities below belong to the concurrent prototype. They are not available throughout the integrated editors.

---

## Earlier standalone prototype notes

### Existing architectural limitations

- `utils/planQueue.ts` only supported `'Today' | 'Upcoming' | 'Blocks'` against a single `scheduled_start` / `due_at` timestamp.
- No canonical separation existed between **Task** (unit of work), **Scheduled Focus Block** (planned execution window), and **Focus Session** (actual recorded execution).
- Multi-day / long-term tasks, non-consecutive specific dates, rolling recurrence with skip/reschedule exceptions, and workload shortfall detection were missing.

---

## 2. Files Added & Architecture

| Component | Path | Purpose |
|-----------|------|---------|
| Domain Types | `types/horizon.ts` | Separates `HorizonObjective`, `HorizonTask`, `ScheduledFocusBlock`, `RecurrenceRule`, `RecurrenceException`, `WorkloadDistributionResult`, and `HorizonTemplate`. |
| Scheduling Engine | `utils/horizonEngine.ts` | Safe UTC-noon calendar helpers (leap year, Feb 29, Dec→Jan, custom week start), rolling recurrence expander, intelligent workload distribution (`balanced`, `front_loaded`, `deadline_first`, `availability_aware`, `manual`) with honest shortfall reporting, adaptive rescheduling preserving locked/completed blocks, completion mode calculator (`manual`, `checklist`, `milestones`, `quantity`, `time_target`), non-capping actual session recorder, hierarchical objective rollup without double counting, and Student/Professional planning templates. |
| Offline Repository | `repositories/horizonRepository.ts` | User-scoped AsyncStorage persistence (`horizon_planner:v1:<userId>`) with idempotent upserts protecting locked/completed blocks during re-scheduling. |
| PostgreSQL Migration | `supabase/migrations/20261221000600_project_horizon_schema.sql` | Additive tables (`horizon_objectives`, `horizon_tasks`, `horizon_focus_blocks`) with `DATE` vs `TIMESTAMPTZ` separation, indexes, foreign keys, and strict RLS (`user_id = auth.uid()`). |
| Multi-Horizon Planner UI | `app/planner/horizon.tsx` | Complete **`Year \| Month \| Week \| Day`** planner with 12-month roadmap, multi-day calendar grid indicators, weekly workload overload bars, day focus blocks (completing a block never auto-completes the parent multi-day task), integrated multi-horizon composer with live distribution preview, and previewed template picker. |
| Edge-Case Test Suite | `tests/projectHorizon.test.mjs` | 6 focused test groups covering leap years, cross-year rollover, single canonical multi-day records, recurrence exceptions & occurrence caps, 30h/20d workload math + 10h shortfall honesty, invalid ranges, non-capping actual time, locked-block protection, milestone completion modes, and hierarchical rollups. |

---

