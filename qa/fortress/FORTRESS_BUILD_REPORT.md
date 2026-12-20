# Build and installation record

## Samsung interactive update · 20 December 2026

The installed APK matched SHA-256 3db1c49c9d84a30e6e9ca97de1305c1e51926e752d0d06cfc96bb31de740bbef. Its verified copy is at `android/app/build/outputs/apk/qa-verified/7ask-arm64-qa-3db1c49c.apk`. The generic release output has since changed to a different multi-ABI APK. The EAS development build c6ed6883-1e6a-4302-aaef-1a4821d4c813 uses a different certificate and was not substituted. No production candidate certified.

## Earlier observations

7ask · 20 December 2026 · **NO-GO (production signing & manual physical gates pending)**

## Environment blockers resolved
- **ADB:** Located at `/Users/zarvis/Library/Android/sdk/platform-tools/adb` (version `37.0.3-16887417`). Not previously on default `PATH`.
- **Java / Gradle:** Homebrew OpenJDK `17.0.21.1` located at `/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home` (Android Studio JBR is Java `25.0.4.1`). Gradle `9.4.1` works with JDK 17.
- **Android SDK:** `/Users/zarvis/Library/Android/sdk` with `build-tools` (`36.0.0`, `37.0.0`), `platforms/android-37.0`, and `ndk/27.1.12297006` (installed during build).
- **Stale lock:** Initial resumed build hit `buildLogic.lock` from a canceled daemon; resolved cleanly with `./gradlew --stop`.

## Release-mode QA test candidate (NOT production-signed)
Built via `SEVENASK_SHIELD=standard ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --no-daemon`.

| Field | Value |
|---|---|
| Artifact path | `android/app/build/outputs/apk/release/app-release.apk` |
| Build type | `release` (standard Smart Shield, `SEVENASK_SHIELD=standard`, `arm64-v8a`) |
| Application ID | `com.anonymous.APP` |
| Version name / code | `1.0.0` / `1` |
| SDK versions | `minSdk=24`, `targetSdk=36`, `compileSdk=37` |
| JS engine / bundle | Hermes enabled, production JS bundle (`2,461` modules, no Metro required) |
| Minify / shrink | R8 enabled (`minifyReleaseWithR8`), resource shrinking enabled |
| File size | `27,845,939` bytes (`26.56 MiB`) |
| SHA-256 checksum | `3db1c49c9d84a30e6e9ca97de1305c1e51926e752d0d06cfc96bb31de740bbef` |
| Signing scheme | APK Signature Scheme v2 (`apksigner verify` passed) |
| Signer DN | `CN=Android Debug, OU=Android, O=Unknown, L=Unknown, ST=Unknown, C=US` |
| Signer SHA-256 | `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c` |
| Production signer status | **NOT verified** — uses repo `debug.keystore`; NOT a final production artifact |
| Production AAB | Not generated (authorized production signing credentials not configured locally) |
| Build completion time | `2026-12-20 05:31 IST` (`BUILD SUCCESSFUL in 35m 35s`) |

## Automated APK & security checks (`scripts/checkStandardApk.py`)
- **Passed** (QA mode, debug signer explicitly flagged as unverified for production).
- No `QUERY_ALL_PACKAGES`, `BIND_ACCESSIBILITY_SERVICE`, `FocusRestrictionAccessibilityService`, `FocusBootReceiver`, `READ_EXTERNAL_STORAGE`, or `WRITE_EXTERNAL_STORAGE`.
- Private `expo.modules.digitalwellbeing.SmartShieldService` present (`exported=false`, `foregroundServiceType=specialUse`, `PROPERTY_SPECIAL_USE_FGS_SUBTYPE`).
- All 6 AppWidgetManager providers present with provider metadata.
- `debuggable` absent (false); `usesCleartextTraffic` absent (default false); `allowBackup=true` (review recommended before production).
- Only `MainActivity`, `FirebaseInstanceIdReceiver`, and `ProfileInstallReceiver` are exported.
- **Secret scan:** `SUPABASE_SECRET_KEY` is present in `.env` (unprefixed) and confirmed **absent** from APK `.bundle`, `.js`, `.json`, `.xml`, and `.dex` entries. Literal `service_role` string confirmed **absent**.

## Physical installation (Samsung SM-E556B)
- `adb install -r android/app/build/outputs/apk/release/app-release.apk` → **`Performing Streamed Install` / `Success`**.
- Clean install (no prior `com.anonymous.APP` package present; no data lost).
- Note: `dumpsys activity services` shows a stale `DEAD` connection record for previously uninstalled `com.anonymous.APP.shieldqa/expo.modules.digitalwellbeing.FocusRestrictionAccessibilityService`. Not part of this build.
- Device: Samsung `SM-E556B` (`R9ZX7015ZDZ`), Android `16` (SDK `36`), One UI `8.5` (`80500`), `1080x2400`, `19G` free on `/data`, battery `94%` (USB powered).
