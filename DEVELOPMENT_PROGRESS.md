# Development Progress

## Implemented in workspace

### Core architecture, local database, and synchronization

- Offline-first SQLite schema with tables for subjects, sessions, focus interruptions, daily stats, preferences, study plans, tasks, exams, exam questions/attempts/topics, flashcards + decks, learning notes, habits + habit completions, detox sessions, usage logs, local XP events, local achievements, and sync queue (`database/localDb.ts`).
- Deduplication guard and in-flight mutex for default subjects (`repositories/subjectRepository.ts`) so concurrent calls do not create duplicate starter subjects.
- Full guest-to-authenticated data migration (`importGuestHistory`) and account cleanup (`clearAccountRecords`), plus automatic cleanup of orphaned `focus_interruptions` queue items (`pruneOrphanedInterruptionSyncItems`) when a session is reset/deleted before completion (`services/supabase/syncService.ts`).
- Timezone-consistent local calendar utilities with DST-safe day bounds and `h23` formatting (`utils/dateUtils.ts`, `utils/focusInsights.ts`).

### Design system, theming, motion, and UI primitives

- Implemented Midnight Sage default theme plus 5 complete selectable presets (`Ocean Blue`, `Lavender Focus`, `Warm Minimal`, `Forest Retreat`, `AMOLED Black`) with Light/Dark/System variants, contrast-checked `onAccent` foregrounds, font-size scaling, timer appearance modes, focus backgrounds, custom dashboard widgets, and `Reset to Default` (`theme/colors.ts`, `utils/colorUtils.ts`, `stores/settingsStore.ts`, `components/settings/AppearanceSheet.tsx`).
- Implemented motion profiles (`Minimal`, `Balanced`, `Expressive`) integrated with OS `AccessibilityInfo` reduced-motion preferences (`theme/motion.ts`).
- Built shared accessible components: `Button`, `Card`, `TextInputField`, `Chip`, `SectionHeader`, `BottomSheet`, `Dialog`, `ToastHost`, `Skeleton`, `EmptyState`, `ErrorState`, `ListItem`, `SettingsRow`, `ProgressBar`, `ProgressRing`, `SegmentedControl`, and `SyncStatusPill`.

### Onboarding, Home, Focus timer, Learning, Insights, and Profile

- **Onboarding & Auth**: 5-step interactive welcome walkthrough (`app/(onboarding)/index.tsx`) supporting theme preset & daily goal setup and revisit mode (`?revisit=1`); PKCE auth links + forgot/reset password screens + eye toggle + keyboard handling.
- **Home Dashboard (`app/(tabs)/index.tsx`)**: Hero progress card with dark/light visible ring track, widget visibility & reordering, Habits & Goals bottom sheet (`components/home/HabitsGoalsSheet.tsx`, `repositories/habitRepository.ts`) with daily/weekly/custom frequency & auto-completion triggers, next recommended study task, and quick actions.
- **Focus (`app/(tabs)/timer.tsx`, `stores/timerStore.ts`)**: `Pomodoro`, `Deep Work`, `Short Focus`, `Long Focus`, `Countdown`, `Stopwatch ∞`, and `Custom` modes; `+5m` session extension; break cycles & long-break cadence; Reanimated circular/minimal/progress-bar/fullscreen visuals; task & subject linking; Digital Wellbeing panel (`Health`, `Apps`, `Schedules`, `Digital Detox`); and private Focus Rooms.
- **Android Digital Wellbeing (`modules/digital-wellbeing/`, `plugins/withDigitalWellbeing.js`)**: Explicit accessibility-consent gating, today-only `UsageEvents` foreground tracking, daily limit evaluation, `FocusBootReceiver` reboot restoration, Digital Detox timers, and permission health checks.
- **Learn Hub (`components/learning/LearnHub.tsx`, `repositories/learningRepository.ts`)**: Flashcard Decks & SM-2 spaced repetition (`again`, `hard`, `good`, `easy`) with Reanimated flip; Exam study plan suggestions & interactive practice quiz; Study Journal with moods, tags, and PIN lock; Planner search/sort/rescheduling/subtasks; AI Study Coach edge-function roadmap preview.
- **Insights (`app/(tabs)/stats.tsx`)**: Transparent weighted `Productivity Score` (`utils/productivityScore.ts`), enhanced 30-day `Focus DNA` (`utils/focusInsights.ts`), range reports (`7d`, `30d`, `90d`, `All`), CSV/JSON/PDF(HTML on web) export (`utils/reportExport.ts`), offline-first XP/Levels/Challenges (`repositories/statsRepository.ts`), and all milestone achievement types (`hours`, `sessions`, `streak`, `deep_work`, `daily_goal`, `weekly_goal`) with local unlock persistence (`repositories/achievementRepository.ts`).
- **Profile & Settings (`app/(tabs)/settings.tsx`)**: Modular Appearance Studio, Notification categories + Quiet Hours (`components/settings/NotificationSettingsSheet.tsx`, `utils/learningNotifications.ts`), Membership & Entitlements comparison (`constants/entitlements.ts`, `components/settings/SubscriptionSheet.tsx`), Journal Lock PIN, Hide Productivity Score toggle, CSV/JSON backup export, Cloud Sync triggers, Revisit Welcome Guide, and About modal.

## Verification status

### Passing locally in workspace

