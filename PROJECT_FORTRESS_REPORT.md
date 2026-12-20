# Project Fortress · Android engineering report

## Latest physical verification · 20 December 2026 · NO-GO

See the [Samsung interactive report](qa/fortress/FORTRESS_PHYSICAL_DEVICE_TEST_REPORT.md) and [case ledger](qa/fortress/FORTRESS_TEST_RESULTS.csv). Mixed split screen, pop-up and pre-existing PiP bypasses were reproduced on hardware. The service yields to allowed windows and cannot identify all playing PiP surfaces. Fullscreen recovery, timed release, study pause/resume and both stop controls worked in the recorded checks. The tested build was debug-signed QA. The separate Expo client has a different signer. The earlier preflight blockers below are historical.

## Earlier observations

**Release decision — hold.** This is partial implementation. No APK or production certification is included. Do not rely on this build for emergency or financial access until tested on hardware.

## Findings

The standard build had no enforcement service. Its owner setter reset preferences even for the same user, configuration returned accepted packages without saving native rules, the manifest removed overlay permission and the dashboard required Accessibility. A timer could keep ticking while no engine was able to intervene. These are source-level findings. Neither Samsung’s restricted-settings screen nor a banking freeze was reproduced. Keep Play Protect enabled.

## Changes and operating model

- Phase 1–3. The standard module now declares a private special-use foreground service. Explicit opt-in, Usage Access, Appear on top and visible notifications are required by this implementation. Android 8+ only. The advanced variant retains the separate Accessibility implementation. No screen text is collected. Existing package, role, UPI-handler and installation-stamp checks run before showing a shield. These heuristics cannot identify every sensitive app. Usage events may arrive late. The visible overlay has a short timeout renewed by the worker. An emergency stop and notification action remain available.
- Phase 4–6. Select eligible apps in Digital wellbeing → Applications. In Overview grant each permission, then start Smart Shield. Start a countdown independently, enable manual or study blocking, create recurring windows or set limits. The shared schedule parser and native rule evaluator cover overnight windows, exceptions and expiry. The four break delays control the wait before a one-minute exception. Mindful opening permits five minutes after confirmation. Profile budgets use local-day and clock-hour activity events. Counts are estimates, especially during multi-window use, midnight carryover, screen changes and device restarts.
- Phase 7–8. Retained the optional filtered Accessibility build. No verified app-version adapters for Shorts, Reels or browser URLs. No VPN or domain filtering delivered. No traffic is inspected. These remain separate work requiring native integration and compatibility tests.
- Phase 9–12. Account-local profile settings in AsyncStorage feed native SharedPreferences. No database migration, cloud upload of app selections or cross-device enforcement. Added Smart Shield permission controls, live service status, budget and mindful settings, a scrollable blocking surface, remaining time, a Playful Taskling message and daily intervention counting. Existing dashboard, app picker and local history retained. No full redesign, adaptive companion, new trends or benchmark measurements.
- Phase 13–14. See verification below. No force-stop bypass. Sticky restart is best effort. Start manually after reboot. Screen-off and inactive windows skip usage queries. Active targets are rechecked, with a short usage cache. Poll intervals are implementation parameters, not measured latency. A delayed or missing event can miss a block or briefly cover another app. A restriction beginning while an app is already open may require reopening it. Stop protection before investigating a payment conflict.

## File inventory

New native sources in modules/digital-wellbeing/android/src/main include AndroidManifest.xml and java/expo/modules/digitalwellbeing/{SmartShieldService,ScheduleParser,UsageWindow}.kt. Updated DigitalWellbeingModule.kt, Shield.kt and the advanced FocusRestrictionAccessibilityService.kt. Updated app.json and the local generated Android manifest, modules/digital-wellbeing/index.ts, utils/shieldProfiles.ts, repositories/shieldProfiles.ts and components/wellbeing/{ShieldSetup,WellbeingCenterPanel}.tsx. Updated tests/selectiveShield.test.mjs and added tests/fortress.test.mjs and tests/FortressRules.kt.

## Remaining scope

No full commitment lock, PIN, partner approvals, override history, custom delays, weekly/continuous quotas, date ranges, calendar/location triggers, allow-only launcher, PiP, DND integration or synchronized rules. No guarantee of enforcement after OEM termination, permission revocation or force-stop. Strictness labels describe break delays only. No new paywalls.

