# 7ask — QA & Verification Report (`QA_REPORT.md`)

## 19 December 2026 · Samsung study protection and Insights

### Verified on Android device / emulator

- Android 13 ARM64 emulator, offline. The optimized standard APK installed over the prior build and retained two guest sessions. [Overview](docs/after/Insights.png), 90-day history, subject filtering, search and Milestones rendered. Searching for math with Mathematics selected returned only the matching session.
- Physical Samsung, Android 16, ARM64. Installed 7ask Shield QA under `com.anonymous.APP.shieldqa` with an isolated guest account. The phone owner accepted the disclosure and enabled Accessibility. Only Instagram was selected.
- The first study attempt failed. Android showed the service bound with no event types and 7ask showed zero filtered targets. UI automation can interrupt an Accessibility service. The exact cause of this disconnect was not established. The native disconnect handler clears consent. After the owner reaffirmed consent, Android reported window state events. No permission was granted by shell.
- Two successful study attempts returned Instagram to Home. 7ask reported [Strict Focus](docs/after/AndroidShieldStudy.png). Instagram remained foreground after each session ended, including between sessions with the service bound. The second session started with the service already bound. The optional one-minute test, detox and schedules were unused.
- [Android Insights](docs/after/AndroidInsightsStudy.png) showed two completed guest sessions totaling 2m 59s on one day. The timer was idle after both checks. The owner requested that protection remain enabled. To disable it, use Focus → Wellbeing → Turn Off Advanced Protection.
- A later read-only check showed the Android service still enabled and bound with an empty event mask. The next session cannot be assumed protected. The cause of the later state change is unconfirmed. Verify the active account, selected apps, consent and pause state before relying on blocking.
- The Android captures linked here show the lower part of the QA window. No Instagram account screens were captured.

### Verified on web only

- Chrome at 390 × 880 in a fresh guest context. Switched ranges and tabs, opened export choices, completed a real seven-second session and verified the chart total, subject drill-down and notes editor.

### Verified by static inspection / unit tests only

- 123 tests passed. TypeScript and Expo lint passed. Regression coverage includes local midnight, multi-year totals, history exclusions, exports over 100 sessions, strict focus expiry and consent loss.
- Added a recovery prompt for enabled services with cleared consent after the device run. It requires fresh agreement. The installed QA build predates this shortcut.
- Optimized ARM64 standard release built with R8 and resource optimization. The 25,594,899-byte APK passed the packaged checks. The AAB passed ZIP, manifest, ABI and signature verification with a self-signed certificate warning. Both artifacts are locally debug-signed.
- The standard ARM64 smoke APK passed the manifest, widget, DEX and signature checks in `scripts/checkStandardApk.py`. Local release variants use the debug keystore. Expo Doctor passed 19 of 20 checks with 21 package version differences.

### Not verified

- Recovery shortcut on Android, natural timer expiry on the phone, OEM power management, reboot persistence, other phone models, other target apps, scheduled or quota-based blocks, TalkBack usability, Play signing and distribution, paid flows and remote multi-account isolation.


## 19 December 2026 · Creative product experience

### Verified on Android device / emulator

- Android 13 AOSP arm64, API 33, 720 × 1520, two virtual cores and software graphics. The first local APK installed on a fresh emulator. Android System UI repeatedly stopped responding during initial startup and recovered after its process restarted. The app opened offline, onboarding was skippable and the main screens worked without granting sensitive permissions. No physical phone was attached.
- [Wellbeing](docs/after/AndroidWellbeing.png) showed standard mode with zero selected and no usage access. [Discovery](docs/after/AndroidDiscovery.png) showed no eligible matches on this clean image. No selected-app or banking behavior was inferred from this empty state.
- The initial APK registered six broadcast receivers but the launcher listed zero widgets, even after a reboot. The manifest used `android.appwidget` where AppWidgetManager expects `android.appwidget.provider`. The updated APK installed over the previous build. The [launcher](docs/after/AndroidWidgets.png) and widget service then listed all six. I placed the [Companion widget](docs/after/AndroidCompanionWidget.png) and tapped it to open Focus. The [placed widget](docs/after/AndroidWidgetReboot.png) and six provider registrations survived a second reboot. Other widget actions were not exercised.
- The final compact [Focus screen](docs/after/AndroidFocus.png) brought controls above the fold. A session kept counting down across a trip to [Tasks](docs/after/AndroidTasks.png). Tapping Stop and confirming End Session displayed a [30-second reflection](docs/after/AndroidReflection.png). The first build's recorded launch time was 3,014 ms cold. The final upgrade reported 801 ms warm. These are different launch states and cannot establish a speedup.
- Android `dumpsys gfxinfo` flagged 71 of 129 frames as janky in the initial five-tab pass. On the final build I visited all five tabs, reset the counters, then tapped Tasks, Learn, Community, Home and Focus with 1.7-second pauses. Android reported 89 of 193 frames janky (46.11%), 42 ms median and 150 ms p95. The process used 198,235 KB PSS after that pass. The interval includes idle time and software rendering. It does not validate 60 FPS on hardware. This is an open performance issue.
- Local standard release APK, arm64 only, 36,941,664 bytes, debug-signed, minification and resource shrinking off. SHA-256 `ca2674bacdb090a8104e499dd67b273ba8b4b1be11d3486234f59d746c5d2d40`. APK inspection confirmed the signature, six provider metadata entries, optional Usage Access, no overlay or all-package permission, and no advanced service or Shield boot receiver. The same verifier rejected the previous APK with the malformed widget metadata.