- `npm run test` (`node --test tests/*.test.mjs`): **27/27 tests passed** across `dateUtils`, `offlineSyncAndRollover`, `productivityReports`, `spacedRepetition` (including SM-2 `hard`), and `insightsAndSettings` (`productivityScore`, `focusInsights`, `habitUtils`, `reportExport` CSV/HTML escaping, and `adjustForQuietHours`).
- `npx tsc --noEmit`: **0 TypeScript errors**.
- `EXPO_NO_TELEMETRY=1 npx expo lint`: **0 ESLint errors, 0 warnings**.
- `EXPO_NO_TELEMETRY=1 npx expo config --type prebuild`: **passed** (autolinks local `digital-wellbeing` module).
- `EXPO_NO_TELEMETRY=1 npx expo export --platform android`: **passed** (`11M` bundle/assets output).
- `EXPO_NO_TELEMETRY=1 npx expo export --platform web`: **passed** (`8.8M` bundle/assets output).
- **Mobile-viewport browser inspection (`http://localhost:8083`, `360x780`, `390x844`, `430x932`)**: verified zero console errors, unclipped bottom tab labels, Light/Dark Midnight Sage + AMOLED Black switching, Countdown/Stopwatch start/pause/reset with clean sync pill, Flashcard flip, Habits sheet creation, CSV/JSON report downloads, Notifications & Subscription sheets, and Revisit Welcome Guide flow.

### Pending external environment / deployment (Blocked from workspace)

- **Native Android compilation & device runtime**: Android SDK, `adb`, and Android emulator are not installed in this workspace. Kotlin files (`DigitalWellbeingModule.kt`, `FocusRestrictionAccessibilityService.kt`, `FocusBootReceiver.kt`), Foreground/Accessibility/UsageStats system permissions, battery optimization exemptions, and native `expo-notifications` / `expo-print` hardware execution require testing on an Android development build or physical device.
- **Supabase database & Edge Function deployment**: `supabase` and `deno` CLIs are not installed in this workspace. Migration `supabase/migrations/20261208000300_habits_decks_wellbeing.sql` (alongside prior engagement/learning migrations) must be applied to the target Supabase project, and end-to-end RLS isolation and `study-coach` AI calls remain to be verified against live credentials.
- **Google Play Billing / RevenueCat**: Store product IDs and `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` are not configured; `SubscriptionSheet` enforces this boundary truthfully and disables live checkout/restore until store credentials are provisioned.

## Social ecosystem phase status (2026-12-09)

- Added username setup, profile editing/public profile routes, discovery and connection management, community feed/post editor, groups, notification inbox, and privacy settings routes. Social schema and authorization migrations are present in the 20261209000 migration series.
- Community tab now opens the existing feed, study-room panel, group entry point, and social navigation. Existing feed supports chronological cursor paging, likes, comments, saves, delete/report, and public/following/friends filters.
- Not implemented yet: Focus World client presence updates and a globe/map rendering; shared collaborative plan permissions/Realtime; storage-backed post image uploads; room types/shared authoritative room timer/chat; moderation administration; complete privacy preference enforcement across every query.
- Migration connectivity check now returns HTTP 200 for profiles, posts, follows, groups, study-plan members, focus rooms, and flashcard review-state columns. The notifications probe used an outdated relation name, as the app stores social notifications in social_notifications. RLS still needs two-account testing.
- Verification this pass: existing suite passes 27/27 and TypeScript passes. Expo lint reports 8 errors and 2 warnings in new social screens/components, primarily React Compiler dependency warnings and synchronous state updates. No Android device or browser automation session was available in this pass.

## Continued phase implementation (2026-12-09)

- **Offline Focus vs Online Study**: `app/(tabs)/timer.tsx` and `stores/timerStore.ts` separate Offline Focus (offline-capable, social alerts muted) from Online Study (`NetInfo` awareness, study rooms, and opt-in manual Focus World presence heartbeat).
- **Advanced Study Rooms, Collaborative Plans & Journal Sharing**:
  - `components/engagement/FocusRoomPanel.tsx` & `components/engagement/LiveStudySession.tsx`: room visibility (`private`, `public`, `friends`, `group`), subject tagging, chat enable/pause, discoverable room browser (`list_discoverable_focus_rooms`, `join_discoverable_focus_room`), host controls (`focus_room_host_action`), and Supabase Realtime chat/state sync.
  - `app/planner/shared.tsx`: visual overall & assigned progress bars, offline personal copy cloning (`learningRepository.createPlan` / `createTask`), optimistic concurrency conflict checks, and member role management (`viewer`, `contributor`, `editor`, `remove`).
  - `components/journal/JournalSharing.tsx`: audience selector including `group`, publication preview dialog, revocation, and expiring hashed access keys (`20261209000800_journal_publications.sql`).
  - `supabase/migrations/20261209001100_rooms_discovery_and_notifications.sql`: Storage `post-media` bucket policies, discoverable rooms RPCs, host actions, manual opt-in study presence (`upsert_study_presence` / `clear_study_presence`), and Realtime publication entries.
- **Focus World 3D Globe, Leaderboards, Feed Media & Social Notifications**:
  - `utils/worldGlobeMath.ts`, `components/community/FocusWorldGlobe.tsx`, & `components/community/CommunityStats.tsx`: interactive orthographic SVG globe (pan drag, zoom, pause, Reduced Motion support, accessible 2D list fallback), manual opt-in presence check-in, and Top-3 Leaderboard podium with profile navigation.
  - `components/community/FeedView.tsx`, `app/community/post-editor.tsx`, & `repositories/communityRepository.ts`: `Saved` feed filter, nested comment replies, HTTPS image preview & Supabase Storage `post-media` upload (<=5 MB).
  - `utils/socialNotifications.ts`, `stores/settingsStore.ts`, `components/settings/NotificationSettingsSheet.tsx`, & `app/notifications.tsx`: `Social & Connections` and `Study Room Invites` alert toggles with quiet-hours & Offline Focus suppression status; `@username` prompt on `app/(tabs)/community.tsx`.
