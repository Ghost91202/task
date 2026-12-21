# Project Adaptive 3.1 — release assessment

**Hold release.** The local professional workspace and a subset of membership controls are implemented. The remote service has not been changed. The web client depends on the new database functions for membership requests. It will report a failure on an older server.

## Verification by environment

### Verified on Android device / emulator

None. The Android SDK's adb returned no devices on two checks. No installation, phone permission changes, payment app checks or physical screenshots were performed.

### Verified on web only

At 390 × 844 in the guest browser, the Professional OS route showed an empty workspace, no billing metrics by default, project creation, templates and no seeded Mathematics project. The original title wrapped and Review fell beyond the viewport. After compacting the navigation all five tabs appeared on one line. Opening Board and entering “Fix authentication bug tomorrow, high priority, 45 minutes.” showed Bug, high, 45 minutes, December 21, 2026 and an Apply action. No task was saved in the guest account. Screenshots were inspected during the session. No durable before/after image files are included.

### Verified by static inspection / unit tests only

The original full TypeScript run reproduced four errors. WorkScreen referenced an undefined component and passed null for an optional list component. The work ledger treated nullable durations as numbers. The original ESLint run found two errors and two warnings. The original suite passed 191 tests despite these defects.

The working tree already had 126 status entries. Before editing the room route, its tracked difference from HEAD contained 50 additions and one removed settings-store destructuring line replaced with more fields. HEAD and the literal bracketed path resolve. The previous exit code 128 cannot be attributed reliably without the original stderr. No restoration was attempted. Earlier uncommitted states cannot be reconstructed from Git alone.

The Expo compatibility check reported up-to-date dependencies in offline mode. Online cache access failed. With Node 26.13.0, a local synthetic benchmark of 1,000 tasks and 100 recommendation calls after five warmups measured median 0.565 ms and p95 0.841 ms. This excludes rendering, storage and networking. No production throughput conclusion follows.

### Verified by integration tests and local database only

- The repository test uses the real serialized update queue and a temporary file-backed substitute for AsyncStorage. It checks ownership, concurrent project and task writes, duplicate completion, a fresh module load and two-way Big 3 completion.
- The disposable PGlite 0.6.3 test applies the five Adaptive migrations from 20261221000100 through 20261221000500 to a reduced dependency schema with test roles, auth identity, block records, room and group membership, and an existing host. It verifies separate account access, project link validation, time persistence, room and group checks, duplicate requests, denial of self-review and unrelated review, rejection and resubmission, blocked approval rollback, approval, repeated review rejection, revocation and school eligibility. These are sequential database checks. They do not exercise network services or concurrent transactions.
- Reproduce with the repository's npm test script and the separate tests/integration/adaptive-postgres.mjs runner using PGLITE_MODULE pointing at the installed PGlite ESM entry. PGlite was installed outside the app for this test.

### Not verified

Live Supabase, the complete historical migration chain, real device and emulator behavior, RLS on all related content, notification delivery, network reconnection, cold-start recovery on Android, competing administrator sessions, load capacity, and visual QA across all personas and themes remain open.

## Phase status and root causes

| Phase | Evidence | Remaining work |
| --- | --- | --- |
| 1. Code health | Fixed missing timer reference, list prop, memo dependencies and null durations | See command results below |
| 2. Project separation | Timer and featured project previously read student data. Work options now enforce ownership and use the adaptive repository. Student foreign keys remain empty for professional focus. Unit and persistence tests passed | Prove restart and sync on device. Work data remains local in AsyncStorage. SQLite session saves and work updates are separate writes |
| 3. Tasks | Today, task list, Planner, project dashboard and Insights use the same work records. Added checklist editing, labels, parent tasks, prerequisites, milestone selection, cycle checks, linked completion and archive controls. Parser preview verified on web | Automated recurrence expansion, arbitrary custom statuses and comprehensive editing tests are incomplete |
| 4. Professional OS | Billing opt-in, serialized template creation, dismissible ranking and up to three proposed blocks with working hours and breaks. Unit tested | No connected external calendar, automatic rescheduling or full module reordering. Timed tasks are treated as commitments. Capacity starts at saved preference or 25 minutes |
| 5. Taxonomy | Grade, board, degree, semester, exam and specialization cues guide relevance. Independent server eligibility records. Unit tested | Full taxonomy management, verified eligibility provider and age safeguards are incomplete |
| 6–8. Access, reviews and migrations | Previous buttons only changed component state. New RPCs record requests and review them transactionally. Host and group admin panels list up to 50 rows. Local database tests passed | No live migration, admin notifications, full race suite or comprehensive private and invitation workflows. Policy coverage must be established before release |
| 9–10. Community and rooms | Scoring computed once per post or room. Interests influence rank only. Discovery can prompt for approval | No comprehensive protected-content filtering or map verification |
| 11. Leaderboard | Friends default. Existing privacy settings retained | Verified cohorts, comparable normalized server scores and fraud controls remain incomplete |
| 12. Insights | Project minutes, recorded focus, changes between projects, priorities and estimate comparison for rolling 1/7/30-day windows. Weekly review previously assigned 70% of lifetime time to deep work. Now shows actual timer minutes and time in sessions of at least 45 minutes | No claim about concentration quality. Accurate distraction, schedule, break and out-of-hours reporting still requires data |
| 13. Taskling | Saved work task creation and completion emit events to existing listeners | Full contextual behavior and animation verification outstanding |
| 14. Visual changes | Compact professional header and tab strip verified on mobile-width web | Full redesign and screenshot coverage incomplete |
| 15. Performance | Batched templates, cached scoring per sort, single-pass time grouping, account-keyed screens, indexed time history | Network and device profiling and load testing remain open |
| 16–18. QA and release | Added behavioral unit, persistence and database tests | Android and staging gates remain open. No release or push |

