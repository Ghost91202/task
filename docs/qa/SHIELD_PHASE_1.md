# 7ask Digital Wellbeing · Phase 1

## What changed

The standard development, preview and production builds intentionally omit the accessibility service. Only the internal Shield build can enforce blocking. The old boot receiver cleared countdowns and paused enforcement indefinitely after a restart or a clock change. Pausing Shield also erased focus and countdown deadlines. The app picker queried launcher apps but then rejected every package outside a fixed catalog.

- The native Android service checks selected packages against one Kotlin rule evaluator. A five-minute exception takes priority. Manual blocking lasts until switched off. Timed rules report the latest end among rules currently active for the app. The next matching event evaluates all rules again.
- Countdown deadlines use elapsed time within the same boot and wall time after a restart. The allowed range is 1–1440 minutes. Changing the device clock while it is powered off can affect the fallback. Pause keeps the original deadlines running. Turning off protection clears native rules and consent.
- The active profile supplies the app group, optional subject, break preference, daily limits, manual switch, schedules and feedback style. Bedtime and exam presets populate an editable schedule. Save the schedule to activate it. A group change during blocking requires confirmation. Only one profile applies at a time.
- Discovery uses eligible launcher entries, package and label checks, system roles, app services, UPI handlers and installation timestamps. The picker supports app and package search, selection, category and usage filters. Recent and frequent use are based on today's local Android events when permitted.
- The Android service returns Home and displays a short message. Returning to 7ask within 30 seconds can show the app icon, reason, remaining time, details, a five-minute exception and a pause option. No activity is launched over another app.
- Changes are local to the Android module, its TypeScript bridge, timer, profile repository and UI. Existing SQLite history and profile storage are retained. No database migration, new runtime permission, new external dependency or cloud sync was added. The advanced manifest adds a scoped UPI intent query.

## Verification

### Verified on Android device / emulator

None. ADB could not start its listener in this environment. No device screenshots or installation results are available.

### Verified on web only

None. The picker and service require Android.

### Verified by static inspection / unit tests only

- 136 Node tests passed. TypeScript and Expo lint passed.
- The main and advanced Kotlin sources compiled together against the local Android SDK, Expo classes, AndroidX and existing generated resource and build configuration files.
- Standalone JVM tests passed for countdown boundaries, overlap, exceptions, manual and daily rules, midnight, recurring windows, time zones, simulated clock changes and cross-boot deadline calculation.
- Expo Android bundle export passed. The export contains JavaScript and assets. A complete Gradle APK build and installation remain outstanding.

Run these commands at the repository root. The standalone test uses a JDK and Kotlin compiler.

```sh
npm run test
npx tsc --noEmit
EXPO_NO_TELEMETRY=1 npx expo lint
EXPO_NO_TELEMETRY=1 npx expo export --platform android
workdir=$(mktemp -d)
kotlinc modules/digital-wellbeing/android/src/main/java/expo/modules/digitalwellbeing/RestrictionEngine.kt tests/android/RestrictionEngineTest.kt -include-runtime -d "$workdir/rules.jar"
java -jar "$workdir/rules.jar"
```

### Not verified

Physical recovery, package eligibility on OEM Android builds, service activation, blocked launch behavior, battery, latency and bank compatibility require real devices. An operating system force-stop can prevent the service and receivers from running. Reopen 7ask and verify permissions. A stale or missing usage sample may postpone daily-limit enforcement until a later selected window event. A timer callback never redirects from a remembered app. Split-screen, picture-in-picture and an app already open when a rule begins may receive no suitable event.

Android app metadata cannot identify every financial app. Review selections, especially after bulk selection. Keep Play Protect and OEM protections enabled. Leave payment and identity apps unselected. Some providers reject any enabled accessibility service. Pause suppresses rules, but turning off Advanced Protection and checking Android Accessibility settings may be necessary. Do not test with payment credentials or a real emergency call.

## Build and installation

Use the project's existing EAS account and Android signing key. This internal APK targets ARM64. Download the artifact from the completed build as 7ask-shield.apk in Downloads. Use an authorized test device with USB debugging enabled.

```sh
npx eas-cli@latest build --platform android --profile shield-internal
adb devices
adb install -r "$HOME/Downloads/7ask-shield.apk"
```

If signatures differ, retain the existing installation and rebuild with the matching key. Do not uninstall or clear data. Open Focus → Wellbeing, choose eligible apps, review the disclosure and enable Distraction Shield only if Android permits it. Check the verified count before testing. A standard preview build supports voluntary timers.

## Device test matrix

Every row is pending. Run on a Samsung phone and a second Android manufacturer where available. Record model, OS, build, observed time and evidence for each result. Use only test accounts and harmless apps.

| Scenario | Procedure and expected result |
| --- | --- |
| Independent timer | Select a reader and a game. Start a 120-minute countdown without focus. Both should redirect. Run and end a 25-minute study session. Both should remain restricted for the remaining 95 minutes and release at expiry. |
| Short, long and custom durations | Try 1, 5, 137 and 1440 minutes. Compare displayed end with actual time. Confirm 0 and 1441 are rejected. End early and verify only the countdown ends. |
| Quick Block and manual | Block one app, then enable manual for the group. End Quick Block. Both apps should still be blocked. Switch manual off and verify unrelated schedules remain active. |
| Study breaks | Run a matching subject, a different subject and a break with each break setting. Check pause, resume, extension and early end. Verify countdown behavior independently. |
| Schedules | Save two overlapping weekday windows and a Monday 23:00–07:00 window. Check Monday night, Tuesday morning and Tuesday 07:00. Change time zone and clock. Verify local schedules and original countdown duration. |
| Daily usage | Grant Usage Access, reach the configured limit and reopen the app. Test again after midnight and after revocation. Check an already-open app separately and record any delayed enforcement. |
| Selection changes | Search names and package IDs, compare identical labels, select multiple apps, filter by recent and frequent usage, clear, add and remove during an active rule. Update, uninstall and reinstall a test app. A new installation must require explicit selection. |
| Lifecycle | Repeat while offline, minimized, removed from Recents, locked and unlocked, after process death, reboot, battery saver and Doze. Record force-stop separately. Verify service health on return. |
| Launch paths | Try Home, drawer, Recents, notification, deep link, browser link, share sheet, split-screen and picture-in-picture. Check for redirect loops and stale redirects after switching apps. |
| Recovery and privacy | Verify settings, launcher, keyboard, phone, emergency dialer, authenticators and banking apps remain accessible. Check pause, exceptions, service disable, permission revocation and account switch. Confirm no private content is collected. |
| Feedback | Try each style, return promptly after a redirect, check icon, mode, remaining duration, timer and details navigation. Repeat after 30 seconds. Check for expired feedback. |
