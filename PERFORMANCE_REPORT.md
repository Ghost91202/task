# 7ask — Performance & Architecture Optimization Report

**Updated:** 2026-12-13

## Query, Realtime & State Performance
- **SWR & Per-Account Memory Cache (`utils/queryCache.ts`)**:
  - `fetchWithCache`, `invalidateCachePrefix`, and `clearAccountCache` (called automatically on `signOut` in `stores/authStore.ts`) isolate account state, deduplicate concurrent requests, and eliminate unnecessary full reloads on tab navigation.
  - Applied SWR TTLs across repositories and screens: Feed (`60s`), Notifications (`30s`), Focus World (`25s`), Leaderboard (`120s`), Editable Profile (`5m`), Connections Overview (`120s` in `app/(tabs)/profile.tsx`), Study Buddy discovery, plus `1500ms` focus-refresh guards on Home and Profile.
  - Switching Focus World modes (`3D Earth` / `2D Map` / `Regions`) reuses the already fetched `world` state without re-triggering network RPCs.
- **Crash-Free Managed Realtime Channels (`services/supabase/roomRealtimeManager.ts`, `services/supabase/managedChannel.ts`)**:
  - Assigns monotonic channel generation suffixes (`:g<seq>`) so rapid remounts, React Strict Mode double-invocations, or slow async `supabase.removeChannel()` teardowns never collide with an already-subscribed channel in `@supabase/realtime-js`.
  - Uses bounded exponential backoff (`[1500, 4000, 8000]ms`, max 3 retries) with automatic cleanup on unmount, reconnect, or account switch.
  - Focus World uses server-side aggregated RPC (`get_world_activity`) instead of opening per-room Realtime channels for discovery lists.
- **SQLite Transaction Serialization & Indexes (`database/localDb.ts`)**:
  - Serialized account-scoped local SQLite write transactions via `accountTransaction` mutex and added local indexes across sessions, habits, completions, XP events, tasks, cards, exams, notes, goals, and `local_reminders(user_id, enabled, next_occurrence)`.
- **Battery-Safe Notification Scheduling (`utils/reminderEngine.ts`)**:
  - Bounded local trigger horizon (`maxOccurrences = 24`, `horizonDays = 60`) replaces background JS polling loops with OS-scheduled triggers synced to SQLite.

## Rendering, Asset & Bundle Measurements (Verified 2026-12-13)
- **Asset Optimization (`assets/`)**:
  - Resized `assets/icon.png` (`1.2 MB`, `1024×1024`), `assets/favicon.png` (`4.3 KB`), and 6 bundled `24 KB` `.wav` ambient audio loops (`assets/audio/*.wav`).
  - Lightweight SVG vector geometry for `FlowCard` (`Wave`, `Orbit`, `Contour`, `Horizon`, `Aurora`), `FocusWorldGlobe`, and `FocusWorldMap` using `React.useId()` gradient IDs and reduced-motion/off-screen pause awareness.
- **Production Bundle & Native APK Sizes (Measured 2026-12-13)**:
  - Android production JS export (`EXPO_NO_TELEMETRY=1 npx expo export --platform android`): **`12 MB` total `dist/`** (`2,293` modules, Hermes `.hbc` `7.7 MB`).
  - Web production export (`EXPO_NO_TELEMETRY=1 npx expo export --platform web`): **`9.4 MB` total `dist/`** (`1,887` modules, main entry JS `4.6 MB`).
  - Compiled Android `arm64-v8a` release APK (`./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a --no-daemon`): **`22 MB`** (`android/app/build/outputs/apk/release/app-release.apk`, built in `5m 35s` with R8 minification & resource shrinking enabled).

## Not Verified (Requires Physical Android Hardware)
- Cold/warm APK startup latency, JavaScript/native heap memory footprint, 60 FPS scroll frame timing, and battery impact under Android Doze / OEM power management (no physical Android device or emulator connected via `adb`).
