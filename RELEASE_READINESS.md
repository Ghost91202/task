# 7ask — Release Readiness & Quality Gate Report (`RELEASE_READINESS.md`)

## 19 December 2026 · Release decision

**Hold store submission.** The standard profile excludes the advanced Accessibility service. The internal Shield QA variant demonstrated study-only blocking of Instagram on a Samsung running Android 16. [Device results and test limits](QA_REPORT.md) supersede the older counts below.

- Optimized ARM64 standard release built with R8 and resource optimization. The 25,594,899-byte APK passed the packaged checks. The AAB passed ZIP, manifest, ABI and signature verification with a self-signed certificate warning. Both artifacts are locally debug-signed.
- The local standard smoke APK targets API 36 and contains ARM64 code. Manifest, widget, signature and DEX checks passed. The local signing certificate is Android Debug.
- Confirm the intended store application ID and version code before distribution. The current values are `com.anonymous.APP` and `1`. Changing the application ID creates a different Android installation.
- Reconcile the 21 Expo Doctor dependency differences against the lockfile, then rerun the native checks. Verify the remote production signing setup and test the store-signed artifact on supported devices.
- Staging multi-account isolation, billing, store disclosures and the backend rollout remain unverified in this pass. No submission or cloud deployment was performed.
- Keep the advanced service in the internal profile. A store release with Accessibility-based blocking would need separate review and testing.


**Date:** 2026-12-13
**Codebase:** Expo SDK 58 (`~58.0.23`), React Native `0.88.1`, Expo Router, SQLite, Supabase, Kotlin Digital Wellbeing & AppWidget module (`modules/digital-wellbeing`)

---

## 1. Release Blockers Status

| Gate / Blocker                                               | Status                                           | Evidence & Notes                                                                                                                                                                                                |
| ------------------------------------------------------------ | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Offline-first personal storage & drafts**                  | **Verified in code & unit tests**                | Additive SQLite schema, `accountTransaction` mutex, `importGuestHistory`, draft recovery across tasks, exams, study plans, journals, and posts (`utils/draftStorage.ts`).                                       |
| **Realtime crash elimination (`FocusRoomPanel` & channels)** | **Verified by unit tests & web runtime**         | Monotonic channel generations + single pre-subscribe listener registration in `RoomRealtimeManager` & `managedChannel.ts`. Zero `postgres_changes after subscribe()` errors across repeated navigation.         |
| **Local reminders & recurring alarms engine**                | **Verified by unit tests & web UI**              | `reminderEngine.ts` + `reminderSchedule.ts` + `/alarm-editor` + `/notifications-settings` support monthly/custom-weekday/weekend clamping, canonical snooze dedupe, dismiss, and task/exam interval scheduling. |
| **Error recovery, i18n & Sage Flow UI**                      | **Verified by tests, static checks & web QA**    | `AppErrorBoundary`, sanitized error copy on world banner, `en`/`hi` dictionary parity, PII-redacting observability, and theme-aware `FlowCard` variants verified across Light/Dark mobile viewports.            |
| **Android native APK & Kotlin module compilation**           | **Needs JDK recompile for Share Studio helpers** | Earlier `22 MB` `arm64-v8a` APK compiled; `writeTempShareImage` & `saveGalleryShareImage` added in `DigitalWellbeingModule.kt` await local JDK / EAS build verification.                                        |
| **Remote Supabase migrations & Edge Function deployment**    | **Blocked on remote CLI deployment**             | `20261213000100`–`20261213000500` (including messaging, room timer/chat, reactions, polls, engagement RLS) & updated `send-push-notifications` await deployment via `supabase`/`deno`.                          |
| **Physical Android runtime verification**                    | **Blocked on hardware availability**             | `adb` and JDK unavailable in environment. Device runtime for DM quick-reply notifications, Share Studio native export, App Blocker, `BootReceiver`, alarms, and widgets remains unverified on hardware.         |
| **Google Play Billing / RevenueCat**                         | **Blocked on external credentials**              | `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` and store product IDs are not configured.                                                                                                                                  |

---

## 2. Deployment & External Verification Checklist

1. **Apply pending Supabase SQL migrations** (`20261213000100` through `20261213000500_messaging_social_upgrade.sql`) to the remote project and deploy `supabase/functions/send-push-notifications`.
2. **Run two-account RLS & Realtime integration test** against deployed backend (DMs, message requests, group chats, read receipts, reactions, polls, challenges, shared room timer/chat, blocked-user suppression).
3. **Compile & install Android build on physical hardware** (`./gradlew assembleRelease` or `npx eas-cli@latest build -p android`):
   - Verify DM Quick Reply / Mark Read / Mute push actions, Share Studio PNG/JPEG export, App Blocker (`UsageStats` + `AccessibilityService`), `FocusBootReceiver`, 4 Android home widgets, launcher shortcuts, and 60 FPS scrolling.
4. **Check `eas.json` / `app.json` slug alignment** (`"slug": "7ask"` vs project ID `"b95ed5cf-3356-49c0-bf4a-c7ea98d289f1"` registered under `"app"`) before running cloud EAS builds.
5. **Configure Play Billing / RevenueCat secrets** before shipping `7ask Plus`.

---

## 3. Classification Summary

- **Static, Unit & Mobile Web Readiness:** **Passing.** `75/75` unit tests, `0` TS errors, `0` ESLint errors/warnings, Android (`2,329` modules) & Web (`1,906` modules) exports pass, and mobile web QA passes across `320–430px`.
- **Ready for Google Play production release:** **Pending** Supabase migration (`20261213000100`–`000500`) & Edge Function deployment, multi-account RLS/messaging test, JDK/EAS Android APK build & physical device runtime verification, and Play Billing setup.
