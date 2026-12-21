# Window Shield · Android 14+ QA

## Scope and safety

This opt-in QA variant keeps the Smart Shield foreground service and adds Window Shield. The standard APK excludes the extra service. The Android Accessibility permission is broad. The service is initially filtered to an invalid package, then subscribes to state changes from verified choices only while protection is active. It correlates selected package events with window IDs and geometry. It does not request node trees, titles, text, screenshots or gestures. No window data is sent to a server.

In Wellbeing, start Smart Shield, choose Review Window Shield, read the disclosure and opt in. The phone owner must manually enable 7ask Window Shield in Android Accessibility settings. Do not change security controls. If the OS refuses access, record the restriction and stop. If banking compatibility is affected, turn off the optional service and stop Smart Shield. The notification Stop action remains available. Turning off Window Shield does not erase Smart Shield settings.

## Intended behavior

The ordinary full-screen block retains passes and emergency exit. Other supported layouts use a SurfaceControlViewHost attached to the selected Android window, with a new cover on size change. Unknown IDs and stale observations are excluded. New activity events can be necessary after enabling the service. Window IDs are not inferred from app titles. If the OS does not supply usable events, the corresponding pane can remain accessible. A cover is not evidence that video or audio stopped. PiP controls and OS-level interactions can behave differently on Samsung.

## Required physical evidence

1. Verify the installed APK hash, owner consent, foreground service and optional service connection. Never treat these alone as a passing restriction.
2. Use non-sensitive test content. Keep banking, payment, sign-in, security, emergency and system apps out of the target list. Use Calculator as an allowed control. Do not send messages or trigger transactions.
3. Test both split positions, resizing, side swaps, two restricted apps and an allowed pane beside a restricted one. Check actual covered pixels and input inside each pane. Verify allowed taps and keyboard access.
4. Repeat for pop-up front and behind, movement, minimum size, resize, rotation, minimize, maximize, bubble and relaunch. Check no rectangle remains over another app after the target closes.
5. With a local video, test a restricted player already pinned when a rule starts, move and expand it and verify both input and playback. Separately pair an allowed PiP with a restricted app. Record audio continuation separately.
6. Check rule expiry, temporary access ending in place, breaks, emergency stop, permission loss, service disable, screen lock and profile changes. Restore original selections and permissions. Log any consumed real pass.
7. For the guided matrix use scripts/samsung_shield_check.py with --window-qa and the pinned local APK followed by --matrix all. Each of the 768 generated combinations needs its own observation. Unavailable paths remain unverified.

## Verification boundaries

Local tests cover 80 synthetic layouts with reordered windows, different sizes, missing identities, active exceptions and stale observations. They cannot demonstrate that an Android overlay intercepts input, survives a Samsung transition, or suppresses playback. The earlier c8ce5c2b physical results apply only to the standard version. No web testing is applicable.

## Candidate 4c1279bb · 20 December 2026

- File: android/app/build/outputs/apk/qa-verified/7ask-window-qa-4c1279bb.apk
- SHA-256: 4c1279bb7c158d36ba888cc0c635f7971259c085f1e2adf83b68c79f72616c76
- 31,091,095 bytes, arm64-v8a, com.anonymous.APP 1.0.0 (1), target API 36, release mode, existing QA signature. No production approval.
- Static and local tests passed: 173 JavaScript tests, TypeScript, Expo lint, 62 Kotlin checks, 3,072 resumed-pane combinations, 80 synthetic layout permutations, seven package and privacy checks. The APK checker resolved the actual compiled service resource and verified the expected QA signer.
- Physical candidate tests: zero. USB enumeration showed SAMSUNG_Android. ADB reported no devices and failed to create the macOS interface plug-in (e00002be). The execution policy denied an elevated ADB restart. No installation, accessibility grant, changes to phone permissions or app tests were made in this run. No web or emulator tests.
- Verdict: hold. All four reported window issues require a physical retest. Do not carry results forward from older APKs.
