# Open defects and verification blockers

## Samsung interactive update · 20 December 2026

**F04 and F05 confirmed on Samsung SM-E556B, Android 16.** Mixed split and pop-up windows lost enforcement. Chrome PiP continued during a countdown. Fullscreen restored blocking. Keep both defects open. F01 is resolved for this device. F02 no longer prevents testing the installed QA binary. F03 and F06 remain open. See the [interactive report](FORTRESS_PHYSICAL_DEVICE_TEST_REPORT.md).

## Earlier observations

7ask · 20 December 2026 · **NO-GO**

| ID | Priority | Finding and reproduction | Disposition and retest |
|---|---|---|---|
| F01 | Blocking | Samsung preflight fails at ADB listener with operation not permitted | Retry from a permitted local Terminal. No phone test yet. |
| F02 | Blocking | Gradle wrapper cannot write its lock. Writable-cache run fails at FileLockContentionHandler socket. | Build in a permitted environment, inspect merged standard manifest and verify APK before installing. |
| F03 | Blocking | Local release uses debug signer. Both historical APKs fail standard checks. | Require authorized production identity and repeat verification on final artifact. |
| F04 | High | Mixed panes can leave selected content usable. Open selected and allowed apps in either order. | Known design limitation. Test divider, swaps, dismissal and return to full screen. |
| F05 | High | Paused PiP may keep playing when the rule begins. | Test entry before and during rule, resize, rotation, expansion and dismissal. |
| F06 | Critical risk | Prior user report of payment freezes remains unverified. | Hold release pending owner-controlled safety tests. Stop at first interference. |
| F07 | High | SDK 37 printed V2 Signer while fingerprint checker recognized numbered signers only. | Parser updated. Regression fixtures pass for both formats, duplicate schemes, debug and mismatched digests. Authorized production APK still required. |
| F08 | High | Previous break code waited a full minute even close to expiry. | Earlier fix passed four JVM boundary cases. Retest expiry on hardware with target open. |

F04 and F05 are risks from the implementation, not fresh physical reproductions. Evidence for F01–F03 and F07 is in the evidence directory.
