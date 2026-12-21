# 7ask · Fortress Intelligence QA

**Newer optional Window Shield candidate 4c1279bb.** See [Window Shield QA](qa/fortress/WINDOW_SHIELD_QA.md). Built and checked locally. Physical testing is blocked. Results below apply to the earlier standard builds.

**Hold for further testing.** The local standard build completed on 20 December 2026. Android release mode uses the bundled Expo application and the existing QA key. It is not the EAS development client. No production key was used.

| Artifact | Value |
| --- | --- |
| APK | android/app/build/outputs/apk/qa-verified/7ask-arm64-qa-c8ce5c2b.apk |
| Package | com.anonymous.APP 1.0.0 (1), arm64-v8a, target API 36 |
| Size | 27,874,207 bytes |
| SHA-256 | c8ce5c2b49010131be450450f85e8b3b7b03c4c5a65dc3cf80551de5ab0a6117 |
| QA certificate SHA-256 | fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c |

The standard APK checker passed. The certificate matches the previous QA installation. No production certificate was verified. See PHYSICAL_DEVICE_TEST_RESULTS.csv for candidate-only outcomes. The 795-case historical ledger in qa/fortress belongs to an earlier binary.

## Changes and limits

The standard service tracks resumed applications and yields to allowed windows. Temporary grants persist separately from schedules and draw on a local allowance. The in-app guard limits edits during active strict commitments. Emergency stop remains available. Time and owner changes, OS stops and missing window signals limit enforcement.

Reports show measured local data, a partial score, a heatmap and a simple hour-based suggestion using the companion name where enabled. Taskling learning, full behavioral event synchronization, advanced accessibility coverage, trusted approvals, comprehensive social accountability and verified live presence are incomplete. The opt-in profile migration and tests/fortressPrivacy.sql are prepared for an isolated database. They have not been executed against Supabase.

Refer to MULTI_WINDOW_COMPATIBILITY_REPORT.md, TEMPORARY_ALLOWANCE_TEST_REPORT.md, WELLBEING_ANALYTICS_VALIDATION.md, FOCUS_SCORE_METHODOLOGY.md, PUBLIC_PROFILE_PRIVACY_AUDIT.md and PRODUCTION_RELEASE_CHECKLIST.md for detailed boundaries.


## Physical verdict

Both QA updates were installed in place. The intermediate a7d1104a build lost its service on update. The final c8ce5c2b build recovered on first visible app launch with the same opted-in owner. This does not establish continuous enforcement before launch. The actual phone hash matched the final artifact. No production release was made.

Full-screen enforcement, returning from mixed view, cooldown persistence and emergency stop worked. Both split positions, pop-up and resized pop-up exposed the restricted app alongside Calculator. All four caused the new warning. The default service prioritizes unrestricted access to allowed apps. A warning does not close the restricted pane. Do not market this as bypass-proof.

The intermediate 30-second pass consumed one request and started a real cooldown. Local usage and test events remain in the owner's history. The same YouTube selection and 15-minute limit were preserved. Smart Shield was manually restored after testing emergency exit. No security setting, payment or public profile audience was changed.