## Database rollout and rollback

The new migrations are 20261221000400_adaptive_membership.sql and 20261221000500_adaptive_work_links.sql. They add eligibility and review records, review RPCs, membership triggers, work reference validation and indexes. No production SQL ran.

The membership trigger applies to configured policies. Unconfigured targets retain existing behavior. Private and invite-only joins still depend on earlier server controls. Keyword detection is a UI hint. A trusted source must populate eligibility and an administrator must audit policy coverage. Do not treat the client profile or a text classification as proof. The client does not yet synchronize the professional repository with the server's work tables. Local approval controls need the corresponding server migration.

Before rollout, snapshot the target, validate grants and dependencies, reconcile existing memberships and pending requests, inspect orphan links and status constraints and replay against a staging copy. Test concurrent decisions, access following removal, direct reads of messages, attachments and feeds, and policy changes. On failure before commit roll back the transaction. After commit suspend affected writes, preserve the audit tables and deploy a reviewed corrective migration against a restored staging copy first. Do not drop existing history or relax authorization to recover availability.

## Files changed in this pass

- app/(tabs)/index.tsx, tasks.tsx, subjects.tsx, timer.tsx
- app/adaptive/professional.tsx, app/insights.tsx, app/planner/index.tsx, app/planner/task-editor.tsx, app/preferences.tsx, app/rooms/[id].tsx, app/groups/[id].tsx
- components/adaptive/WorkScreen.tsx, RoleTaskComposerSheet.tsx, MembershipRequests.tsx, components/ui/SubjectSelectorSheet.tsx, components/engagement/FocusRoomPanel.tsx, components/community/CommunityStats.tsx and FeedView.tsx
- repositories/adaptiveRepository.ts, stores/timerStore.ts, types/index.ts, types/adaptive.ts, types/roleIntelligence.ts, utils/workLedger.ts, utils/domainAccess.ts
- The two SQL migrations above, tests/adaptive31.test.mjs, tests/adaptivePersistence.test.mjs and tests/integration/adaptive-postgres.mjs

## Command results

| Check | Result |
| --- | --- |
| npm run test | 200 passed, 0 failures, 0 skipped. The final run took 16.3 seconds |
| npx tsc --noEmit | Exit 0 with no diagnostics |
| Expo lint | Exit 0 with no warnings or errors |
| Expo export for Android | Passed with dotenv loading disabled. Hermes entry was 9,364,497 bytes. No installable APK was produced by export |
| Local database integration | Work ownership, room authorization and group authorization passed |
| Git whitespace check | Passed |

The plan preview is advisory. It uses a three-block cap, working hours when configured, timed tasks and breaks. Opening a suggestion hands off to the existing timer. No calendar entries are created. A parent or prerequisite must belong to the same project. Archiving preserves records. A task with an unfinished prerequisite cannot be marked done.

Build attempts used a temporary Gradle home and a configured Java 17 toolchain. The original wrapper could not create its cache lock. The offline retry lacked Android dependencies. The online retry used compiler fallback after an unwritable Kotlin daemon marker path. Gradle-generated debug intermediates may appear under modules/digital-wellbeing/android/build. Existing user changes were left in place.

**Native debug compilation passed.** Gradle completed :app:compileDebugKotlin. Release signing, installation and physical-device behavior remain unverified.