### Verified on web only

- [Before and after](docs/experience-review.html) covers eight guest screens at 412 × 900 in Chrome. The baseline is a separate export of revision `14e51b3`. Tasks uses the earlier Planner. Chat compares the Messages entry state. Baseline Metro could not resolve its linked SQLite worker, so the baseline is visual evidence only. The current build loaded the web SQLite worker successfully. The browser captures precede the final compact Focus layout. See the Android images for the updated control positions.
- [Recorded guest flow](docs/after/guest-walkthrough.webm) captures the companion tap, task creation, completion, Undo, re-completion, tab changes, a running timer, selection of all six scenes, early exit and reflection. This used a temporary browser profile. The only entered task was local test data. Live posts, polls and inbox contents were unavailable.
- The initial walkthrough exposed a night greeting paired with a morning prompt, a toast covering task progress and a sub-minute session rounded up to one minute. The subsequent walkthrough showed [night notes](docs/after/Home.png), [inline Undo](docs/after/Completed.png) and [elapsed seconds](docs/after/Ended.png).
- A separate headless Chrome run on the development Mac used Metro with `--no-dev`. After visiting all five tabs, the probe clicked Focus → Tasks → Learn → Community → Home twice and checked each destination path. Across ten windows of approximately 1.2 seconds each, 692 animation frame intervals took about 12 seconds, averaging 57.7 callbacks/s. Individual windows ranged from 52 to 72 intervals. The click-to-first-frame timestamp observing the destination URL had a median of 15.4 ms and a maximum of 15.9 ms. The native build was running at the time. These browser samples cannot certify native FPS, full content paint or a 100–200 ms cached-data target.

### Verified by static inspection / unit tests only

- All 110 Node tests passed, including SQLite lock retry and write ordering, guest transfer, timer, widget, mode, clock and Shield regression checks. TypeScript and Expo ESLint exited 0. The internal advanced Kotlin source set compiled successfully. No remote RLS deployment was made in this pass.
- Tracked `assets/` content totals 1,487,324 bytes in both revisions, a delta of zero. The illustration code and new pager dependencies affect the JS and native bundles. There is no matched baseline APK for size comparison.
- The earlier Expo Doctor check reported 19 of 20 checks passing. Dependency alignment remains outstanding.

### Not verified

- No authorized staging identifiers were supplied. Authenticated poll voting, feed latency, human room presence, private chat, collaboration, cross-account sync, remote isolation and API response times remain unverified.
- The physical Samsung A–E matrix below remains open. No payment root cause has been confirmed. No Play Protect setting was changed. AOSP has no Play Protect. There is no claim of financial app compatibility.
- No production signing, minified release, field battery data, representative-device FPS certification, TalkBack or 200% font-scale walkthrough. The standard build excludes active blocking. Internal advanced blocking requires separate device testing.

## 19 December 2026 · Phases A–E Redesign Verification

### Verified on Android device / emulator

- None verified. `adb devices -l` listed no connected handset and no AVDs are configured under `~/.android/avd/`, so `/docs/before/` and `/docs/after/` screenshots, 60/120Hz frame-rate profiling, TalkBack runtime walkthroughs, and 200% live font-scale visual checks could not be executed.

### Verified on web only

- Not run in this pass.

