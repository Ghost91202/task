# 7ask — Phase 0 Full Application Audit

**Date:** 2026-12-12  
**Scope:** Full read-only codebase, architecture, static verification, and partial mobile-web (`360×780`) runtime audit prior to Phase 1. No application source code was modified during Phase 0.  
**Confirmed baseline stack:** Expo `~58.0.23`, React Native `0.88.1`, Expo Router, SQLite (`expo-sqlite` local-first), Zustand, Reanimated, Supabase (Postgres + Auth + Realtime), custom Kotlin `modules/digital-wellbeing`.

---

## 1. Verification Status & Honesty Split

- **Verified by static inspection & CLI checks:**
  - `npm run test`: **33 / 33 passed** (`node --test tests/*.test.mjs`).
  - `npx tsc --noEmit`: **0 errors**.
  - `EXPO_NO_TELEMETRY=1 npx expo lint`: **0 errors, 0 warnings**.
  - Contrast math on `theme/colors.ts` (computed directly via script).
  - Full source inspection across routes (`app/**`), stores (`stores/**`), SQLite (`database/localDb.ts`), sync (`services/**`), native Kotlin (`modules/digital-wellbeing/**`), and Postgres migrations (`supabase/migrations/**`).
- **Verified on web only (`http://localhost:8084` at `360×780`, Light mode & Large font scale):**
  - Onboarding flow (steps 1–6), Guest Mode entry, `/login`, `/register`, `/forgot-password`, Home (`/`), Focus (`/timer?view=timer`, `?view=wellbeing`, `?view=rooms`), Learn (`/subjects` across Cards, Exams, Journal, Planner Day/Week/Month/Year), Community (`Leaderboards`, `Focus World` Globe & Region List), Profile (`/settings`), Settings (`/preferences` + Theme & Layout Studio), and `/insights`.
  - *Note:* The interactive browser audit was paused/stopped when the user took over the browser tab on Community Focus World (`Explore` feed & `Study Rooms` live render + direct signed-in `@username` profile test on web were interrupted at that point; those remaining interactive checks were supplemented via direct source code inspection below).
