# Phase 0 Audit — 7ask Performance, Waterfall & Product Diagnostics

**Date:** 2026-12-19  
**Stack Detected:** React Native `0.88.1`, Expo SDK `~58.0.23`, Expo Router v58 (53 `.tsx` routes), TypeScript `~6.0.3`, Zustand `^5.0.16`, `react-native-reanimated ^4.7.1`, `react-native-svg 15.16.0`, offline-first `expo-sqlite ^58.0.15`, Supabase JS `^2.119.0`, native Kotlin Android module (`modules/digital-wellbeing/`).

---

## 1. Confirmed Bugs Found in Codebase

| Area | Root Cause | Fix Applied |
| --- | --- | --- |
| **Greeting copy mismatch** | `utils/avatarEngine.ts` stored static greeting strings such as `"Good morning — time to nurture one habit."` inside `AVATAR_PERSONAS.bloom`, while `app/(tabs)/index.tsx` used `getGreeting()` reading `new Date().getHours()`. At midnight, Home said `"Good night"` while Bloom said `"Good morning"`. | Replaced hardcoded greetings with `getTimeOfDayGreeting(hour)` derived strictly from the device clock. |
| **Duplicate query waterfall in Study Together** | `components/engagement/FocusRoomPanel.tsx` `loadMyRooms()` queried `focus_room_members` **twice** for the same `user_id` (`select('room_id')`, then `select('room_id,last_read_chat_at')`) before calling `focus_rooms` + `focus_room_members` + `room_messages` (5 network queries for 1 view). | Merged both reads into a single `select('room_id,last_read_chat_at')` query (eliminating 1 full RTT immediately). |
| **Dead empty states** | Home streak pill displayed `0d streak`, Focus Together displayed lifeless `"No active rooms yet"`, Profile lacked Bloom growth progress. | Updated Home to show `"Day 1 starts now"` when streak is 0, added silent Study-Buddy Bot desks (explicitly labeled `Bot`) in `FocusRoomPanel`, and added Bloom growth stage card (`Seed` → `Sprout` → `Bud` → `Bloom`) to Profile. |
| **Missing age-profile safety gates** | No centralized `junior` (<13) / `teen` (13–17) / `adult` (18+) profile config to enforce Community / DM / public leaderboard restrictions under Google Play Families Policy and India's DPDP Act. | Added centralized `theme/ageProfiles.ts` config persisted via `settingsStore` and enforced in `Community` and `Preferences`. |

---

## 2. Static Asset, Route & Database Inventory (Measured Locally)

- **Routes (`app/**/*.tsx`):** `53` route files.
- **Total `assets/` size:** `1.4 MB` (`assets/audio/` = `144 KB` across 6 local `.wav` loops, `23 KB` each).
- **Largest asset:** `assets/icon.png` = **`1.2 MB`** (86% of total static asset weight; candidate to resize/compress for APK reduction).
- **SQL indexes (`CREATE INDEX` across `database/` + `supabase/migrations/`):** `67` indexes already present.
- **Supabase host:** `https://dmepbkvvxpvntjfasnss.supabase.co` (credentials redacted per `AGENTS.md`).
- **Existing SWR caching:** `utils/queryCache.ts` already implements per-account stale-while-revalidate caching with in-flight request deduplication (`feed 60s`, `notifications 30s`, `world 25s`, `leaderboard 120s`, `profile 5m`, `connections 2m`).

---

## 3. Not Measurable Locally (Blocked by External Infra / Hardware)

- **Live API p50/p95 latency, payload sizes, and backend cold starts:** No live Supabase management CLI or production request trace is available in this workspace.
- **Supabase server region verification (India `ap-south-1` vs other):** Requires Supabase Dashboard / Management API access.
- **Cold-start time (`<2s`), 60/120Hz frame-rate profiling, and low-end Android RAM benchmarks:** No physical Android handset or emulator is connected (`adb devices -l` empty, no AVDs under `~/.android/avd/`).
- **Leftover test posts in live Community feed:** Requires live database moderation query / cleanup against the target Supabase project (do not delete production records without approval).