- **QA & Mobile Layout Fixes**:
  - Serialized local SQLite transactions via `accountTransaction` queue mutex (`database/localDb.ts`) to eliminate `cannot start a transaction within a transaction` on concurrent dashboard/subject loads.
  - Separated Clear buttons outside trigger buttons in `DatePickerField.tsx` & `TimePickerField.tsx` (resolving `<button>` inside `<button>` DOM errors) and switched clock hours to a wrapping grid.
  - Added full-width flex wrapping constraints in `FullScreenEditor.tsx`, `app/subjects/editor.tsx`, and `JournalSharing.tsx`, unclipped `"Community"` tab label sizing in `app/(tabs)/_layout.tsx`, wrapped Home date header (`app/(tabs)/index.tsx`), and fixed `BottomSheet.tsx` `Done` footer layering on web.

## 7ask Refinement, Performance, Navigation & Feature Completion (2026-12-09)

- **Navigation & Screen Consolidation**:
  - Clean 5-tab bar: `Home` (`/`), `Focus` (`/(tabs)/timer`), `Learn` (`/(tabs)/subjects`), `Community` (`/(tabs)/community`), `Profile` (`/(tabs)/settings`).
  - Redesigned `app/(tabs)/settings.tsx` into a pure Identity & Progress **Profile** screen (avatar, `@username`, bio, tappable `Followers / Following / Friends` counts with search inside `app/social/connections.tsx`, Edit/Preview/Share buttons, 5 sub-tabs `Overview | Posts | Badges | Journals | Plans`, top-right Notification Bell & Settings gear).
  - Moved all configuration, preferences, Appearance, Focus cadence, Wellbeing, Notifications, Subscription, Data Export, Clear Cache, and About **7ask** to canonical **`app/preferences.tsx`** (`/preferences`) with inline search filter (`Filter settings...`) — avoiding any Expo Router `(tabs)/settings` route collision.
  - Redesigned `app/(tabs)/community.tsx` header without the redundant `People` button (header holds title, `ExpandableGlobalSearch`, Notification Bell with unread badge, and single `+` Create Post CTA; top tabs: `Explore`, `Following`, `Groups`, `Leaderboards`, `Focus World`).
- **Stale-While-Revalidate Caching & Request Deduplication**:
  - Created `utils/queryCache.ts` (`fetchWithCache`, `invalidateCachePrefix`, `clearAccountCache` invoked on `signOut` in `stores/authStore.ts`) with per-account isolation and in-flight request deduplication.
  - Updated `learningRepository.ts` & `subjectRepository.ts` to read SQLite immediately and throttle cloud re-syncs with a 45s cooldown; added SWR caching to `communityRepository.ts` (Feed `60s`, Notifications `30s`, World `25s`, Leaderboard `120s`) and `socialProfileRepository.ts` (Profile `5m`, Connections `2m`), plus Home mount double-refresh guard (`app/(tabs)/index.tsx`).
- **Animated Global Search (`components/search/ExpandableGlobalSearch.tsx` & `repositories/searchRepository.ts`)**:
  - Full-screen Reanimated search modal with 260ms debounce, obsolete-request cancellation, category chips, per-account recent searches, separated `Community & Public` vs `Your Study Data` results.
- **Notifications Activity Center (`stores/notificationStore.ts` & `app/notifications.tsx`)**:
  - Instagram-style chronological buckets (`New`, `Today`, `Yesterday`, `This Week`, `Earlier`), inline `Follow Requests` Accept/Decline actions, Realtime badge updates, and deep-link navigation.
- **4-View Connected Planner Hierarchy (`database/localDb.ts`, `utils/plannerHierarchy.ts`, `repositories/plannerRepository.ts`, `components/learning/YearlyGoalsPanel.tsx`, `components/learning/LearnHub.tsx`, `services/supabase/syncService.ts`, `supabase/migrations/20261209001200_planner_hierarchy_and_world.sql`)**:
  - Added `Day`, `Week`, `Month`, and `Year` planner views with `Today` jump, inline Quick Task Add, `Copy Previous Week` / `Copy Previous Month`, Exams due today banner, 1-tap `Start Focus` from tasks, 12-month year grid tapping directly into Monthly view, and Annual → Quarterly → Monthly → Weekly goal hierarchy (`local_long_term_goals` & `long_term_goals` cloud sync) with real task/session roll-up progress bars.
- **Focus World Complete Live Data Flow (`20261209001200_planner_hierarchy_and_world.sql`, `components/community/CommunityStats.tsx`, `app/(tabs)/timer.tsx`)**:
  - Upgraded `get_world_activity()` to return live `studying_now`, `active_rooms_count`, `public_rooms_count`, `friends_studying_count`, active countries, and thresholded cities (`>= 3` users), and added `get_country_study_details(p_country)` feeding the Country Summary BottomSheet (popular subjects, cities, discoverable active rooms with 1-tap `Join`) plus `p_subject` presence heartbeat during Online Study.

### Verification Status (Latest Pass)

- `npm run test`: **33/33 tests passed** (`tests/*.test.mjs`, including `queryCache` and `plannerHierarchy`).
- `npx tsc --noEmit`: **0 errors**.
- `EXPO_NO_TELEMETRY=1 npx expo lint`: **0 errors, 0 warnings**.
- `EXPO_NO_TELEMETRY=1 npx expo config --type prebuild`: **passed**.
- `EXPO_NO_TELEMETRY=1 npx expo export --platform android`: **passed** (`11M`).
- `EXPO_NO_TELEMETRY=1 npx expo export --platform web`: **passed** (`9.0M`).
- **Mobile Browser Verification (`http://localhost:8084` at `360x780` and `390x844`)**: verified Community redesign (no People button, Animated Global Search, Notifications `/notifications`, Focus World metrics & 3D Globe), Profile (`/settings`, unclipped 5 sub-tabs, top-right Settings gear -> `/preferences` search filter, Clear Cache, `About 7ask`, Back), and 4-View Planner (`Day | Week | Month | Year`, Annual Goal create & delete with `0` `[Supabase Sync]` errors and `0` console errors post-reload; initial fresh-context OPFS session hit 6 transient `expo-sqlite` Web VFS messages before reload).

### Pending external environment / deployment (requires live credentials/CLIs outside workspace)