- **Verified on Android device / emulator:** **None.** Neither `adb` nor Android SDK is available in this environment, and Google Play Billing / AccessibilityService / UsageStats / FocusBootReceiver / battery-optimization behavior on OEM ROMs (Xiaomi, Oppo, Vivo) cannot be proved on web or Expo Go.
- **Not verified:** Real Android APK build/install, live Supabase edge functions/CLI push (`supabase` / `deno` not installed), Play Billing checkout, email confirmation deep-link click, and OS-level fontScale `1.3x` inside Android `DisplayMetrics` (web preview only tested 7ask's built-in `Large` text size preset `1.18x`).

---

## 2. Executive Severity Summary

| Severity | Count | Key Themes |
|---|---:|---|
| **Blocker** | 5 | Android native module behavior unverified on hardware; reboot breaks scheduled focus/reminder alarms & active focus timer notification; ambient audio URL fails on web (`ERR_BLOCKED_BY_ORB`); `@username` setup can be skipped even for social/leaderboard accounts; missing guest migration for `local_long_term_goals`. |
| **High** | 14 | Profile vs Leaderboard minute rounding mismatch; `/settings` URL on Profile tab; duplicate Leaderboard row; unconfirmed deletes (goals, posts, tasks); incomplete Planner Week strip/title & ISO dates; Community tabs overflow (`Focus World` clipped); timer `handleAppStateChange` ignores stopwatch & timer UI/UX crowding; mixed break settings; raw Markdown in Journal preview; broken/fake-looking 3D Globe geometry; Flashcards misleading empty state; Branding mismatches (`Focus`, `Task`, `Focus Free`). |
| **Medium** | 12 | Search bar touching Profile card in Settings; Developer jargon in Settings/Membership; Naming inconsistencies; Task card 5-icon squeeze; Year grid uneven margin & `"Open"`; Sound chip emoji spacing; Locked badge contrast (`opacity: 0.65`) & missing progress text; Web orange focus outline on chips; Home & Insights high density; `/register` missing back button & inconsistent username input fill; grammatical bugs (`1 tasks remaining`). |
| **Low** | 4 | Biome/font-scale gap (`Large` = `1.18x` vs Android `1.3x` system scale + `tabBarAllowFontScaling: false`); `document.title` hardcoded to `Focus`; `app.json` name `"Task"`; `HEAD http://localhost:8084/` aborted connectivity probe noise in browser console. |

---

## 3. Master Bug Matrix (Phase 1 Spec #1–#22 Verification)

| # | Area | Severity | Root Cause & Exact Code Evidence | Verification Basis |
|---|---|---|---|---|
| **1** | **Profile vs Leaderboard minutes** | **High** | Two bugs stack: (a) `app/(tabs)/settings.tsx:308` computes hours via `Math.round(totalFocusMinutes / 60)` instead of `Math.floor` (e.g., 45m renders as `1h 45m`!), while `statsRepository.ts` sums all sessions >= 60s via `Math.round(total / 60)`; (b) Postgres `get_leaderboard` (`supabase/migrations/20261209000900_profile_discovery_and_rankings.sql:351-367`) uses `ROUND(total_secs / 60.0)` over capped/non-overlapping `date_trunc('week', now())` sessions >= 1s (showing `2 min` for `"Karan Sharma"` while local unsynced/different rounding can show `1 min`). | Code + Web screenshot (`Community` leaderboard `#1 Karan Sharma 2 min`) |
| **2** | **Web URL says `/settings` on Profile** | **High** | Profile tab screen file is named `app/(tabs)/settings.tsx`, so navigating to the Profile tab changes the browser URL to `http://localhost:8084/settings` while the UI header reads `Profile`. Config screen had to use `app/preferences.tsx` (`/preferences`). | Web (observed `/settings` on Profile) + Code |
| **3** | **Community author `@student` / `@user`** | **High** | `components/community/CommunityStats.tsx:291`, `FeedView.tsx`, and `app/social/connections.tsx:94` fall back to `@${username || 'student'}` or `@${username || 'user'}`. Although `app/(auth)/register.tsx` requires username during sign-up, `app/(auth)/username-setup.tsx:70` lets legacy/OAuth users tap **"Skip for Now"**, leaving `profiles.username` null. | Code + Web (`/settings` + Leaderboard) |
| **4** | **Planner Week title & Sat/Sun clipping** | **High** | `components/learning/LearnHub.tsx:866` displays ``Week of ${selectedAgendaDate}`` (`"Week of 12 Dec"`) instead of week span `"7–13 Dec"`. `agendaRow` (`LearnHub.tsx:966`) renders horizontal `agendaDay` tiles whose combined width exceeds `360px`, clipping Saturday/Sunday off-screen until scrolled. | Code + Web (`step_64_shot_2` showing `Week of 12 Dec` and Fri/Sat cutoff) |
| **5** | **Journal raw Markdown preview** | **High** | `components/learning/LearnHub.tsx:1442` renders raw `{note.content}` (`#`, `##`, `**`) verbatim inside the Journal list preview instead of stripping Markdown syntax. | Code (`LearnHub.tsx:1442`) + Web editor confirmation |
| **6** | **Location `"Kanpur , Indian"`** | **Medium** | `app/profile/edit.tsx` uses free-text `city` and `country` inputs without trimming around commas or providing a curated country picker, allowing malformed values like `"Indian"` or extra whitespace. (Render joins `[city, country].filter(Boolean).join(', ')` at `app/(tabs)/settings.tsx:212`, so raw whitespace inside `city`/`country` causes `"Kanpur , Indian"`). | Code inspection |
| **7** | **Following `0` vs Friends `1`** | **Medium** | `socialProfileRepository.getConnectionsOverview` treats asymmetric follows (`user_follows`) and mutual friendships (`friendships` / `friend_requests`) as unrelated tables with no UI explanation (`Followers`, `Following`, `Friends`), confusing users who accept a friend without an automatic follow relationship. | Code inspection (`socialProfileRepository.ts`, `settings.tsx:227-250`) |
| **8** | **Leaderboard duplicate user row** | **High** | `components/community/CommunityStats.tsx:246-300` renders `orderedPodium` (ranks #1–#3) AND then immediately maps ALL `rows` again starting from `#1`. Observed live on web (`#1 Karan Sharma 2 min` in podium card + `#1 Karan Sharma @mmmma · Level 1 2 min` directly underneath). Also lacks a separate pinned "Your Rank" bar when outside visible rows. | Web (`step_96_shot_2`) + Code |
| **9** | **Settings Search box touches Profile card** | **Medium** | `app/preferences.tsx:398-406`: `<SearchInput>` has no `marginBottom` and `styles.profileCard` has no `marginTop` (`only marginBottom: Spacing.xl`), causing `0px` vertical separation between the filter box and the Guest Scholar card on `360×780`. | Web observation (`step 44`) + Code (`preferences.tsx:398-406, 1134`) |
| **10** | **Task card 5 icons squeeze title** | **Medium** | `components/learning/LearnHub.tsx:1083-1135`: each incomplete parent task renders 5 inline horizontal action buttons (`Play`, `Edit`, `Add Subtask`, `Reschedule Calendar`, `Delete`) next to the title flex column, leaving very narrow line widths on `360dp` screens for longer titles. | Web HUD (`e183` + 5 buttons) + Code |
| **11** | **Planner Year uneven margin & `"Open"`** | **Medium** | `components/learning/YearlyGoalsPanel.tsx:138, 288-290`: `monthCard` uses `width: '31.5%'` in a `flexWrap: 'wrap'` row with `gap: Spacing.xs` (`4px`), leaving uneven trailing right margin on `360dp`. Empty months display `"Open"` instead of `"No tasks"`. | Web (`step 64` Year view HUD) + Code |
| **12** | **Sound chips emoji touches label** | **Medium** | `app/preferences.tsx:614-618` and `constants/focusModes.ts:85-92` concatenate emoji directly in string `label={`${sound.icon} ${sound.name}`}` inside `<Chip>` instead of passing an `icon` node with controlled spacing or using a single consistent Ionicons icon set. | Web (`step 45` text) + Code |
| **13** | **Community tabs cut off without scroll cue** | **High** | `app/(tabs)/community.tsx`: horizontal `ScrollView` renders `Explore | Following | Groups | Leaderboards | Focus World`. At `360dp`, `"Focus World"` is visibly clipped right through the word (`"Focus V..."`) with no scroll arrow or fade cue. | Web (`step_96_shot_2` screenshot) + Code |
| **14** | **Break settings mixed in one chip group** | **High** | `app/preferences.tsx:537-567`: one section heading `"Break Lengths & Long Break Interval"` mixes `Short 5m`, `Short 10m`, `Long 15m`, `Long 20m`, `Long 30m` together in one `chipWrap` row above `Long break every 3/4/5 cycles` without three distinct labeled controls. | Web (`step_45_shot_1` screenshot) + Code |
| **15** | **Focus World `"3D Globe"` flat / unrecognizable** | **High** | `components/community/FocusWorldGlobe.tsx` draws rough polygon approximations (`CONTINENT_RINGS` in `utils/worldGlobeMath.ts`) projected onto SVG `Polygon`s that wrap awkwardly around the horizon clamp and look unrecognizable as real geography; additionally requires continuous 60ms interval timer re-renders when not paused. | Code (`FocusWorldGlobe.tsx:58-100`) + Web (`step 96` loaded globe card with empty state) |
| **16** | **Flashcards empty state contradiction** | **High** | `components/learning/LearnHub.tsx:1180-1187, 1250`: when 0 flashcards exist, `reviewQueue.length === 0` renders `"You're up to date"` and immediately below shows heading `"Manage flashcards (0)"` even with 0 cards. | Web (`step 18` Learn Cards) + Code |
| **17** | **Raw ISO dates exposed (`2026-12-12`)** | **High** | `app/(tabs)/index.tsx` (`Next study task` -> `"Due 2026-12-12"`), `LearnHub.tsx:1096` (`Due ${dateKey(...)}`), `LearnHub.tsx:1315` (`exam_date.slice(0, 10)`), and `LearnHub.tsx:1444` (`note.entry_date ?? note.created_at.slice(0, 10)`) show raw ISO `YYYY-MM-DD` strings instead of human dates (`"Sat, 12 Dec"`, `"Overdue since Wed"`). Also observed `"1 tasks remaining"` grammar bug (`LearnHub.tsx`). | Web (`step_96_shot_1`, `step_64_shot_2`) + Code |
| **18** | **Branding says `"Focus"` / `"Task"` / `"Focus Free"`** | **High** | `app/_layout.tsx:38` sets `document.title = 'Focus — Study & Digital Wellbeing'`; `app.json:3` sets `"name": "Task"` and `"scheme": "focus"`; `constants/entitlements.ts:14, 27` name plans `'Focus Free'` and `'Focus Plus'`; `app/(onboarding)/index.tsx:187` asks `"What brings you to Focus?"`; `app/(auth)/register.tsx:102` says `"Welcome to Focus!"`; `app/preferences.tsx:1027,1059` Privacy/Terms say `"Focus"`. | Web (`document.title`, `Settings`, `Onboarding`) + Code |
| **19** | **Settings & Membership jargon** | **Medium** | `app/preferences.tsx:417, 685, 788, 798` & `1092`: exposes `"local SQLite storage"`, `"Compare Free and Plus entitlements or check Play Billing status"`, `"Clears in-memory feed & profile cache without touching local SQLite study logs"`, `"Offline-first React Native & Expo"`, and `"Reanimated, Zustand, and Supabase"`. | Web (`step 45` text) + Code |
| **20** | **Naming inconsistencies** | **Medium** | Same actions/features use competing names: `"New Journal Entry"` (`app/(tabs)/settings.tsx:434` & `app/journal/editor.tsx:165`) vs `"Write note"` (`LearnHub.tsx:1417`) vs `"Write a note"` (`LearnHub.tsx:1428`); `"Collaborative Study Plans"` (`settings.tsx:468`) vs `"Shared plans"`; `"Following"` in both Community feed filter and Profile connections. | Code inspection |
| **21** | **Missing Delete confirmation / Undo** | **High** | Deleting a goal in `components/learning/YearlyGoalsPanel.tsx:260-262`, deleting a Community post in `components/community/FeedView.tsx:291-295`, and deleting a Planner task in `components/learning/LearnHub.tsx:1133` execute immediately on single icon tap with NO confirmation dialog or Undo toast. (Exam & Flashcard & Journal deletes in `LearnHub` DO show `Alert.alert`). | Code inspection |
| **22** | **Web orange focus outline on chips** | **Medium** | On RN Web, keyboard `Tab` focus draws the browser default bright orange/amber outline on `<Chip>` (`step_64_shot_2` around `"Sort: Due Date"`). `Chip.tsx` lacks `:focus-visible` Midnight Sage focus styling. | Web (`step_64_shot_2` screenshot) + Code |

---

## 4. Deep Audit of Previously Unreviewed Flows

### A. Home (`app/(tabs)/index.tsx`)
- **What works (verified on web):**
  - Displays greeting, date, streak pill, `TODAY'S FOCUS`, goal progress ring, `Start focus` button, 4 quick shortcuts (`Flashcards`, `Focus rooms`, `Agenda`, `Habits`), `Next study task`, `Habits & Goals`, `Subjects`, `Weekly Activity`, `Today's Sessions`.
  - Tap count to start focus: **1 tap** (`Start focus` starts timer immediately and routes to `/timer?view=timer`).
- **Issues found:**
  - **High — Density & focus overload:** Home renders 7 stacked sections/cards plus quick-tile chrome; on `360×780`, Habits, Subjects, Weekly Activity, and Today's Sessions push far below the fold.
  - **Medium — Raw ISO date (`Due 2026-12-12`)** in `Next study task` card.
  - **Medium — No notifications bell in Home header:** Community & Profile have notification bell icons; Home lacks direct bell access (Phase 2 target places notifications bell on Today header).
  - **Low — `Start focus` starts session even before picking subject/task intentionally if auto-selecting `subjects[0]`**, and fails silently if `userId` edge state occurs.

### B. Focus (`app/(tabs)/timer.tsx` & `stores/timerStore.ts`)
- **What works (verified on web):**
  - Mode selector (`Offline focus | Wellbeing | Online study`), Pomodoro/Countdown/Stopwatch/Deep Work/Custom modes, Start/Pause/Reset/End Early/+5m/+10m controls, subject & task selectors, break presets (`5m/10m/15m`), reflection modal.
- **Issues found:**
  - **Blocker — Web ambient audio playback fails (`ERR_BLOCKED_BY_ORB`):** Clicking `"Ambient sound"` on web triggers `GET https://actions.google.com/sounds/v1/weather/rain_heavy.ogg -> ERROR (net::ERR_BLOCKED_BY_ORB)` in Chromium because of cross-origin resource blocking (not bundled locally or CORS-enabled).
  - **High — Preset chip horizontal strip clips cleanly without affordance** at `360px` (`"Deep Work 90m"` / `"Countdown 30m"` cut off on edges in `step_6_shot_1`).
  - **Medium — Wellbeing / Online study guest/web states:** Wellbeing gracefully displays Android Build fallback on web; Online Study prompts Sign In for guests, which navigates cleanly to `/login`.
  - **Medium — Background `handleAppStateChange` omission (`stores/timerStore.ts:793-807`):** When returning from background in **Stopwatch** mode (`mode === 'stopwatch'`), `durationSeconds` is `0`, so `remaining = Math.max(0, 0 - elapsed) === 0`, which triggers `get().tick()`, which only updates `elapsedSeconds` — okay for foreground return, *except* stopwatch also loses active protection if `strictFocusUntil` hits its arbitrary 2h ceiling (`timerStore.ts:287`).

### C. Insights (`app/insights.tsx`)
- **What works (verified on web Light + Large font):**
  - Zero-state messaging avoids fake data: Productivity Score explains inactive metrics cleanly (`—` instead of fake numbers), Focus DNA clearly states `Log 8 more session(s) and 180 more focus minute(s)`, CSV/JSON/PDF export buttons and `30-Day Activity Heatmap` render cleanly without overlap at `360×780` with `Large` font.
- **Issues found:**
  - **Medium — Long scroll & redundant surfaces:** 11+ cards stacked vertically on `/insights`; `Weekly productivity` sits right next to `Performance overview`, `Focus DNA`, `Period comparison`, `Rewards & challenges`, `Weekly Study Pattern`, `Subject Distribution`, and `30-Day Activity Heatmap`. `Achievements`/`Milestones` tab overlaps with Profile `Badges` tab.
  - **Medium — Timezone window in Insights report (`app/insights.tsx:163-167, 238-242`):** `reportStartTime` and `reportChartData` align boundaries with `setUTCHours(0,0,0,0)` and `toISOString().slice(0,10)`, whereas `completedFocusSessions` uses `toLocalDateKey` — can create an off-by-one day shift near midnight in non-UTC timezones (such as IST UTC+5:30).

### D. Sign-Up, Auth & Onboarding (`app/(auth)/*`, `app/(onboarding)/index.tsx`)
- **What works (verified on web):**
  - 6-step onboarding flow (`Welcome`, `Goal`, `Daily Target`, `Cadence`, `Theme & Alerts`, `Ready / Continue`) completes into Guest mode (`/`).
  - `/login` validates empty fields, navigates cleanly to `/register`, `/forgot-password`, and `Continue as Guest`.
  - `/register` collects `Name`, `Username`, `Email`, `Password` with show/hide toggle and alerts on missing fields.
- **Issues found:**
  - **Blocker — Missing Google Sign-In:** Despite Part E spec requirements, Google Sign-In is absent from `/login` and `/register` (only Email/Password + Guest).
  - **High — Skippable `@username` (`app/(auth)/username-setup.tsx:70`):** Users can tap `"Skip for Now"`, allowing authenticated accounts with `username = null`, directly causing `@student` / `@user` fallback strings across Community.
  - **Medium — No Back button on `/register` & inconsistent input styling:** `/forgot-password` has `← Back to Login`, while `/register` has no header back button (only bottom `"Sign In"` text link). `UsernameInput` background color differs visibly from `NAME`/`EMAIL`/`PASSWORD` fields (`step_13_media_0`).
  - **Medium — Web `window.confirm` / `window.alert` fallback (`utils/appAlert.ts`):** Uses blocking browser `alert()` / `confirm()` popups rather than in-app `<Dialog>` modals.
  - **Low — Onboarding screen prompt copy uses `"Focus"` instead of `"7ask"`** (`"What brings you to Focus?"`).

---

## 5. Timer Lifecycle Accuracy (Background, Locked, Killed, Rebooted)

| State | Code Behavior (`stores/timerStore.ts`, `modules/digital-wellbeing/`) | Audit Finding / Severity |
|---|---|---|
| **Backgrounded / Screen Locked** | Uses `startTimestamp = Date.now()` (`sessionStartedAt` + `accumulatedSeconds`) and `AppState` `'change'` listener (`timerStore.ts:865`). Schedules local `expo-notifications` alert for `durationSeconds`. | **Medium:** Relies on `Date.now()` (wall clock) rather than monotonic uptime (`SystemClock.elapsedRealtime()`). If the user or OS adjusts wall clock during a session, elapsed duration can skew or jump backward (guarded only by clamping `>= 0`). |
| **App Process Killed** | `storage.saveTimerState()` persists `startTimestamp`, `durationSeconds`, `accumulatedSeconds`, `status`, `sessionId` locally. On relaunch, `app/_layout.tsx:101` runs `initTimer(activeUserId)`, recomputing elapsed time from `startTimestamp`; if `trueRemaining === 0`, immediately invokes `tick()` to complete & record the session. | **High:** Because completion runs only when the user *reopens* the app after kill, if the timer finished 3 hours earlier while killed, `end_time` in `sessionData` (`timerStore.ts:717`) is set to `new Date()` (the *reopen* time) instead of `sessionStartedAt + plannedDuration`, inflating `end_time` and potentially shifting the completed session into the wrong calendar day or breaking leaderboard overlap validation (`duration_seconds <= extract(epoch from end_time - start_time) + 2`)! |
| **Device Rebooted** | `FocusBootReceiver.kt` listens for `BOOT_COMPLETED`, `MY_PACKAGE_REPLACED`, `TIME_CHANGED`, `TIMEZONE_CHANGED`. It clears expired `strict_focus_until` and `detox_until` in `SharedPreferences` and leaves schedules/limits intact for `FocusRestrictionAccessibilityService`. | **Blocker:** Android cancels all scheduled `AlarmManager`/`expo-notifications` alerts on device reboot. Neither `FocusBootReceiver.kt` nor `app/_layout.tsx` reschedules an interrupted timer completion alert or shows an ongoing foreground timer notification. Also, Samsung/Xiaomi/Oppo/Vivo battery killers frequently freeze AccessibilityService & JS background timers unless the user grants unrestricted battery (`isIgnoringBatteryOptimizations`), which is untested on hardware. |

---

## 6. Offline → Online Sync, Sign-Out & Guest Migration

1. **Blocker — Incomplete Guest Migration (`database/localDb.ts:1399-1595`):** `importGuestHistory()` migrates tasks, subjects, sessions, exams, topics, attempts, flashcards, decks, notes, habits, completions, blocks, schedules, detoxes, XP events, and achievements — **but omits `local_long_term_goals`** (`Annual / Quarterly / Monthly / Weekly` goals). Any long-term goals created as a guest stay stranded under `'guest_user'` and never sync to Supabase.
2. **High — Multi-device conflict resolution is naive LWW/upsert without server timestamp merge:** `syncService.ts` pushes queued `insert`/`update`/`delete` mutations sequentially; simultaneous edits to the same task/goal/note across devices overwrite blindly without `updated_at` conflict checks. `realtimeSync.ts` listens only to `focus_sessions`, `study_plan_tasks`, `subjects`, `flashcards` (not `long_term_goals`, `learning_notes`, `study_exams`, `habits`).
3. **Medium — Duplicate/stale active session edge case on crash/restart:** `createActiveSession` inserts `'active'` row locally on `startTimer`; `initTimer` clears timer state if `ownerId !== saved.userId` (e.g. guest starts timer, signs into real account), leaving an orphan `'active'` row in `local_sessions` under `'guest_user'`.
4. **Verified clean (`signOut` & offline queue):** `authStore.signOut()` (`authStore.ts:197-218`) unsubscribes Realtime, stops `syncManager`, clears `queryCache` via `clearAccountCache()`, resets all Zustand stores, and resets timer cleanly. `sync_queue` distinguishes transient network failures from blocked RLS/validation errors with exponential backoff (`localDb.ts:1239-1252`).

---

## 7. Complete Route, Screen & Button Inventory

| Route / Screen | Status | Dead / Stubbed / Incomplete Elements |
|---|---|---|
| `/(onboarding)/index` | Working (web verified) | Copy says `"Focus"` instead of `"7ask"`. Permission prompt only covers notifications on finish; no inline Digital Wellbeing disclosure here (handled in Wellbeing center, which is good, though should match Phase 2 clarity). |
| `/(auth)/login` | Working (web verified) | No Google Sign-In button. Uses native browser `alert()` on web. |
| `/(auth)/register` | Working (web verified) | Missing top Back button; Username box fill mismatch (`Surface` vs `SurfaceSecondary`); requires Supabase config. |
| `/(auth)/forgot-password` & `reset-password` | Code verified | Requires live Supabase email redirect to verify deep link end-to-end. |
| `/(auth)/username-setup` | Working (code verified) | `"Skip for Now"` leaves null username -> causes `@student` fallback bug (#3). |
| `/(tabs)/index` (Home) | Working (web verified) | Overloaded widget stack; raw ISO `Due 2026-12-12`; missing Bell icon on header. |
| `/(tabs)/timer` (Focus) | Partial failure on web | Ambient Rain audio blocked (`ERR_BLOCKED_BY_ORB`); Wellbeing tab/App Blocker native-only on Android (clean fallback on web); preset chips edge-clipped at `360dp`. |
| `/(tabs)/subjects` (Learn -> Cards/Exams/Journal/Planner) | Bugs #4, #5, #10, #11, #16, #17, #21 | Flashcards zero state says `"You're up to date"` + `"Manage flashcards (0)"`; Planner Week shows `"Week of 12 Dec"` & clips strip; Task card has 5 icons + unconfirmed delete; Year grid uneven margin & `"Open"` + unconfirmed goal delete; Journal preview raw Markdown; Planner grammar `"1 tasks remaining"`. |
| `/(tabs)/community` | Bugs #3, #8, #13, #15, #21 | `"Focus World"` tab clipped at `360dp`; Leaderboard duplicates top-3 in list below podium; Focus World 3D globe flat/unrecognizable geometry; Post delete immediate without confirmation/Undo; test data `"Karan Sharma / @mmmma"` in live DB. |
| `/(tabs)/settings` (Profile) | Bugs #1, #2, #7, #20 | **Route mismatch:** URL is `/settings` on web; Total Focus uses `Math.round(mins / 60)` causing `1h 45m` bugs; Locked badges opacity `0.65` weakens contrast & omits progress (`1 of 5`); duplicates Journals/Plans shortcuts from Learn. |
| `/preferences` (Settings) | Bugs #9, #12, #14, #18, #19 | Search bar touches Profile card (`0px` gap); mixed Break Length + Interval chip group; emoji+text sound chips; developer jargon (`SQLite`, `entitlements`, `Play Billing`, `in-memory cache`, `React Native & Expo`). Play Billing / RevenueCat purchase flow **stubbed** (`BILLING_CONFIGURATION.isConfigured = false` without `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`). |
| `/insights` | Working (web verified) | Stacked 11+ card scroll; minor UTC vs local midnight day-boundary divergence in `insights.tsx`. PDF export uses `expo-print` (untested on Android). |
| `/notifications`, `/groups`, `/u/[username]`, `/profile/{edit,public}`, `/social/connections`, `/privacy`, `/planner/{shared,task-editor}`, `/exams/editor`, `/journal/{editor,shared}`, `/subjects/{manage,editor}`, `/community/post-editor` | Code verified | Profile `city, country` lacks trim & country picker (#6); `/social/connections` & `/profile/edit` need authenticated session to verify live; shared plans/rooms/mod queue require live RLS pen-testing across 2 accounts (Phase 4). |

---

## 8. Accessibility, Light Mode, `1.3x` Font Scale & `360 dp` Screen Audit

- **360 dp width (`360×780` web verified):**
  - Community top tab strip overflows horizontally and clips `"Focus World"` as `"Focus V"` with no visual scroll indicator (#13).
  - Planner Week 7-day strip overflows horizontally (`Sat`/`Sun` clipped off until scrolled, #4).
  - Planner Year 3-column grid uses `width: '31.5%'`, causing slight right-edge misalignment (#11).
  - Planner Task Card crowds title with 5 adjacent action buttons (#10).
  - Home (`Today`) header wraps `"Saturday, December 12, 2026"` cleanly to 2 lines even in Large font size (`step_96_shot_1`).
- **Light Mode & Contrast (`theme/colors.ts` computed + web verified):**
  - Base Midnight Sage Light tokens pass AA `4.5:1` (`textSecondary` `#526660` on `#F4F7F5` = `5.68:1`; `onAccent` `#FFFFFF` on `#176B58` = `6.40:1`; `textTertiary` `#5C706A` on `#E9F0ED` = `4.56:1` — borderline!).
  - **Fail:** Locked achievement cards in `app/(tabs)/settings.tsx:413` apply `opacity: 0.65` over `textSecondary`, pushing contrast below `4.5:1` on both Light and Dark themes.
  - **Fail:** Web `<Chip>` shows unstyled browser orange focus ring (`step_64_shot_2`) on keyboard `Tab`.
- **Font Scale `1.3x`:**
  - `components/ui/AppText.tsx:8` caps in-app `Large` preset at **`1.18x`** (not `1.3x`).
  - `app/(tabs)/_layout.tsx` sets `tabBarAllowFontScaling: false`, preventing OS `1.3x` font scale from applying to tab labels. Native Android `1.3x` OS `DisplayMetrics.fontScale` alongside fixed-height buttons/chips (`minHeight: 44`, `numberOfLines={1}` in chips) was **not verified on Android hardware**.

---

## 9. Console, Network & Static Check Diagnostics

- **Static checks:** `npm run test` (33/33 pass), `npx tsc --noEmit` (0 errors), `EXPO_NO_TELEMETRY=1 npx expo lint` (0 errors/warnings). Note: Node prints `[MODULE_TYPELESS_PACKAGE_JSON]` informational warning when loading `.ts` utils during tests.
- **Observed Web Browser Network/Console Errors (`http://localhost:8084`):**
  1. `GET https://actions.google.com/sounds/v1/weather/rain_heavy.ogg -> net::ERR_BLOCKED_BY_ORB` (Blocker for web ambient audio playback).
  2. Repeated `HEAD http://localhost:8084/ -> net::ERR_ABORTED` triggered by `connectivityService` probe pings in web preview during route transitions.

---

## 10. Immediate Phase 1 Priority Recommendation (Wait for Approval)

When transitioning to **Phase 1 (no code changed yet)**:
1. Fix **Bugs #1, #2, #3, #4, #5, #8, #13, #14, #15, #16, #17, #18, #21** first (data integrity, routing URL `/profile` vs `/settings`, Leaderboard vs Profile single rounding rule, unconfirmed deletes, date formatting, Week strip fit, Flashcards empty state, Community tabs fit, Focus World region default, 7ask branding, and mandatory username).
2. Fix **Bugs #6, #7, #9, #10, #11, #12, #19, #20, #22** plus Phase 0 **Blockers** discovered (`importGuestHistory` migrating `local_long_term_goals`, web/local bundled or CORS-safe ambient sound fix, and `timerStore` killed-app `end_time` clamping).
