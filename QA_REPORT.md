# 7ask — QA & Verification Report (`QA_REPORT.md`)

**Date:** 2026-12-13  
**Workspace:** `/Users/zarvis/Downloads/projects/task`

---

## Verification Summary (Strictly Separated per `AGENTS.md`)

### 1. Verified by static inspection / unit tests / build compilation

- **TypeScript (`npx tsc --noEmit`)**: Passed with **0 errors** across all routes, components, stores, repositories, utilities, and custom primitives (`app/`, `components/`, `stores/`, `repositories/`, `utils/`, `theme/`, `constants/`).
- **ESLint (`EXPO_NO_TELEMETRY=1 npx expo lint`)**: Passed with **0 errors and 0 warnings** (including React Compiler hook & purity checks).
- **Unit & Regression Tests (`npm run test` — `node --test tests/*.test.mjs`)**: **63 / 63 passing** across 11 suites:
  - `tests/dateUtils.test.mjs` — local calendar keys and sequences.
  - `tests/examPlanner.test.mjs` — `buildExamBackwardPlan` topic scheduling & warnings.
  - `tests/guestProgress.test.mjs` — guest import deduplication & idempotency.
  - `tests/insightsAndSettings.test.mjs` — productivity score, Focus DNA unlocks, habits, CSV/HTML escaping, quiet-hours deferral.
  - `tests/intelligentFeatures.test.mjs` — natural-language tasks, Smart Schedule, flashcard import/export, Home context, focus recommendations, i18n, observability.
  - `tests/notificationsAndWorld.test.mjs` — monthly leap-year & short-month clamping (`Jan 31 -> Feb 28/29 -> Mar 31`), `WEEKENDS` & `CUSTOM_DAYS` stepping, task/exam reminder offset pruning, `normalizeCountryName`, and `getCityCoords`.
  - `tests/offlineSyncAndRollover.test.mjs` — local midnight bounds across UTC+5:30.
  - `tests/persistentDatabase.test.mjs` — SQLite mutex & failure propagation.
  - `tests/productivityReports.test.mjs` — range totals, XP levels, pause/resume math, reminders, restriction schedules.
  - `tests/reliabilityAndWidgets.test.mjs` — Android widget payload clamping, platform gating, evening task grammar, per-account/scope `draftStorage`, `en`/`hi` parity, remote observability consent & PII redaction.
  - `tests/reminderSchedule.test.mjs` — daily/weekly/weekday step math and overnight quiet hours.
  - `tests/roomRealtime.test.mjs` — `RoomRealtimeManager` shared consumers, rapid remount race safety, account isolation, simulated `@supabase/realtime-js` async `removeChannel` reconnect race, and bounded backoff retry/cancellation.
  - `tests/socialFeatures.test.mjs` — username normalization/validation, globe projection, overnight quiet windows, query cache isolation, planner rollups.
  - `tests/spacedRepetition.test.mjs` — SM-2 ratings and mastery math.
- **Expo Prebuild Config (`EXPO_NO_TELEMETRY=1 npx expo config --type prebuild`)**: **Passed** (`PREBUILD_OK`).
- **Expo Doctor (`EXPO_NO_TELEMETRY=1 npx expo-doctor`)**: **19 / 20 checks passed** (1 warning: SDK 58 minor/patch version alignment on `expo`, `expo-router`, `react-native-screens`, `@expo/metro-runtime`).
- **Android Production Bundle (`EXPO_NO_TELEMETRY=1 npx expo export --platform android`)**: **Passed** (`2,293` modules, Hermes `.hbc` `7.7 MB`, `12 MB` total `dist/`).
- **Web Production Bundle (`EXPO_NO_TELEMETRY=1 npx expo export --platform web`)**: **Passed** (`1,887` modules, `9.4 MB` total `dist/`).
- **Real Local Android Release APK (`./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a --no-daemon`)**: **BUILD SUCCESSFUL** in `5m 35s` (`998` tasks: `255` executed, `743` up-to-date), producing `android/app/build/outputs/apk/release/app-release.apk` (`22 MB`), compiling Kotlin native modules (`DigitalWellbeingModule.kt`, `FocusRestrictionAccessibilityService.kt`, `FocusBootReceiver.kt`, `SevenAskWidgets.kt`), Android manifest widget receivers, and `shortcuts.xml`.

