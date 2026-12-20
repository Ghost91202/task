# Payment and emergency access

## Samsung interactive update · 20 December 2026

During [ten switches](dev/rapid.log) to Settings, the overlay was absent at each sampled endpoint. This does not verify banking, touch handling, authentication, or emergency calling. Owner-controlled verification remains mandatory.

## Earlier observations

7ask · 20 December 2026 · **NO-GO (manual user verification of payment apps still required)**

## Verified on physical device (`SM-E556B`, Android 16)
- Standard build declares **zero** Accessibility services (`dumpsys accessibility` confirms `com.anonymous.APP` is absent).
- All sensitive/overlay permissions start **denied** by default (`GET_USAGE_STATS=default`, `SYSTEM_ALERT_WINDOW=default`, `POST_NOTIFICATIONS=false`).
- Launched non-sensitive system/protected apps with 7ask installed:
  - `com.android.settings` — launched normally, `0` crashes/ANRs.
  - `com.samsung.android.dialer` — launched normally, `0` crashes/ANRs.
  - `com.android.vending` (Play Store) — launched normally, `0` crashes/ANRs.
- Source inspection of `ProtectedApplicationPolicy.kt` confirms defense-in-depth exclusions for `upi://pay` intent handlers, Google Pay (`com.google.android.apps.nbu.paisa.user`), PhonePe (`com.phonepe.app`), Paytm (`net.one97.paytm`), BHIM (`in.org.npci.upiapp`), banking apps, WhatsApp/WhatsApp Business, password managers, authenticators, dialers, emergency, Settings, PermissionController, launchers, IMEs, and `firstInstallTime` stamping.
- Play Protect and Samsung security protections were **not** disabled or modified.

## Not yet verified (owner-controlled manual testing required)
- No financial app (`com.google.android.apps.nbu.paisa.user`, `com.phonepe.app`, `net.one97.paytm`, banking apps) was opened automatically, no transactions were initiated, and no payment/auth screens were captured.
- Open each installed payment app manually **with Smart Shield active** (after granting Usage Access, Appear on top, and Notifications) and verify normal touch input, no overlay, and no security warning.
- Note: `dumpsys activity services` detected a stale `DEAD` service record for previously uninstalled `com.anonymous.APP.shieldqa/expo.modules.digitalwellbeing.FocusRestrictionAccessibilityService`. This is unrelated to the new standard build.