### Verified by static inspection / unit tests only

- **PASS — `npm run test`**: **102/102 passing** (including `tests/adaptiveAndAvatar.test.mjs` covering `isLikelyTestJunkPost`, `irisCalm` tokens, 4 experience modes, `applyHighContrast`, 14-state avatar FSM, clock-synced midnight greetings, Bloom growth stages, DPDP/Play Families age-profile gates, labeled `Bot` study desks, and 6-widget registration).
- **PASS — `npx tsc --noEmit`**: **0 TypeScript errors** across all 5 phases (`_layout.tsx`, `index.tsx`, `timer.tsx`, `tasks.tsx`, `subjects.tsx`, `cards.tsx`, `FlashcardStack.tsx`, `community.tsx`, `FeedView.tsx`, `preferences.tsx`).
- **PASS — `EXPO_NO_TELEMETRY=1 npx expo lint`**: **0 errors, 0 warnings** (React Compiler purity and effect checks clean).

### Not verified

- Physical Android / emulator before-and-after screenshots, 60/120Hz animation profiling, TalkBack focus-order verification, 200% system font-scale visual check, and deep visual rebuilds of secondary sub-screens (`Exams` inline syllabus timeline, `Journal` reading editor, `Analytics` single-chart switcher).

## 19 December 2026 · Iris Calm Palette, Motion Primitives, Home Reconstruction & Query Projections

### Verified on Android device / emulator

- None verified. No physical Android device or emulator is attached in this workspace (`adb devices -l` empty, no AVDs configured).

### Verified on web only

- Not run in this pass.

### Verified by static inspection / unit tests only

- **PASS — `npm run test`**: **101/101 passing**.
- **PASS — `npx tsc --noEmit`**: **0 TypeScript errors**.
- **PASS — `EXPO_NO_TELEMETRY=1 npx expo lint`**: **0 errors, 0 warnings** (after fixing `react-hooks/immutability` in `MotionPrimitives.tsx` and `Button.tsx` by driving spring transitions through effect-synced state).
- **Verified `select('*')` replacements**: `preferenceRepository.ts`, `subjectRepository.ts`, and `sessionRepository.ts` now project explicit columns matching `database/migrations/001_initial_schema.sql`.

### Not verified

- Before/after visual screenshots on an Android device/emulator, live Supabase latency/payload benchmarks, 60/120Hz frame-rate profiling, and full visual reconstruction of remaining secondary screens (Flashcards 3D swipe, Focus confetti, Tasks swipe-to-complete, Community heart-burst, Analytics chart transitions) remain future passes.

## 19 December 2026 · Audit, Clock-Synced Copy, Age Profiles, Motion Spec & Bot Desks

### Verified on Android device / emulator

- None verified. No physical Android device or emulator is attached in this workspace (`adb devices -l` empty, no AVDs configured).

### Verified on web only

- Not run in this pass.

### Verified by static inspection / unit tests only

- **PASS — `npm run test`**: **101/101 passing** (added regression tests in `tests/adaptiveAndAvatar.test.mjs` for device-clock midnight greetings, Bloom growth stages, DPDP/Play Families age-profile safety gates, `formatStreakCopy`, labeled `Bot` study desks, and `120/200/320/480ms` + `40ms` motion tokens).
- **PASS — `npx tsc --noEmit`**: **0 TypeScript errors** (fixed `Badge` `variant` prop typo in `FocusRoomPanel.tsx`).
- **PASS — `EXPO_NO_TELEMETRY=1 npx expo lint`**: **0 errors, 0 warnings**.
- **Static audit (`docs/PHASE0_AUDIT.md`)**: confirmed 53 routes, `1.4M` `assets/` (`1.2M` `assets/icon.png`), 67 SQL indexes, Supabase hostname configured (credentials redacted), and removed duplicate `focus_room_members` query in `FocusRoomPanel.tsx`.

### Not verified

- Live Supabase p50/p95 latency, cold-start behavior, server region (`ap-south-1` vs other), and cleanup of any leftover test posts in the live Community feed (no live DB credentials/CLI actions run).
- Cold-start `<2s`, 60/120Hz frame-rate profiling, TalkBack, 200% font scaling, and low-end Android device testing.
- Visual screen-by-screen animations across every legacy route (3D flashcard swipe physics, shared-element morphs, confetti burst, pull-to-refresh Bloom) and Rive/Lottie artist-swapped assets remain future passes.

