# Development Progress

## Implemented in the workspace

### Foundation

- Home dashboard load failures are logged and surfaced with a retry action; pull-to-refresh resets after both success and failure.
- Weekly activity and subject analytics have explicit empty states.
- The main tabs are labeled Home, Focus, Learn, Insights, and Profile.
- Focus sessions with at least one elapsed second are retained when ended early; zero-second starts are discarded.

### Productivity and learning

- Added local-first study plans and tasks with priorities, time estimates, optional deadlines, and subject/plan associations.
- Added a data-backed next-task recommendation to the Home dashboard.
- Added a seven-day due-date agenda and task editing/rescheduling from the planner.
- Added task-to-focus-session linking in the timer, including subject selection from the linked task.
- Added subtask creation from planner tasks and parent-task context in the task list.
- Added a Learn hub for subjects, planner, flashcards with spaced review intervals, exam topics, and a learning journal.
- Added flashcard editing and deletion while preserving review counts and scheduling when card content is changed.
- Added calendar date validation and a return path from subject management to Learn.
- Deleting an exam removes pending topic sync operations so offline queue replay does not try to recreate orphaned topics.
- Added SQLite storage, cloud sync validation, and migration `20261106091100_planning_learning_exams.sql`.

### Engagement and AI groundwork

- Added migration `20261106091200_engagement_rooms_and_ai.sql` for interruption records, session XP, challenges, private focus rooms, and Study Coach quotas.
- Added offline-first app-background interruption records and queue-based Supabase sync.
- Added migration `20261106091300_focus_tasks_challenges.sql` to associate focus sessions with owner-scoped tasks and maintain challenge progress.
- Focus-room membership is restricted to room creators, authenticated invite-code joins, and current members; member-row policies avoid recursive RLS evaluation.
- Added a Focus-tab room panel for private-room creation, invite-code joining, ending/leaving rooms, member presence, and Realtime membership updates. Timer state is reflected as focusing, on break, or ready.
- Added the `study-coach` Supabase Edge Function. It authenticates callers, rate-limits requests, validates generated roadmaps, and keeps the OpenAI key server-side.
- Added an authenticated Study Coach action in the planner that stores generated suggestions as local-first plans and tasks. No mock response is used.

### Insights

- Added Focus DNA metrics from the last 30 days of completed focus sessions.
- Pattern statements are gated on at least 8 sessions and 180 focused minutes; time-window and rating observations have their own minimum sample requirements. Insufficient data is shown plainly instead of generating speculative conclusions.
- Added a Rewards & Challenges panel backed by `xp_events`, `challenges`, and `challenge_progress`. Levels are displayed using a transparent 500-XP-per-level rule; cloud-only data has explicit unavailable and empty states.
- The Focus screen now has a task picker with open planner tasks, and Insights exposes real XP and challenge progress when the engagement schema is deployed.
- Added 7-, 30-, 90-day, and all-time productivity reports with UTC-consistent date filtering, prior-period comparison, completed-session rate, recorded goal trends, study consistency, interruption totals, subject totals, and duration distribution.
- Added JSON sharing and PDF generation/printing from the selected report range. PDF text is HTML-escaped; web uses the browser print dialog and native platforms use Expo Print and Sharing.
- Added a recent XP history display. Completion-rate and goal-rate denominators exclude breaks and use actual terminal session/stat records; no unrecorded study activity is synthesized.

### Planner and focus integration

- Added daily, weekly, and monthly planner calendar navigation, date indicators for task state, subject/priority filtering, and calendar-date rescheduling.
- Added parent/subtask progress and completed linked-focus minutes to planner tasks; deleting a parent task now also removes its local descendants and queued cloud changes.
- Sequenced timer completion/reset behind active-session persistence to reduce start/end races, and centralized elapsed-time calculation with negative-clock-drift protection.

### Free access and billing

- Removed the RevenueCat SDK, purchase/restore implementation, subscription paywall, and RevenueCat build environment variables.
- All currently implemented app features are available without an in-app purchase or subscription. The legacy `profiles.subscription_tier` database column is retained for compatibility with existing deployed schemas and does not control app access.
- No migration or existing user data was changed for billing removal.

### Automated tests

- Added a Node built-in test runner script and tests for report date ranges, session aggregation and exclusions, goal/completion rates, consistency, duration buckets, XP level boundaries, and timer elapsed-time/pause-resume arithmetic.

## Validation completed

