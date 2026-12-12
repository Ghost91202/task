# AGENTS.md — 7ask Engineering & Workflow Rules

This is **7ask**, an Android-first Expo (SDK 58 / React Native 0.88.1) productivity, study, digital wellbeing, and social collaboration application built with offline-first SQLite + Supabase.

## Working rules

- Read the relevant code before changing it. Do not rebuild from scratch or swap core libraries without approval.
- Plan first, then wait for approval. Execute one phase at a time (`docs/7ASK_SPEC.md`).
- Never destroy user data. SQLite & Postgres migrations must be additive and tested against existing records.
- For each bug: reproduce it, find the root cause, fix it, and add a unit/regression test where practical.
- Keep commits small and scoped. Never push to remote without explicit approval.
- Never ship fake users, fabricated live activity, or placeholder statistics in production.
- Never embed secret keys in client code. Never print, log, or commit `.env`.
- In every phase report, separate verification results explicitly into:
  - **Verified on Android device / emulator**
  - **Verified on web only**
  - **Verified by static inspection / unit tests only**
  - **Not verified**

## Verified commands (confirmed against `package.json`)

```bash
npm install                          # project uses npm (package-lock.json); use npx expo install <pkg> for Expo/RN libs
npx expo install <package>           # resolve SDK 58 compatible native/JS versions
npm run test                         # runs node --test tests/*.test.mjs (33 tests)
npx tsc --noEmit                     # TypeScript type check
EXPO_NO_TELEMETRY=1 npx expo lint    # ESLint (avoids ~/.expo telemetry permission issues in sandboxed runs)
CI=1 EXPO_NO_TELEMETRY=1 npx expo start --web --port 8084   # Web preview for mobile-viewport debugging only
EXPO_NO_TELEMETRY=1 npx expo export --platform android     # Bundle verification (no local Android SDK required)
```

Note: Run `npm run test`, `npx tsc --noEmit`, and `EXPO_NO_TELEMETRY=1 npx expo lint` before declaring any code change complete. Local `adb` / Android Studio emulator and `supabase` / `deno` CLIs are not guaranteed present in all environments — never claim Android or remote CLI verification unless actually executed.

## Expo SDK & Native rules

1. Always check the installed `expo` major version in `package.json` (`~58.0.23`) and consult `https://docs.expo.dev/versions/v58.0.0/` or `https://docs.expo.dev/llms.txt` before modifying Expo, EAS, or React Native APIs.
2. **Routing**: Expo Router v58 routes live under `app/` at the workspace root (`app/(tabs)/`, `app/(auth)/`, `app/(onboarding)/`, plus stack routes). Keep non-route logic in `components/`, `repositories/`, `stores/`, `services/`, `database/`, `theme/`, and `utils/`. Import `Link`, `router`/`useRouter`, and `useLocalSearchParams` from `expo-router`.
3. **Native Android**: Both `android/` and `modules/digital-wellbeing/` + `./plugins/withDigitalWellbeing` exist in this repository. Keep JS/native bridge contracts in sync when modifying Android restrictions, UsageStats, AccessibilityService, or BootReceiver logic.
4. **EAS**: Run cloud builds/submits with `npx eas-cli@latest <command>`.