## 18 December 2026 · Adaptive Modes, Avatar Companion, 6 Widgets & Shield Hardening

### Verified on Android device / emulator

- None verified. `adb devices -l` listed no connected Android handset or emulator (no AVDs configured under `~/.android/avd/`). No physical payment, UPI, TalkBack, reboot, widget-pinning, or CPU/battery runtime tests could be run in this session.

### Verified on web only

- Not run for this pass (native Kotlin/AppWidget/Shield changes require Android runtime verification).

### Verified by static inspection / unit tests only

- **PASS — `npm run test`**: **97/97 passing** across all suites (added `tests/adaptiveAndAvatar.test.mjs` covering the 4 experience modes, `applyHighContrast`, 6 personas × 14 FSM states, quiet-during-focus/cooldowns/non-guilt messages, widget serialization, and 6-widget plugin/Kotlin registration; expanded `tests/selectiveShield.test.mjs` covering `LAUNCHER`+`HOME` queries and expanded banking/wallet/password-manager/Knox exclusions).
- **PASS — `npx tsc --noEmit`**: **0 TypeScript errors**.
- **PASS — `EXPO_NO_TELEMETRY=1 npx expo lint`**: **0 errors, 0 warnings**.
- **PASS — Expo Android prebuild (`EXPO_NO_TELEMETRY=1 npx expo prebuild --platform android --no-install`)**: generated clean `android/app/src/main/AndroidManifest.xml` containing a single `<queries>` block (`https`, `LAUNCHER`, `HOME`), explicit `tools:node="remove"` for `QUERY_ALL_PACKAGES` and `SYSTEM_ALERT_WINDOW`, all 6 AppWidget `<receiver>` entries and XML files, and zero AccessibilityService or `FocusBootReceiver` declarations.
- **PASS — Standard Android Gradle compilation & merged manifest** (`SEVENASK_SHIELD=standard ./gradlew :digital-wellbeing:compileReleaseKotlin :app:processReleaseMainManifest`): `BUILD SUCCESSFUL`; merged manifest contains `CATEGORY_HOME`, all AppWidget providers, and zero AccessibilityService/`FocusBootReceiver`/`QUERY_ALL_PACKAGES`/`SYSTEM_ALERT_WINDOW`.
- **PASS — Advanced Android Gradle Kotlin compilation & module manifest** (`SEVENASK_SHIELD=advanced ./gradlew :digital-wellbeing:compileReleaseKotlin :digital-wellbeing:processReleaseManifest`): `BUILD SUCCESSFUL` with all 6 widgets, hardened `ProtectedApplicationPolicy.kt`, `Shield.kt`, `DigitalWellbeingModule.kt`, and `FocusRestrictionAccessibilityService.kt` (only 1 pre-existing deprecation warning on `Notification.Builder` constructor).

### Not verified

- Physical Samsung device matrix (Configurations A–E, Instagram/Facebook/manual app restrictions, Google Pay/PhonePe/Paytm/BHIM/banking responsiveness with Play Protect enabled, reboot, clock change, permission revocation, CPU/memory/battery profiling).
- Android launcher widget installation, resizing, light/dark switching, multi-instance behavior, and deep-link navigation for all 6 AppWidgets on a real device/emulator.
- TalkBack screen-reader pass, enlarged system font layout checks, and Comfort/Minimal mode runtime UX walkthrough on Android hardware.
- Remaining asset & architecture notes: avatar artwork uses lightweight custom vector SVG/Reanimated shapes (no external Rive/Lottie files bundled); full screen-by-screen visual audit of all 50+ legacy routes and live Supabase RLS/push deployment remain outside this single pass.

## 18 December 2026 · Distraction Shield

### Verified on Android device / emulator

ADB started successfully. It listed no Samsung phone. No payment interactions, permission grants, emergency calls or changes to security protections were performed.

### Verified on web only

No web result is used for Android compatibility.

### Verified by static inspection / unit tests only