- Live Supabase SQL push (`20261209000100` through `20261209001200`), Realtime publication verification, `post-media` bucket upload runtime, and two-account RLS penetration tests (`supabase` and `deno` CLIs are not installed in this workspace).
- Physical Android device / emulator runtime verification of native Kotlin Digital Wellbeing modules, Accessibility/UsageStats permissions, notifications, and Google Play / RevenueCat purchases (`adb` and Android SDK are not installed in this workspace).

## Phase 1–2 Editorial Redesign, Canonical Routes & Offline Exam Planner (2026-12-12)

- **Design System & Primitive Refresh (`theme/colors.ts`, `components/ui/ListRow.tsx`, `UnderlineTabs.tsx`, `SegmentedControl.tsx`, `CircularTimer.tsx`)**:
  - Updated Midnight Sage dark & light tokens (`#0E181E`, `#14252D`, `#1C323C`, `#65D6B0`, `#102820`, `#EDF5F3`, `#A3B8B4`, `#829A95`, `#293F47`, `#E9B96E`, `#FF818B`), created editorial `ListRow` and `UnderlineTabs` primitives, slimmer `CircularTimer` orbital ring, and global web `:focus-visible` ring styling (`app/_layout.tsx`).
- **Home & Focus Overhaul (`app/(tabs)/index.tsx`, `app/(tabs)/timer.tsx`, `components/wellbeing/WellbeingCenterPanel.tsx`, `stores/timerStore.ts`, `stores/settingsStore.ts`)**:
  - Redesigned Home (`7ask.` brand row, Search + Bell, date/greeting + streak pill, compact `Focus Today` card, top 3 `Today's plan` flat rows with `⋮` actions linking to `/planner`, `This week` chart, flat `Habits`/`Subjects`/`Sessions` rows).
  - Redesigned Focus (`Solo | Together | Wellbeing`, compact Mode Picker bottom sheet eliminating horizontal preset clipping, `65×65` Play/Pause button, `Ambient | Wellbeing | Break` quick toggles, flat bottom `ListRow` rows), replaced blocked `actions.google.com` fetches on web with Web Audio API filtered noise synthesis, capped killed-app recovery durations (`stores/timerStore.ts`), and replaced technical Android diagnostics jargon with clear copy (`WellbeingCenterPanel.tsx`).
- **Canonical Learn Hub, Planner & Offline Exam-Backward Planner (`app/(tabs)/subjects.tsx`, `app/planner/index.tsx`, `app/learn/*.tsx`, `components/learning/LearnHub.tsx`, `utils/examPlanner.ts`)**:
  - Refactored `/(tabs)/subjects` into the Learn Hub (`YOUR REVISION` hero + flat `ListRow` links) and created canonical routes `/planner`, `/learn/cards`, `/learn/exams`, `/learn/journal`, `/learn/coach`.
  - Streamlined Planner to put `[ Day | Week | Month | Year ]` + calendar + `Month goal` strip + `Agenda` tasks right at the top with a unified Planner Options/Filters bottom sheet; added 100% offline rule-based `buildExamBackwardPlan` (`utils/examPlanner.ts`, tested in `tests/examPlanner.test.mjs`) warning when available daily hours cannot cover syllabus topics.
