# Samsung physical acceptance

## 20 December 2026 · Samsung interactive run · NO-GO

The Samsung SM-E556B ran Android 16, API 36. I verified the installed ARM64 release-mode QA binary, version 1.0.0 (1), signed with the Android debug certificate. Its [SHA-256 and manifest](dev/installed.log) match the earlier ARM64 QA build. The Expo development client has the same package ID and a different certificate. It was not installed over this app. No data was cleared.

**The main risk is that Smart Shield can show Running while a restricted app remains visible.** All three mixed-window observations below require a product decision or a native fix before making broad claims about protection.

| Physical check | Observation |
|---|---|
| [Split screen](dev/split.log) | Calculator lost the overlay beside Settings in either order, including after swapping sides. Restoring fullscreen brought it back. This also reproduced for [study](dev/study.log), [hourly quota](dev/hourly.log) and [Quick Block](dev/quick.log). |
| [Pop-up view](dev/window-test.log) | A resumed freeform Calculator above Settings had no overlay while the service was running. Reopening fullscreen restored it. |
| [Chrome PiP](dev/pip.log) | A silent, locally served test video remained visible and its media time advanced after the independent timer started. Expanding Chrome restored the overlay. The local server logged time markers through GET paths. The 404 responses were from missing marker files, not the video. YouTube and scheduled activation were not exercised. |
| [Both panes restricted](dev/both.log) | An overlay appeared for Calculator and Chrome together. No proof of all touch bounds. |
| [Independent timer](dev/countdown.png) | A one-minute restriction ran without study. [Return Home](dev/countdown.log) released the launcher. Reopening Calculator blocked again. The last blocked sample was 06:10:34 and the first clear sample was 06:10:35 IST. |
| [Rapid switching](dev/rapid.log) | Overlay present on 10/10 Calculator samples and absent on 10/10 Settings samples at about 850 ms after launch completion. Does not rule out shorter interference. |
| [Study](dev/study-block.png) | Strict Focus appeared. Pause released Calculator, resume blocked it and end released it. A short study entry of 41 seconds and three test countdown completions may remain in local history. |
| [Limits](dev/open-limit.png) | Opening limit and [hourly group budget](dev/hourly.png) triggered. [Mindful opening](dev/mindful.png) displayed a delay. No proof of crossing a daily threshold. |
| [Temporary access](dev/exception.log) | Calculator stayed open, unblocked through the 56-second sample and blocked again at 63 seconds. |
| [Emergency exit](dev/emergency.log) and [notification Stop](dev/notification.log) | Both service and overlay were absent after each confirmed action. |
| [Cleanup](dev/cleanup.png) | Removed Calculator and Chrome from the initially empty selection, stopped Shield and verified normal [navigation](dev/cleanup.log). Left the permissions granted by the owner intact. |

## Scope and remaining work

[795-case ledger](FORTRESS_TEST_RESULTS.csv) records 9 passes, 3 failures, 6 partial checks, 2 owner-controlled blockers and 775 not run. These figures cover the predefined cases only. The 768 route combinations require exact launch paths. Explicit activity starts and window-manager commands are not counted as launcher taps, links or notification launches. The countdown PiP failure is additional to the three ledger failures.

**Verified on Android device / emulator** — Physical Samsung only, as above. No emulator results included.

**Verified on web only** — None. Chrome provided a local video on the phone.

**Verified by static inspection / unit tests only** — Source uses one display-wide overlay that yields to unselected and exempt windows. Prior JVM tests model that policy. They do not prove pane protection.

**Not verified** — Owner-controlled payment and emergency access, live permission revocation, all route variants, reboot, long-duration operation, offline sync, daily rollover, advanced Accessibility, production signing and the Expo development binary. No banking credentials, transactions or permission automation were used. A release remains blocked.

## Earlier observations

7ask · 20 December 2026 · **NO-GO** (QA build installed and verified on hardware; interactive blocking, payment flows, endurance runs, and production signing remain)

## Physical device verified
| Field | Value |
|---|---|
| Device | Samsung `SM-E556B` (`m55xqins`) |
| Android / SDK | `16` / `36` |
| One UI / SEP | `80500` (One UI 8.5) / `170500` |
| Build fingerprint | `samsung/m55xqins/m55xq:16/BP4A.251205.006/E556BXXS5DZK2:user/release-keys` |
| Display | `1080x2400` physical, density `450` (override `420`) |
| Storage | `/data` `104G` total, `84G` used, `19G` available (`82%`) |
| Battery | `94%`, USB powered, `36.0°C`, health Good (`2`) |
| Installed APK | `com.anonymous.APP` `1.0.0` (`versionCode=1`), QA release-mode (debug-signed), SHA-256 `3db1c49c9d84a30e6e9ca97de1305c1e51926e752d0d06cfc96bb31de740bbef` |
| Test apps detected | Instagram, YouTube, YouTube Music, Reddit, LinkedIn, Telegram, WhatsApp, WhatsApp Business, Chrome, Google Pay, PhonePe, Paytm |

## Separated verification results

| Scope | Result |
|---|---|
| **Verified on Android device (`SM-E556B`, Android 16)** | APK installed via `adb install -r` (`Success`). Cold launch without Metro: `552ms` (first launch), `449ms`, `302ms`, `337ms` (median `393ms`). Warm bring-to-front: `33ms`. `0` crashes/FATAL/ANR/JS errors in `logcat`. Standard build has `0` Accessibility services registered. Default permissions all denied until user opt-in (`GET_USAGE_STATS`, `SYSTEM_ALERT_WINDOW`, `POST_NOTIFICATIONS`, `ACCESS_COARSE_LOCATION`, `RECORD_AUDIO`). Protected apps (`com.android.settings`, `com.samsung.android.dialer`, `com.android.vending`) launched normally with `0` crash-buffer entries. |
| **Verified on web only** | None in this run. |
| **Verified by static inspection / unit tests only** | **167/167 Node tests passed** (`fail 0`, `9.57s`). `scripts/checkStandardApk.py` passed (QA mode). `apksigner verify` passed (v2, debug key). Merged manifest security audit completed. Secret scan confirmed `SUPABASE_SECRET_KEY` and `service_role` absent from APK. Previous run verified 50 Kotlin checks and 3,072 JVM simulated pane combinations. |
| **Simulated scenarios** | 3,072 JVM pane combinations (prior run; not physical Android window events). |
| **Not verified / requires physical user interaction** | Interactive permission grants (Usage Access, Appear on top, Notifications), live app blocking latency & overlay behavior across the 795-case baseline/matrix (device screen was asleep/dozing and sensitive permissions were not auto-granted via ADB), mixed-window split-screen & PiP physical checks, manual Google Pay / PhonePe / Paytm verification, offline/Supabase sync UI flows, endurance battery runs (15m–overnight), reboot recovery, Taskling UI flows, and production signing/AAB. |

## Evidence captured
- `qa/fortress/evidence/01_launch.png` (captured while device screen was dozing/asleep — unlock screen for interactive UI screenshots)
- `qa/fortress/evidence/launch_logcat.txt`
- `qa/fortress/evidence/crash_logcat.txt`
- `qa/fortress/evidence/crash_after_tests.txt` (`0` lines)
- `qa/fortress/evidence/meminfo_launch.txt`
- `qa/fortress/evidence/gfxinfo.txt`
- `qa/fortress/evidence/services.txt`
- `qa/fortress/evidence/accessibility.txt`
- `qa/fortress/evidence/merged_release_manifest_tree.txt`