- PASS — npm run test, 89/89, including six new regression cases. They exercise empty scopes, sensitive and unselected targets, reinstallation and selection removal, overnight and invalid schedules, readiness gating and build/sync safeguards.
- PASS — npx tsc --noEmit and EXPO_NO_TELEMETRY=1 npx expo lint.
- PASS — Expo Android prebuild, advanced release Kotlin compilation and advanced merged manifest. The advanced manifest registers one shield Accessibility service guarded by BIND_ACCESSIBILITY_SERVICE, its XML and a nonexported receiver. XML starts without event types, has a nonempty sentinel package, disallows view retrieval and gestures, and declares no accessibility-tool exemption.
- PASS — a JVM harness ran the compiled Kotlin classification methods for 12 requested social packages, seven manual packages and 15 exclusions. Device roles, PackageManager visibility and binding need Android verification.
- FAIL — Expo Doctor passed 19/20 checks. The SDK version check reported 21 mismatches including Expo 58.0.23, Router 58.0.30 and react-native-screens 4.30.1. Dependency upgrades are outside this shield change.
- Static audit found a wildcard schedule path, delayed foreground rechecks, and repeated launches in the previous implementation. The old app manifest already excluded SYSTEM_ALERT_WINDOW. There is no evidence isolating one payment failure mechanism.

### Not verified

The following results refer to the requested physical Samsung device. Keep Play Protect and scanning enabled throughout. Use an authorized test handset, separate from the user's data. Use only public navigation and nonfinancial sandbox paths. Avoid sensitive screens, credentials, OTPs and transactions.

| Configuration | Samsung result |
| --- | --- |
| A · 7ask absent | NOT TESTED |
| B · Standard APK, service absent | NOT TESTED |
| C · Internal APK, service disabled | NOT TESTED |
| D · Service enabled, no active rule | NOT TESTED |
| E · Service enabled with one selected social target and an active rule | NOT TESTED |

| Scenario | Samsung result |
| --- | --- |
| Instagram restriction | NOT TESTED |
| Facebook restriction | NOT TESTED |
| Manually selected eligible app | NOT TESTED |
| Unselected app unaffected | NOT TESTED |
| Banking app navigation | NOT TESTED |
| Google Pay responsiveness | NOT TESTED |
| PhonePe responsiveness | NOT TESTED |
| Paytm responsiveness | NOT TESTED |
| BHIM responsiveness | NOT TESTED |
| Settings and permission management access | NOT TESTED |
| Emergency dialer available without placing a call | NOT TESTED |
| Offline focus | NOT TESTED |
| Deadline expiration and overnight boundaries | NOT TESTED |
| Permission revocation and service shutdown | NOT TESTED |
| Reboot and wall-clock change | NOT TESTED |
| Background, process termination and return | NOT TESTED |
| Upgrade from prior build | NOT TESTED |
| Fresh install | NOT TESTED |
| Play Protect enabled | NOT TESTED |
| Pause, break, emergency exit and uninstall | NOT TESTED |
| Install, remove and reinstall target | NOT TESTED |
| CPU, memory and battery measurements | NOT TESTED |

For each configuration record device model, OS and app versions, elapsed time to respond, touch behavior, redirects and any OS restriction notice. Compare idle and identical timed focus sessions using package-scoped CPU, memory and battery samples. Check for repeated activity launches, service churn and overlay windows in a nonsensitive test app. A change between C and D would warrant investigating Accessibility compatibility. A change only during E would warrant tracing the active rule. Keep the advanced build internal pending these checks and Google Play review.

## Historical verification

**Date:** 2026-12-13
**Workspace:** `/Users/zarvis/Downloads/projects/task`

---

## Verification Summary (Strictly Separated per `AGENTS.md`)

### 1. Verified by static inspection / unit tests / build compilation