- **Community, Focus World Globe, Leaderboard, Profile & Category Settings (`app/(tabs)/community.tsx`, `app/community/world.tsx`, `app/community/leaderboard.tsx`, `components/community/FeedView.tsx`, `CommunityStats.tsx`, `FocusWorldGlobe.tsx`, `utils/worldGlobeMath.ts`, `app/(tabs)/profile.tsx`, `app/preferences.tsx`, `app/insights.tsx`)**:
  - Upgraded Community (`Discover | Following | Groups` `UnderlineTabs`, Focus World & Leaderboard entry cards, divider-separated `FeedView` with `⋮` confirm dialogs), Focus World (Natural Earth landmass polygons with great-circle horizon clipping, hero stats strip, `Globe | Regions | Rooms` control), Leaderboard (consolidated timeframe/scope filter BottomSheet, duplicate #1 fix, consistent `Math.floor` minutes with Profile & Postgres migration `20261212000100_phase1_leaderboard_and_world.sql`), Profile (`/(tabs)/profile` canonical route, flat identity header, 2×2 stat grid, progress hints on locked badges), Settings (`/preferences` 9 clean category rows opening modular sheets), and Insights local midnight day-boundary alignment (`app/insights.tsx`).

## Phases 1–7 Premium Experience, Intelligent UX & Production Upgrade (2026-12-12)

- **Phase 1 — Reliability & Sync (`stores/timerStore.ts`, `repositories/learningRepository.ts`, `services/supabase/realtimeSync.ts`, `app/(auth)/register.tsx`, `components/ui/AppAlertHost.tsx`, `utils/appAlert.ts`, `assets/`)**:
  - **Problem:** Stopwatch foreground return (`handleAppStateChange`) triggered countdown completion path; `resetTimer`/`skipBreak` ignored `defaultFocusMinutes` for Pomodoro; `initTimer` owner mismatch could leave orphan active rows; `learningRepository.cacheRemoteRow` omitted `goal_id`/`scheduled_start`/`scheduled_end`/`recurrence_rule` on tasks; `realtimeSync` didn't persist `study_plan_tasks`/`flashcards`/`long_term_goals`/`learning_notes`/`exams` changes into SQLite; `register.tsx` lacked a back link and had mismatched input fill; web alerts used blocking `window.alert`/`window.confirm`; `assets/favicon.png` was missing while referenced in `app.json` and `assets/icon.png` was 1.7 MB.
  - **Changes:** Fixed all timer lifecycle/reset/stopwatch edge cases; added `updated_at` conflict guard and full task-column caching in `learningRepository.ts`; expanded `realtimeSync.ts` with SQLite cache/delete synchronization; added `Back to Sign In` + consistent `surfaceSecondary` fills on `register.tsx`; replaced blocking web browser dialogs with themed `<AppAlertHost />` (`Dialog`); resized/optimized `assets/icon.png` (1.7 MB -> 1.2 MB) and generated `assets/favicon.png` (4.3 KB).
- **Phase 2 — Performance, DB Indexes & Observability (`database/localDb.ts`, `app/(tabs)/profile.tsx`, `components/ui/AppErrorBoundary.tsx`, `utils/observability.ts`)**:
  - **Changes:** Added 5 missing SQLite indexes (`local_sessions(user_id, start_time)`, `(user_id, status, session_type)`, `local_habits`, `local_habit_completions`, `local_xp_events`); wrapped `getConnectionsOverview` in `fetchWithCache` (`120s` TTL) + 1.5s focus-refresh guard on `ProfileScreen`; added `AppErrorBoundary` at root & Community feed; added PII-sanitizing `utils/observability.ts` (`recordSanitizedError`, `measureOperation`, `trackQualityEvent`) with user consent toggle in Settings.
- **Phase 3 — Midnight Sage 3.0 Primitives, Mini Timer, Undo & Draft Recovery (`components/ui/*`, `components/timer/MiniFocusTimer.tsx`, `app/(tabs)/_layout.tsx`, `utils/draftStorage.ts`)**:
  - **Changes:** Added `tabularNums` and accessible scaling (`1.22x` large) in `AppText.tsx`; added `SelectionControls.tsx` (`Checkbox`, `RadioOption`, `ToggleSwitch` with `48dp` targets), `Avatar.tsx`, `ScreenContainer.tsx`, `AppHeader.tsx`; upgraded `TextInputField` (success state + clear button), `Chip` (disabled/success/error states), `SettingsRow` (`48dp` switch wrapper), and `ToastHost` (Undo action button); added persistent `MiniFocusTimer` above the bottom tab bar driven by authoritative `useTimerStore` state (hidden on Focus tab and when keyboard is visible); wired `utils/draftStorage.ts` into task and community post editors alongside journal editor.
- **Phase 4 — Context-Aware Home, Quick Capture, Zen Mode, Timeline & Smart Learning (`utils/homeContext.ts`, `utils/naturalLanguageTask.ts`, `constants/studyTemplates.ts`, `components/capture/QuickCaptureSheet.tsx`, `components/home/DashboardEditSheet.tsx`, `utils/focusRecommendations.ts`, `components/timer/ZenModeOverlay.tsx`, `utils/smartSchedule.ts`, `components/learning/DailyTimelineView.tsx`, `utils/flashcardImportExport.ts`, `stores/settingsStore.ts`)**:
  - **Changes:** Implemented rule-based context-aware Home banner (`active_focus`, `offline`, `before_exam`, `morning`, `evening`, `afternoon`), `DashboardEditSheet` (reorder/hide widgets, compact/comfortable density, hero stat picker, pinned subjects), `QuickCaptureSheet` with local natural-language task parsing and 8 smart templates + personal template saving + duplicate prevention; added `ZenModeOverlay` (5 ambient backgrounds) + post-session task completion & quick follow-ups in `ReflectionModal`; generated 6 local 23 KB `.wav` ambient loops (`assets/audio/*.wav`) with Web Audio fade-in/out & preview playback; added `DailyTimelineView` (time blocking, overlap warnings, `-30m`/`+30m`, unscheduled inbox, `Smart plan` schedule preview) in Planner Day view, long-press date task creation, and validated Flashcards CSV/TSV/JSON import/export + connected exam material chips.
- **Phase 5–7 — Social Controls, Android Shortcuts, i18n & Feature Flags (`app/(tabs)/community.tsx`, `components/community/FeedView.tsx`, `FocusWorldGlobe.tsx`, `plugins/withDigitalWellbeing.js`, `utils/deviceNotifications.ts`, `utils/i18n.ts`, `constants/featureFlags.ts`)**:
  - **Changes:** Added configurable Community browsing limit reminder, mute-with-undo & share actions and `44dp+` touch targets in `FeedView`; added pinch-to-zoom and background `AppState` pause in `FocusWorldGlobe`; added Android `shortcuts.xml` (`Start Focus`, `Quick Capture`, `Add Task`, `Open Planner`) in `plugins/withDigitalWellbeing.js`, `focus_active_session` actionable notification category (`Pause`, `Resume`, `Open timer`), `utils/i18n.ts` (`en` + `hi` + locale date/time/number helpers), `constants/featureFlags.ts`, and `tests/intelligentFeatures.test.mjs`.

## Critical Realtime and room lifecycle fix (2026-12-13)

- Root cause: `FocusRoomPanel` constructed channels and registered `postgres_changes` callbacks inside an effect keyed by room-list references/signatures. Supabase returns reusable channel lifecycle state for a topic, so remount, room-array, or retry churn could attempt additional callbacks after an existing channel had subscribed.
- Fix: added `RoomRealtimeManager` and `roomRealtimeManagerInstance` with account/room/purpose keys, one callback registration per channel lifecycle, shared application consumers, deferred last-consumer cleanup, account cleanup, and explicit reconnect replacement.
- `FocusRoomPanel` now subscribes through the manager instead of directly creating/removing channels.
- Room creation now requires a saved `.select().single()` row instead of treating insert success without validating the database response.
- Added 3 dedicated lifecycle regressions covering shared consumers, rapid remount replacement, and account/room isolation.
- Verified by unit tests (`49/49`), TypeScript, ESLint, Android export, Web export, and browser navigation between Focus and Focus World. Live Supabase RLS and native Android remain externally blocked.

## Room discovery and Focus World completion (2026-12-13)

- Added editable room country/city fields and profile-region preload to `FocusRoomPanel`.
- Successful room inserts now update My Rooms immediately before authoritative reload completes.
- Added `FocusWorldMap` as a lightweight 2D equirectangular SVG view with pan/pinch support and a privacy-safe marker legend.
- Added `Map` to the authoritative `Globe | Map | Regions | Rooms` mode selector.
- Added `20261213000100_phase2_room_visibility.sql` to exclude private/friends/group rooms from public counters and add discovery indexes.
- Verified static implementation with TypeScript, ESLint, unit tests, Android/Web exports, and mobile browser switching.
- Live room, regional data, migration deployment, and privacy-RLS runtime verification remain blocked by deployed Supabase/test accounts.

## Local reminders and alarms (2026-12-13)

- Added offline `local_reminders`/`local_reminder_occurrences` SQLite foundation and bounded recurring schedule model.
- Added `utils/reminderEngine.ts` for stable OS identifiers, cancellation, recurrence, SQLite reconciliation and snooze.
- Delegated existing task/exam reminders to the central engine instead of maintaining separate direct Expo scheduling logic.
- Added a custom alarm editor to the canonical Notifications settings sheet with date, time and once/daily/weekdays/weekly recurrence.
- Added the Android `alarms` channel and `snooze_alarm` notification action.
- Added recurrence and overnight quiet-hours unit tests.
- Verified static and export builds. Native exact-alarm permission, reboot recovery and delivery remain Android hardware/build blockers.

## Remote push notification foundation (2026-12-13)

- Added `20261213000200_push_outbox.sql` with owner-RLS push devices and idempotent notification outbox records.
- Social notification inserts now enqueue a server-side outbox event via PostgreSQL trigger.
- Added `utils/pushNotifications.ts` for Expo push-token registration and logout/account-switch deactivation.
- Added `supabase/functions/send-push-notifications` with privileged server delivery, bounded retries and invalid-token handling.
- Live delivery, migration deployment and Edge Function authorization require Supabase CLI credentials and a native test device.

## Sage Flow visual foundation (2026-12-13)

- Added `components/ui/FlowCard.tsx` with theme-aware wave, orbit, contour, horizon, aurora and minimal SVG decorations.
- Redesigned the Home Focus Today hero with an orbit-flow surface and preserved existing focus controls and ring behavior.
- Decorative elements do not intercept touches and respond to reduced-motion settings.
- Verified the mobile hero at 390×844 and exported Android/Web bundles successfully.

## Performance duplicate-request pass (2026-12-13)

- Stabilized `FeedView` loader callback dependencies so first-page updates do not recreate the loader/effect path.
- Added inbox reconciliation in-flight reuse and a 30-second stale window in `messagingStore`, scoped by account, inbox filter and search.
- Cleared inbox reconciliation state on account reset.
- Verified 75/75 tests, 0 TypeScript errors, 0 Expo lint errors, and a successful Android Hermes export.
- Live request tracing, Android startup/frame measurements and live Supabase load tests remain blocked by unavailable hardware/backend deployment access.

## Smart Notifications, Alarms, Focus World, Sage Flow & APK Compilation (2026-12-13)

- **Realtime Crash Resolution (`services/supabase/roomRealtimeManager.ts`, `managedChannel.ts`, `realtimeSync.ts`, `stores/notificationStore.ts`, `FocusRoomPanel.tsx`, `LiveStudySession.tsx`, `app/planner/shared.tsx`)**: Added monotonic channel generations (`:g<seq>`), stale-callback suppression, bounded exponential backoff (`[1500, 4000, 8000]ms`), ref-stabilized `loadRooms`, and account-switch-only cleanup so `cannot add postgres_changes callbacks ... after subscribe()` cannot occur during reconnects, rapid navigation, or Strict Mode double mounts.
- **Room Discovery, Country Normalization & Focus World (`20261213000300_focus_world_rooms_discovery.sql`, `utils/worldGlobeMath.ts`, `repositories/communityRepository.ts`, `FocusWorldGlobe.tsx`, `FocusWorldMap.tsx`, `CommunityStats.tsx`)**: Fixed `get_world_activity` `STABLE` volatility vs `DELETE` bug (`42809`), added `normalize_country_label()` & city coordinates, merged active learner presence with open/active room counts across `3D Earth`, `2D Map` (zoom-aware city clusters), and searchable/sortable `Regions`, plus sanitized server fallback banner.
- **Automatic Productivity Reminders, Study Alarms & Push Pipeline (`utils/reminderSchedule.ts`, `reminderEngine.ts`, `learningNotifications.ts`, `deviceNotifications.ts`, `app/_layout.tsx`, `app/notifications-settings.tsx`, `app/alarm-editor.tsx`, `app/notifications.tsx`, `supabase/functions/send-push-notifications/index.ts`, `20261213000400_push_preferences_and_triggers.sql`)**: Added `WEEKENDS`, leap-year/EOM-clamping `MONTHLY`, and `CUSTOM_DAYS` recurrences; deduplicated snoozes; added `dismiss_alarm` / `mark_task_complete` / `mark_habit_complete` / `start_focus_from_reminder` notification actions; fixed break-skip timer notification cancellation (`stores/timerStore.ts`); built full-screen Alarms & Notifications management + task/exam interval pickers; redesigned `/notifications` with flat divider rows & `All | Social | Study | Reminders` filters; enforced recipient category/quiet-hours/preview-privacy & token-specific receipt invalidation in `send-push-notifications`.
- **Sage Flow (`components/ui/FlowCard.tsx`)**: Upgraded gradient-layered SVG artwork (`wave`, `orbit`, `contour`, `horizon`, `aurora`), `standard`/`hero` radii, `useId()` stability, and applied to Home Focus Hero, Focus World Hero, Flashcards Revision center (`aurora`), Exam prep cards (`contour`), and Profile Study Milestones (`aurora`).
- **Verification (2026-12-13)**:
  - Unit tests (`npm run test`): **63/63 passing** (added `tests/reliabilityAndWidgets.test.mjs`, `tests/notificationsAndWorld.test.mjs`, and expanded `tests/roomRealtime.test.mjs`).
  - TypeScript (`tsc --noEmit`) & ESLint (`expo lint`): **0 errors, 0 warnings**; `expo config --type prebuild`: passed; `expo-doctor`: **19/20** passed (1 minor/patch SDK alignment warning).
  - Exports & Real Native Build: Android bundle `12 MB` (`2,293` modules), Web bundle `9.4 MB` (`1,887` modules), Local Gradle release APK `android/app/build/outputs/apk/release/app-release.apk` (`22 MB`, `arm64-v8a`, `5m 35s`).
  - Mobile web QA (`http://localhost:8085`, `320×640` through `430×932`): **0 console/page errors**, **0 `HEAD ERR_ABORTED`**, **0 Realtime crashes**, 0 horizontal overflow (`360–430px`), verified Light & Dark modes, all 3 Focus World views, `/notifications`, `/notifications-settings`, `/alarm-editor`, and editors.
  - Not verified / Blocked: Android physical hardware (`adb devices` empty) and live remote deployment of migrations `20261213000100`–`20261213000400` + `send-push-notifications`.

## Advanced Messaging, Study Together Redesign, Share Studio & Engagement Upgrade (2026-12-13)

- **Study Together Redesign, Dedicated Active Room & Separate Room Chat (`components/engagement/FocusRoomPanel.tsx`, `app/rooms/create.tsx`, `app/rooms/[id].tsx`, `app/rooms/[id]/chat.tsx`, `utils/roomTimerMath.ts`)**:
  - Replaced the permanently expanded room-creation form with a compact Study Together landing (`+ Create room`, `Join with code` sheet, `Discover | Friends | My rooms` tabs, friends currently studying, scheduled rooms, and compact room cards without exposed invite codes or inline chat).
  - Built full-screen room creation (`/rooms/create`) with labeled Focus/Break duration selectors, Session Type, Capacity, Visibility (`Public`, `Friends`, `Followers`, `Group`, `Invite-only`, `Private`), optional schedule & region, silent study mode, and live Room Preview card.
  - Built dedicated Active Study Room (`/rooms/[id]`) with authoritative server-clock derivation (`deriveRoomClockState` supporting `start`, `pause`, `resume`, `reset_timer`, `skip_break`, `end_session`, `next_session`, `start_break`, host/co-host authorization, personal participant status toggles), participant avatar strip, and separated `Room chat` / `Participants` / `Room info` links.
  - Built full-screen Room Chat (`/rooms/[id]/chat`) with cursor pagination, replies, `@username` mentions, emoji reactions, host pins, and Silent Study mute preservation.
  - Preserved `RoomRealtimeManager` & `subscribeManagedPostgresChannel` lifecycle guarantees (callbacks registered once before `.subscribe()`).
- **Direct & Group Messaging, Inbox, Requests, Presence & Push Notifications (`supabase/migrations/20261213000500_messaging_social_upgrade.sql`, `database/localDb.ts`, `repositories/messagingRepository.ts`, `stores/messagingStore.ts`, `app/messages/index.tsx`, `app/messages/[id].tsx`, `app/privacy.tsx`, `supabase/functions/send-push-notifications/index.ts`, `utils/deviceNotifications.ts`, `app/_layout.tsx`)**:
  - Added additive PostgreSQL messaging schema, storage bucket (`message-attachments`), privacy/blocking/request RPCs (`can_message_user`, `start_or_get_direct_conversation`, `ensure_group_conversation`, `respond_message_request`, `send_conversation_message`, `get_inbox_summaries`), and SQLite offline cache (`local_inbox_conversations`, `local_messages`, `local_message_drafts`, `local_pending_messages`) cleared on sign-out.
  - Built Messaging Inbox (`/messages`) with `All | Unread | Friends | Groups | Requests` filters, pinned-first sorting, draft indicators, online dots, contextual pin/mute/archive/read/unread/clear/block/report actions, and New Message picker.
  - Built full-screen Direct & Group Conversation screen (`/messages/[id]`) with date separators, reply previews, emoji reactions, attachments, delivery states (`sending`, `sent`, `delivered`, `read`, `failed`, `retrying`), ephemeral Realtime Broadcast typing indicators, draft persistence, edit/delete/forward/star/pin actions, and group announcement-only controls.
  - Wired single authoritative `totalUnreadMessages` badge into the `Community` bottom tab icon and `Community` header (`99+`), added `Message` action on eligible public profiles (`/profile/public`) and `Open Group Chat` on `/groups/[id]`, added `Settings → Privacy → Messages` in `/privacy`, and added WhatsApp-style push grouping, lock-screen preview privacy, foreground active-conversation suppression, and `Quick Reply` / `Mark read` / `Mute` actions.
- **Community Feed, Polls, Reactions & Dedicated Comments (`components/community/FeedView.tsx`, `app/community/comments/[postId].tsx`, `app/community/post-editor.tsx`, `components/social/EmojiPickerSheet.tsx`, `components/social/ReactionBar.tsx`)**:
  - Removed permanently expanded inline comments from `FeedView`; added 1-comment preview linking to dedicated full-screen `/community/comments/[postId]` with `Oldest | Latest | Top` sorting, capped reply indentation + `View replies`, optimistic submit, edit/delete/report, and draft recovery.
  - Added lightweight Unicode `EmojiPickerSheet` (Recent, Frequent, Reactions, Study, Smileys, Celebrate, Hands + search), animated `ReactionBar`, student polls (`poll_options`, single-vote enforcement), and fixed author display fallbacks.
- **Share Studio & Student Engagement (`utils/shareCardSvg.ts`, `utils/shareCardExport.ts`, `components/share/ShareCardCanvas.tsx`, `app/share.tsx`, `modules/digital-wellbeing/android/.../DigitalWellbeingModule.kt`, `repositories/engagementRepository.ts`, `app/community/engagement.tsx`)**:
  - Built Share Studio (`/share`) with Sage Flow SVG card templates (`Focus Best`, `Study Streak`, `Weekly Report`, `Room Invite`, `Study Plan`, `Journal`, `Leaderboard`), 4 aspect ratios (`1080×1080`, `1080×1920`, `1080×1350`, `1200×630`), 5 themes, privacy toggles, PNG/JPEG export (Web Canvas + Android native `DigitalWellbeingModule` temp/gallery writer + `expo-sharing`), and deep links.
  - Added collaborative Challenges & Accountability Partners (`/community/engagement`) with non-recursive challenge RLS (`is_challenge_participant`) and supportive encouragement interactions.
- **Latest Verification (2026-12-13)**:
  - `npm run test`: **67 / 67 passing** (`tests/messagingAndRooms.test.mjs` added).
  - `npx tsc --noEmit`: **0 errors**; `EXPO_NO_TELEMETRY=1 npx expo lint`: **0 errors, 0 warnings**.
  - `EXPO_NO_TELEMETRY=1 npx expo export --platform android` (`2,312` modules) & `--platform web` (`1,906` modules, `9.6M` `dist/`): **passed**.
  - Mobile web inspection (`http://localhost:8084` across `320×640`, `360×780`, `390×844`, `412×915`, `430×932`): verified bottom tabs, Community header, Study Together (`+ Create room` / `Join with code` single-line, no error banner), Active Study Room (`/rooms/[id]`), Room Creation, Messages Inbox, Share Studio templates (`Study Streak` & `Room Invite`), Privacy & Safety, Notifications, and Engagement with **0 console errors** and **0 horizontal overflow**.
  - Not verified / Blocked: Native Kotlin compilation / Android device runtime (no JDK or `adb` device in environment) and live remote deployment of `20261213000500_messaging_social_upgrade.sql` + updated `send-push-notifications`.

## Android Digital Wellbeing, Accessibility & Native App Blocker Fixes (2026-12-13)

- **Native Android Configuration & Least-Privilege Service (`plugins/withDigitalWellbeing.js`, `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/res/values/digital_wellbeing_strings.xml`, `android/app/src/main/res/xml/digital_wellbeing_accessibility_service.xml`)**:
  - Fixed `plugins/withDigitalWellbeing.js` setting `android:exported="false"` on `FocusRestrictionAccessibilityService` (which broke EAS prebuild service binding) to `android:exported="true"` and `android:enabled="true"`, and synced `android/` manifest, `digital_wellbeing_strings.xml` (`7ask App Restrictions` branding), and `digital_wellbeing_accessibility_service.xml` (`typeWindowStateChanged`, `canRetrieveWindowContent="false"`, `flagDefault`).
- **Native Restriction Engine, Performance & Lifecycle (`FocusRestrictionAccessibilityService.kt`, `DigitalWellbeingModule.kt`, `FocusBootReceiver.kt`, `modules/digital-wellbeing/index.ts`)**:
  - Replaced per-event JSON parsing with an in-memory `CachedRules` snapshot invalidated via `OnSharedPreferenceChangeListener`, added 15s `UsageEvents` caching with midnight-rollover handling, and added 1,500ms per-package block debouncing to prevent redirect loops.
  - Replaced stale `SharedPreferences` `accessibility_connected` boolean with live in-process `FocusRestrictionAccessibilityService.isServiceConnected` + exact `ComponentName` verification.
  - Added Samsung One UI / essential system/emergency package exclusions (`ESSENTIAL_PACKAGES`), `getInstalledApps` icon disk caching (`cacheDir/app_icons/`), `getMostUsedApps(days)`, `setTemporaryException`, `emergencyExitFocus`, `consumePendingBlockedFeedback`, and `openSettingsWithFallbacks` for all Android settings intents.
  - Updated `FocusBootReceiver.kt` to reconcile expired `strict_focus_until`, `detox_until`, `temporary_blocks_json`, and `temporary_exceptions_json` on boot, package replace, and time/timezone changes.
- **Restricted-Settings Recovery, Permission Health UI, Onboarding & Blocking Feedback (`components/wellbeing/RestrictedSettingsSheet.tsx`, `components/wellbeing/BlockedFeedbackModal.tsx`, `components/wellbeing/WellbeingCenterPanel.tsx`, `app/_layout.tsx`, `app/(onboarding)/index.tsx`, `utils/digitalWellbeing.ts`)**:
  - Added dedicated `RestrictedSettingsSheet` with the 9-step Samsung/Android manual recovery guide and 5 required actions (`Open App Info`, `Open Accessibility Settings`, `Check Permission Again`, `View/Hide Setup Instructions`, `Continue Without App Blocking`).
  - Updated Permission Health UI with purpose descriptions and honest status derivation (`deriveDistractionShieldStatus`), app icon rendering, real usage-unavailable vs 0m states, 5-step Digital Wellbeing onboarding, and Midnight Sage `BlockedFeedbackModal` with `Return to Focus`, `Allow 5 min exception`, and `End active Focus / Detox`.
- **Verification (2026-12-13)**:
  - `npm run test`: **81 / 81 passing** (added `tests/digitalWellbeing.test.mjs` covering permission status, essential package exclusions, temporary exceptions, consent revocation, overnight schedule rollover, and overlapping rules).
  - `npx tsc --noEmit`: **0 errors**; `EXPO_NO_TELEMETRY=1 npx expo lint` on all modified Wellbeing/Plugin/Layout/Onboarding files: **0 errors, 0 warnings**; `EXPO_NO_TELEMETRY=1 npx expo export --platform android`: **passed** (`2,340` modules).
  - **Not verified**: Physical Samsung Android device runtime, Kotlin compilation (no local JDK/`adb`), and EAS cloud APK rebuild.