### 2. Verified on web only

- **Mobile-viewport browser inspection (`http://localhost:8085` across `320×640`, `360×780`, `390×844`, `412×915`, `430×932`)**:
  - **0 console errors**, **0 uncaught `pageerror`s**, **0 `HEAD /` `ERR_ABORTED`** requests, **0 `cannot add postgres_changes callbacks ... after subscribe()`** crashes across 3 repeated `/timer` ↔ `/community/world` navigation cycles.
  - **0 horizontal overflow (`scrollWidth <= innerWidth`)** across `360×780`, `390×844`, `412×915`, and `430×932` on Home, Focus/Rooms, Focus World, Notifications, Notifications Settings, Alarm Editor, Exam Editor, Learn/Flashcards, Planner, and Profile (at `320×640`, bottom navigation tabs including `"Community"` fit cleanly without ellipsis clipping).
  - **Focus World (`390×844`)**: Diagnosed why the 2 live public rooms (`"mn"` with legacy `country: "Indian", city: "Kanpur"` and `"ed me"` Global) were hidden when remote `get_world_activity()` failed with HTTP `400` (`"DELETE is not allowed in a non-volatile function"`). Fixed the SQL function in `supabase/migrations/20261213000300_focus_world_rooms_discovery.sql`, added resilient live room/country aggregation in `repositories/communityRepository.ts` (`getCommunityWorldActivity` + alias-aware `getCountryStudyDetails`), added `"Kanpur"` & `getCountryAliases` in `utils/worldGlobeMath.ts`, added accessible marker hit-targets/country chips + inline `"Open & active study rooms"` across `FocusWorldGlobe.tsx`, `FocusWorldMap.tsx`, and `CommunityStats.tsx`, eliminated `onStartShouldSetResponder` SVG DOM console errors, and fixed web online state evaluation in `connectivityService.ts`. Verified live on `http://localhost:8085/community/world`, `/timer?view=rooms`, and `/` with **0 console errors**, **0 `pageerror`s**, **0 `HEAD /` `ERR_ABORTED`**, `2 Open rooms` / `1 Countries` (`India`), `Kanpur, India`, `"ed me"` + `"mn"`, and `India` BottomSheet listing `"mn"`.
  - **Notifications & Alarms (`390×844`, `360×780`, `412×915`)**: Verified `/notifications` flat row inbox & `All | Social | Study | Reminders` filters, `/notifications-settings` control center, `/alarm-editor` custom weekday/monthly recurrence & sound/snooze editor, `/planner/task-editor` date-triggered reminder offsets, and `/exams/editor` countdown interval chips.
  - **Sage Flow & Themes (`390×844` Dark & Light, `412×915`)**: Verified Midnight Sage Dark & Light mode switching across Home hero (`orbit`), Flashcards Revision center (`aurora`), Profile Study Milestones (`aurora`), and Focus World hero (`contour`).

### 3. Verified on Android device / emulator

- **None verified on live hardware** (`adb devices` reports `List of devices attached` empty; no physical Android device or emulator connected).

### 4. Not verified (External configuration / hardware / deployment required)

- **Supabase remote migration deployment & multi-account RLS**: `supabase` and `deno` CLIs are not installed locally. Pending deployment of `20261213000100`–`20261213000400` SQL migrations (specifically `20261213000300_focus_world_rooms_discovery.sql` fixing `get_world_activity` volatility + open-room country/city rollups, and `20261213000400_push_preferences_and_triggers.sql`) and `send-push-notifications` Edge Function, plus two-account RLS/Realtime/room-join testing and Expo Push token delivery.
- **Physical Android runtime**: Native alarm delivery under Doze/exact-alarm limits, reboot recovery (`FocusBootReceiver`), snooze/dismiss notification actions, App Blocker (`UsageStatsManager` / `AccessibilityService`), launcher `shortcuts.xml`, and home-screen `AppWidget` rendering on a real device/emulator.
- **Google Play Billing / RevenueCat**: Store product IDs and `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` remain unconfigured.
