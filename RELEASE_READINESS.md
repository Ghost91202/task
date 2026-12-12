# 7ask — Release Readiness & Quality Gate Report (`RELEASE_READINESS.md`)

**Date:** 2026-12-13  
**Codebase:** Expo SDK 58 (`~58.0.23`), React Native `0.88.1`, Expo Router, SQLite, Supabase, Kotlin Digital Wellbeing & AppWidget module (`modules/digital-wellbeing`)

---

## 1. Release Blockers Status

| Gate / Blocker | Status | Evidence & Notes |
| --- | --- | --- |
| **Offline-first personal storage & drafts** | **Verified in code & unit tests** | Additive SQLite schema, `accountTransaction` mutex, `importGuestHistory`, draft recovery across tasks, exams, study plans, journals, and posts (`utils/draftStorage.ts`). |
| **Realtime crash elimination (`FocusRoomPanel` & channels)** | **Verified by unit tests & web runtime** | Monotonic channel generations + single pre-subscribe listener registration in `RoomRealtimeManager` & `managedChannel.ts`. Zero `postgres_changes after subscribe()` errors across repeated navigation. |
| **Local reminders & recurring alarms engine** | **Verified by unit tests & web UI** | `reminderEngine.ts` + `reminderSchedule.ts` + `/alarm-editor` + `/notifications-settings` support monthly/custom-weekday/weekend clamping, canonical snooze dedupe, dismiss, and task/exam interval scheduling. |
| **Error recovery, i18n & Sage Flow UI** | **Verified by tests, static checks & web QA** | `AppErrorBoundary`, sanitized error copy on world banner, `en`/`hi` dictionary parity, PII-redacting observability, and theme-aware `FlowCard` variants verified across Light/Dark mobile viewports. |
| **Android native APK & Kotlin module compilation** | **Verified by local Gradle build** | `android/app/build/outputs/apk/release/app-release.apk` (`22 MB`, `arm64-v8a`) compiled cleanly in `5m 35s` with `DigitalWellbeingModule.kt`, `SevenAskWidgets.kt`, R8, and Hermes. |
| **Remote Supabase migrations & Edge Function deployment** | **Blocked on remote CLI deployment** | `20261213000300_focus_world_rooms_discovery.sql` (fixes live `get_world_activity` `DELETE` volatility error + includes open rooms without active presence) & `20261213000400_push_preferences_and_triggers.sql` & `send-push-notifications` await deployment via `supabase`/`deno`. |
| **Physical Android runtime verification** | **Blocked on hardware availability** | `adb devices` shows 0 attached devices/emulators. Device runtime for App Blocker, `BootReceiver`, exact-alarm behavior, snooze actions, push tokens, and home widgets remains unverified on hardware. |
| **Google Play Billing / RevenueCat** | **Blocked on external credentials** | `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` and store product IDs are not configured. |

---

## 2. Deployment & External Verification Checklist

1. **Apply pending Supabase SQL migrations** (specifically `supabase/migrations/20261213000100_phase2_room_visibility.sql`, `20261213000100_study_buddy_discovery.sql`, `20261213000200_push_outbox.sql`, `20261213000300_focus_world_rooms_discovery.sql`, and `20261213000400_push_preferences_and_triggers.sql`) to the remote project and deploy `supabase/functions/send-push-notifications`.
2. **Run two-account RLS & Realtime integration test** against deployed backend (private vs public rooms, country/city world rollups, `join_discoverable_focus_room`, follow/friend/group/journal/plan push events, blocked-user suppression).
3. **Install `android/app/build/outputs/apk/release/app-release.apk` on physical Android hardware** (`adb install android/app/build/outputs/apk/release/app-release.apk`):
   - Verify App Blocker (`UsageStats` + `AccessibilityService`), `FocusBootReceiver`, 4 Android home widgets, launcher shortcuts, study alarms, snooze/dismiss/mark-complete notification actions, and remote Expo push receipt delivery.
4. **Check `eas.json` / `app.json` slug alignment** (`"slug": "7ask"` vs project ID `"b95ed5cf-3356-49c0-bf4a-c7ea98d289f1"` registered under `"app"`) before running cloud EAS builds.
5. **Configure Play Billing / RevenueCat secrets** before shipping `7ask Plus`.

---

## 3. Classification Summary

- **Ready for local Android APK device testing:** **Yes.** Static gates (`63/63` unit tests, `0` TS errors, `0` ESLint errors, `19/20` `expo-doctor`), mobile web QA (`0` console/page errors across `320–430px`), and local `arm64-v8a` release APK (`22 MB`) all pass.
- **Ready for Google Play production release:** **Pending** Supabase migration/Edge Function deployment, multi-account RLS test, physical Android device runtime verification (alarms, notifications, widgets, Digital Wellbeing, 60 FPS profiling), and Play Billing setup.