## References

- [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/)
- [Android foreground service types and special-use review](https://developer.android.com/develop/background-work/services/fgs/service-types)
- [Android restricted settings](https://support.google.com/android/answer/12623953)

## Release checklist

1. Build a fresh standard binary with the project's Android SDK and JDK using `cd android && ./gradlew :app:assembleDebug`. For a configured preview account use `npx eas-cli@latest build --platform android --profile preview`. Inspect the merged release manifest for the special-use subtype, absence of Accessibility in standard and no broad package visibility. Review foreground service and overlay disclosures and complete Play Console declarations before distribution.
2. Test with Play Protect on and Accessibility off on Samsung One UI and stock Android. Deny each permission, grant it, revoke it while blocking, disable the notification channel and restart the app. Verify honest status, visible stop, no crash and no overlay after revocation.
3. With one selected app, test launcher, recents, links, notifications, rapid switches, lock/unlock, split screen and PiP. Switch to dialer, emergency interface without placing a call, settings, authenticator, keyboard, banking and UPI test screens. Any stale overlay or blocked input is a release blocker.
4. Test offline countdown expiry, manual stop, break expiry, exceptions, day rollover, DST, timezone changes, duplicate activity events, profile swaps, reinstall, logout, reboot and process recreation. Confirm no rules leak across accounts. Verify timers without permissions still work.
5. Measure p50/p95 detection and removal time, false positives, CPU, memory and battery on idle and active runs. Compare with Shield disabled. No measured device figures are available.

## Verification

- **Verified on Android device / emulator** — None.
- **Verified on web only** — None.
- **Verified by static inspection / unit tests only** — TypeScript and Expo lint exited successfully. All 167 Node tests passed after adding group budgets. Expo exported the Android JavaScript bundle during implementation. All three source manifests parsed as XML. Eleven standalone Kotlin/JVM checks passed, including shared usage, duplicate events, overnight schedules and countdown expiry.
- **Not verified** — Android compilation, APK install, service lifecycle, overlay removal, payment safety, Play review, performance and device compatibility. Gradle could not open its wrapper lock and the writable-cache retry failed on a local socket restriction. Correction after the device check: SDK 37 and ADB 37.0.4 are installed in /opt/homebrew/share/android-commandlinetools. The shell could not start or connect to the ADB listener.

## Samsung multi-window follow-up

**Release remains blocked.** USB enumeration saw a Samsung Android handset. ADB failed before device enumeration on both its normal listener and local filesystem socket. Android Studio was in the setup wizard downloading components. No APK was installed and no physical scenario has been marked passed. Both pre-existing APKs predate Smart Shield. The local release variant uses a debug signing key. Use a verified production signing configuration for distribution.

The previous single foreground package was overwritten when a second activity resumed. ResumedWindows.kt now tracks package and activity pairs in memory and removes the matching activity on pause or stop. It clears observations on lock and shutdown. Validation uses the age of the initial observation, including time spent querying rules. The dashboard explains the remaining limitations.

**Known bypasses.** The service withholds its display-wide overlay when it observes another unselected or exempt resumed package. This deliberately prioritizes access to sensitive apps. A paused PiP player can keep playing. Android may omit a focus transition, and two instances of the same activity can be indistinguishable. A live service alone does not establish protection. See [Android multi-resume](https://developer.android.com/develop/ui/views/layout/support-multi-window-mode#multi-resume) and [PiP lifecycle](https://developer.android.com/develop/ui/views/picture-in-picture).

### Physical run

From the repository root in a Mac terminal with access to ADB, use these commands. The second command builds a local release-mode APK, attempts an in-place install on a single authorized Samsung and prompts for 27 observations. It never falls back to uninstalling, downgrading or changing system permissions. Skip the build flag to use an already verified current install. Do not disable Play Protect or enter any financial information.

```sh
python3 scripts/samsung_shield_check.py --preflight
python3 scripts/samsung_shield_check.py --build-install
```

Record actual results locally in the timestamped CSV. A failed or skipped case is not a pass. Repeat across Android versions, both window orders, manual blocking, study, schedules, independent timers, usage limits and exceptions. Include the same phone with a production-signed build before release.

- **Verified on Android device / emulator** — No app scenarios. USB detection only.
- **Verified on web only** — None.
- **Verified by static inspection / unit tests only** — 167 Node tests passed. The Python runner parsed and its 27 distinct cases loaded. The updated standard Kotlin module compiled against SDK 37 using the local Kotlin compiler and cached project dependencies. All 11 rule and usage checks and 28 simulated window-state checks passed on the JVM. TypeScript and Expo lint exited successfully.
- **Not verified** — Installation, interaction with Samsung One UI, payments, lock screen, power management, overnight operation and user-visible enforcement.

## Split-screen budget follow-up · 20 December 2026

Smart Shield previously checked for a block across multiple apps before evaluating quotas. It now uses the same usage snapshot to evaluate every visible selected package. A shared budget can block both panes. A package with an active exception, an unselected package or an allowed pane prevents the display-wide overlay. Usage estimates and Android event delivery limitations still apply.

- **Verified on Android device / emulator** — None. Samsung preflight stopped before device enumeration because ADB could not open a local listener.
- **Verified on web only** — None.
- **Verified by static inspection / unit tests only** — 167 Node tests, 11 JVM rule and usage checks and 35 JVM window checks passed. TypeScript, Expo lint, standard Kotlin source compilation with SDK 37 and cached dependencies, and Expo Android bundle export passed.
- **Not verified** — APK assembly, installation and all 27 physical scenarios, including payment and emergency access. Gradle could not write its wrapper lock. With a writable cache the build failed while opening a local socket. Release remains on hold.

## Production acceptance follow-up · 20 December 2026

**Hold release.** The USB device tree showed a Samsung phone. ADB listener startup failed before authorisation or installation. The offline Gradle release build failed to initialise a local socket even with a fresh writable cache. Both existing local APKs have debug certificates. The release APK lacks the overlay permission and the old QA APK includes Accessibility. Neither contains SmartShieldService. The local release configuration still uses debug signing.

The standard checker now requires the private Smart Shield special-use service, disclosure property and permissions. It rejects Accessibility and broad package visibility. Use --production-sha256 with the expected public certificate fingerprint for production verification. Without it the check is for QA only. The phone runner checks the installed single APK and records its digest. Split APK installations require separate validation.

Run from the project root on a Mac with ADB access. Keep Play Protect enabled. Use only non-sensitive test apps and stop immediately if any allowed, emergency or payment screen loses input. Never enter payment details. No uninstall, data reset or downgrade is part of the runner.

1. Run `python3 -B scripts/samsung_shield_check.py --preflight` with one authorised Samsung attached.
2. For QA only, run `python3 -B scripts/samsung_shield_check.py --build-install` to build, verify and attempt an in-place update. For a separately installed production candidate run `python3 -B scripts/samsung_shield_check.py --production-sha256 "$RELEASE_CERT_SHA256"` instead. Do not substitute the debug fingerprint.
3. Run the 27 baseline checks, then repeat with `--matrix all` or individual groups manual, timer, study, schedule, daily, shared, hourly and opens. Keep the same certificate option on each production run. The guided matrix has 768 prompts. Use --list to preview. Record unavailable combinations as skipped and review them separately. Restore original settings after each group. Never count skipped or missing observations as passes.
4. A mixed allowed/restricted split can still expose restricted content. The overlay is display-wide and must yield to allowed windows. Paused PiP playback, missing usage events, identical activity instances, long pauses and OEM power restrictions remain risks. A missed restriction is a failure even when the service is running.

The worker now wakes at the break deadline instead of sleeping a full extra polling interval. It rebuilds recent activity after clearing observations for a short pause. The bounded history still cannot guarantee detection of an app left open for a long time.

- **Verified on Android device / emulator** — No app interactions. USB enumeration only.
- **Verified on web only** — None.
- **Verified by static inspection / unit tests only** — 167 Node tests, 46 baseline Kotlin checks, 4 break timing checks, 3,072 generated pane state combinations and 4 Python checks passed. Both stale APKs were rejected.
- **Not verified** — All 795 physical prompts, actual OEM event delivery, payment compatibility, installation, production signing and APK assembly.

Final local checks passed for the updated standard Kotlin sources against SDK 37, TypeScript and Expo lint. The repeated Samsung preflight could not start ADB.