- `npx.cmd tsc --noEmit`: passed after the current changes.
- `npx.cmd expo lint`: passed with no warnings.
- `npx.cmd tsc --noEmit`: passed after the Digital Wellbeing integration.
- `node --test tests/*.test.mjs`: 7 tests passed. Node prints a non-failing module-type warning when loading the TypeScript utility directly.
- `npx.cmd expo config --type prebuild`: passed and confirmed the local `digital-wellbeing` module is autolinked.
- `npx.cmd expo export --platform android`: passed. This is a JavaScript bundle export, not an Android device/build test.
- `npx.cmd expo export --platform web`: passed.
- `npx.cmd --yes deno check index.ts` from `supabase/functions/study-coach`: passed previously; the Edge Function was not changed in this pass.
- In-app billing is intentionally not present.

## Required before cloud features work

1. Apply `20261106091100_planning_learning_exams.sql`, `20261106091200_engagement_rooms_and_ai.sql`, and `20261106091300_focus_tasks_challenges.sql` in order after the previously applied migrations.
2. Deploy the `study-coach` Edge Function and configure `OPENAI_API_KEY` as a Supabase Edge Function secret. `OPENAI_MODEL` is optional. Do not put either the OpenAI key or a Supabase service-role key in the mobile app or an `EXPO_PUBLIC_` variable.
3. Verify with a signed-in test account that profile, planner, exam, flashcard, and journal writes reach the intended Supabase project and that offline changes sync after reconnecting.

These deployment steps were not run from this workspace. The SQL migrations were not executed against a PostgreSQL server, and no live Supabase writes, authenticated AI request, Realtime room session, or Android device behavior have been verified. Guest-mode data remains on the device until the user signs in and data is synchronized.

## Remaining phases and verification

- **Planner:** Calendar navigation, indicators, filters, rescheduling, subtasks, and task-linked focus totals are implemented. Deadline and exam reminder scheduling is now implemented with duplicate-safe, permission-aware local notifications. Broader planner interaction tests and revision/deadline UX remain.
- **Analytics/rewards:** Range reports, export, and XP history are implemented. Challenge completion and XP triggers still need verification against the deployed database.
- **Timer:** Timestamp arithmetic has unit coverage. Android background execution, process-death recovery, notification behavior, and duplicate persistence still require device/integration tests.
- **Supabase:** Queue ownership and retry behavior were statically reviewed in prior work, but migration deployment, RLS isolation, account switching, and live sync remain unverified. Confirm the target project exposes `public.profiles` before testing sign-in.
- **AI Study Coach:** Authentication, quota enforcement, validation, and server-side provider configuration are implemented; end-to-end provider behavior and retry/idempotency across repeated requests remain unverified/incomplete.
- **Billing:** In-app purchases were intentionally removed; no billing configuration is required. All app features are free.
- **Notifications/UI:** Timer completion notifications exist; permission-aware scheduling and preferences for daily study reminders, deadlines, revisions, exams, challenges, and weekly reports remain. A full cross-screen UI/accessibility pass is not complete.
- **Release testing:** Current automated coverage is limited to seven pure-function tests. Planner/learning/reward integration, sync/RLS ownership, device testing, and production signing/release checks remain.

## Completed in this pass

- Added a reminder scheduler for planner tasks and exam dates with duplicate-safe scheduling and cancellation.
- Scheduled notifications are permission-aware and disabled when notifications are turned off or app permissions are not granted.
- Added a regression test covering the pre-deadline and due-date reminder schedule.
- Added an Android-only Expo module and CNG config plugin for selected-app restrictions using an explicitly enabled Accessibility service. The service reads only the foreground package name and redirects selected apps to Home during saved restriction windows; it does not read screen content or force-stop apps.
- Added the Android Usage Access settings flow and local daily usage snapshots for selected apps. Snapshot writes replace the current day's totals rather than accumulating duplicate totals on refresh.
- Added editable recurring restriction schedules with local timezone, 24-hour times, weekday selection, enable/disable, and removal. Wellbeing remains available in guest mode and stores locally.
- Added in-app and Android service disclosures with controls to open and refresh operating-system access status.
- Added an opt-in Strict Focus timer switch. Its Android restriction deadline follows focus start, pause/resume, early end, reset, breaks, natural completion, and timer restoration.

## Partially completed / blocked

- Native scheduled app restriction, Strict Focus timer integration, and Usage Access tracking now have an Android implementation, but require a rebuilt development client, Android system access enabled by the user, and physical-device verification. Android SDK tooling was unavailable in this workspace, so Kotlin compilation and device behavior were not verified.
- App usage limits/Detox workflows, installed-app enumeration, website blocking, and persistent/background usage refresh remain incomplete. Accessibility-service use also requires Play policy review before release.
- Cloud sync, Supabase migration deployment, and live billing integration remain pending external deployment verification.