- **TypeScript (`npx tsc --noEmit`)**: Passed with **0 errors** across all routes, components, stores, repositories, utilities, and custom primitives (`app/`, `components/`, `stores/`, `repositories/`, `utils/`, `theme/`, `constants/`).
- **ESLint (`EXPO_NO_TELEMETRY=1 npx expo lint`)**: **0 errors and 0 warnings** on all Digital Wellbeing, plugin, onboarding, and layout files (`components/wellbeing/`, `app/_layout.tsx`, `app/(onboarding)/index.tsx`, `utils/digitalWellbeing.ts`, `modules/digital-wellbeing/index.ts`, `plugins/withDigitalWellbeing.js`). Note: pre-existing unrelated React Compiler memoization error remains in `app/(tabs)/community.tsx:45:18`.
- **Unit & Regression Tests (`npm run test` — `node --test tests/*.test.mjs`)**: **81 / 81 passing** across 13 suites (added `tests/digitalWellbeing.test.mjs` covering `deriveDistractionShieldStatus`, `isEssentialPackageName`, `evaluateNativeBlockingRule`, and overnight `isRestrictionActiveAt`).
- **Expo Prebuild Config & Expo Doctor (`EXPO_NO_TELEMETRY=1 npx expo-doctor`)**: **19 / 20 checks passed** (1 warning: SDK 58 minor/patch version alignment on `expo`, `expo-router`, `react-native-screens`, `@expo/metro-runtime`).
- **Android Production Bundle (`EXPO_NO_TELEMETRY=1 npx expo export --platform android`)**: **Passed** (`2,340` modules, `8.3 MB` Hermes bytecode) after final edits.
- **Web Production Bundle (`EXPO_NO_TELEMETRY=1 npx expo export --platform web`)**: **Passed** (`1,906` modules, `9.6 MB` total `dist/`) from prior pass.
- **Kotlin / Android Release APK**: Re-compilation of Kotlin changes (`DigitalWellbeingModule.kt`, `FocusRestrictionAccessibilityService.kt`, `FocusBootReceiver.kt`) is **Not verified** in this environment (no JDK / Android SDK / `adb` installed).

### 2. Verified on web only

- **Mobile-viewport browser inspection (`http://localhost:8084` across `320×640`, `360×780`, `390×844`, `412×915`, `430×932`)**:
  - **Bottom tabs (`320×640`)**: All 5 tabs (`Home`, `Focus`, `Learn`, `Community`, `Profile`) fit evenly without label wrapping or clipping (`0` horizontal overflow).
  - **Community (`360×780`, `390×844`, `430×932`)**: Messages icon + Search + Notification bell render cleanly in header; `Discover | Following | Groups` tabs and `Latest | Study picks` sort chips render without clipping.
  - **Study Together (`/timer?view=rooms`, `360×780`, `390×844`, `412×915`)**: Compact landing with single-line `+ Create room` & `Join with code` buttons, `Discover | Friends | My rooms (2)` tabs, zero permanently expanded creation form, and zero inline chat messages.
  - **Room Creation (`/rooms/create`, `360×780`, `390×844`, `430×932`)**: Live Room Preview card, labeled duration/capacity/visibility chips, switches, and `0` horizontal overflow.
  - **Dedicated Active Study Room (`/rooms/[id]`, `390×844`, `412×915`)**: Shared circular timer (`25:00 · FOCUSING TOGETHER`), `Reset` / `Pause` / `End session` controls, participant avatars, and bottom `Room chat` / `Participants` / `Room info` rows with **0 console errors** and **0 failed/aborted network requests**.
  - **Messages Inbox (`/messages`, `360×780`, `390×844`, `430×932`)**: `All | Unread | Friends | Groups | Requests` tabs fit cleanly with `0` horizontal overflow.
  - **Share Studio (`/share`, `360×780`, `390×844`, `412×915`, `430×932`)**: Verified `Personal Best`, `Study Streak` (fixed text overlap), and `Room Invite` (`YOU’RE INVITED`, fixed entity rendering) with `0` console errors and `0` failed requests.
  - **Privacy & Safety (`/privacy`), Notifications (`/notifications`), and Challenges & Partners (`/community/engagement`)**: Verified clean mobile layout and `0` horizontal overflow (`360–430px`); remote Supabase returned expected pre-migration 404s for `get_inbox_summaries`, `post_reactions`, `post_poll_votes`, and 500 on legacy `study_challenges` (handled gracefully without UI crash; non-recursive RLS fix included in `20261213000500`).

### 3. Verified on Android device / emulator

- **None verified on live hardware** (`adb devices` not available / no JDK in environment).

### 4. Not verified (External configuration / hardware / deployment required)

- **Supabase remote migration deployment & multi-account RLS**: `supabase` and `deno` CLIs are not installed locally. Pending deployment of `20261213000100`–`20261213000500` SQL migrations and updated `send-push-notifications` Edge Function, plus two-account live DM/group/request/reaction/poll/challenge/room-timer/Realtime/push verification.
- **Physical Android runtime & JDK recompile**: Recompiling the APK with Share Studio `DigitalWellbeingModule.kt` additions, native DM Quick Reply/Mark Read/Mute push actions, MediaStore image saving, `UsageStatsManager`/`AccessibilityService`, `FocusBootReceiver`, and 60 FPS profiling on a physical Android device.
- **Google Play Billing / RevenueCat**: Store product IDs and `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` remain unconfigured.
