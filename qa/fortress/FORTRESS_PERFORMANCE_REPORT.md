# Performance and battery

## Samsung interactive update · 20 December 2026

[Initial frames](dev/baseline-metrics.log) and [later frames](dev/frame-end.log) came from the same Samsung QA run. The later Android gfxinfo snapshot recorded 829 janky frames out of 20,594 (4.03%), median 9 ms and p95 17 ms. Baseline process PSS was 219,039 KB. During the [countdown](dev/countdown.log) it was 216,035 KB. These snapshots do not establish battery impact or a memory trend. The [556 ms cold launch](dev/calculator-baseline.log) was Calculator, not 7ask. No detection-latency percentile is available.

## Earlier observations

7ask · 20 December 2026 · **Partial (launch & baseline memory measured on SM-E556B; blocking latency & sustained battery runs pending)**

## Measured on physical device (`SM-E556B`, Android 16, One UI 8.5)
| Metric | Measured value | Notes |
|---|---|---|
| APK size (`arm64-v8a`, R8 + shrunk resources) | `27,845,939` bytes (`26.56 MiB`) | `app-release.apk` |
| First cold launch after install (`am start -W`) | `552 ms` (`WaitTime: 557 ms`) | No Metro server |
| Cold launch #1 (after `force-stop`) | `449 ms` (`WaitTime: 451 ms`) | `LaunchState: COLD` |
| Cold launch #2 (after `force-stop`) | `302 ms` (`WaitTime: 304 ms`) | `LaunchState: COLD` |
| Cold launch #3 (after `force-stop`) | `337 ms` (`WaitTime: 339 ms`) | `LaunchState: COLD` |
| Warm bring-to-front (from Home) | `33 ms` (`WaitTime`) | Top-most instance reused |
| Launch memory (`dumpsys meminfo`) | `TOTAL PSS: 86,361 KB` (`84.3 MiB`) | `TOTAL RSS: 183,352 KB`, Native Heap `17.6 MB`, Dalvik Heap `9.9 MB`, Graphics `68 KB` |
| Initial `gfxinfo` | `1` frame rendered (`113 ms` P50/P90/P95/P99) | Screen was dozing/asleep during capture; re-measure interactively |

## Not yet measured (requires active Smart Shield + unlocked screen)
- Foreground detection latency (`min`, `median`, `P95`, `max`) using native timestamps
- Blocking overlay rendering & removal latency
- Native rule evaluation time
- Sustained battery/CPU/memory runs: `15 min`, `30 min`, `60 min`, `120 min`, and overnight
- Active UI `gfxinfo` frame stats across Digital Wellbeing screens
