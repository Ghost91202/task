# 7ask — Performance & Architecture Optimization Report

**Updated:** 2026-12-13

## Query, Realtime & State Performance

- **SWR & Per-Account Memory Cache (`utils/queryCache.ts`)**:
  - `fetchWithCache`, `invalidateCachePrefix`, and `clearAccountCache` (called automatically on `signOut` in `stores/authStore.ts`) isolate account state, deduplicate concurrent requests, and eliminate unnecessary full reloads on tab navigation.
  - Applied SWR TTLs across repositories and screens: Feed (`60s`), Notifications (`30s`), Focus World (`25s`), Leaderboard (`120s`), Editable Profile (`5m`), Connections Overview (`120s` in `app/(tabs)/profile.tsx`), Study Buddy discovery, plus `1500ms` focus-refresh guards on Home and Profile.
  - Switching Focus World modes (`3D Earth` / `2D Map` / `Regions`) reuses the already fetched `world` state without re-triggering network RPCs.
- **Crash-Free Managed Realtime Channels (`services/supabase/roomRealtimeManager.ts`, `services/supabase/managedChannel.ts`)**:
  - Assigns monotonic channel generation suffixes (`:g<seq>`) so rapid remounts, React Strict Mode double-invocations, or slow async `supabase.removeChannel()` teardowns never collide with an already-subscribed channel in `@supabase/realtime-js`.
  - Uses bounded exponential backoff (`[1500, 4000, 8000]ms`, max 3 retries) with automatic cleanup on unmount, reconnect, or account switch.
  - Focus World uses server-side aggregated RPC (`get_world_activity`) instead of opening per-room Realtime channels for discovery lists.
- **SQLite Transaction Serialization & Indexes (`database/localDb.ts`)**:
  - Serialized account-scoped local SQLite write transactions via `accountTransaction` mutex and added local indexes across sessions, habits, completions, XP events, tasks, cards, exams, notes, goals, and `local_reminders(user_id, enabled, next_occurrence)`.
- **Battery-Safe Notification Scheduling (`utils/reminderEngine.ts`)**:
  - Bounded local trigger horizon (`maxOccurrences = 24`, `horizonDays = 60`) replaces background JS polling loops with OS-scheduled triggers synced to SQLite.

## Rendering, Asset & Bundle Measurements (Verified 2026-12-13)

- **Asset Optimization (`assets/`)**:
  - Resized `assets/icon.png` (`1.2 MB`, `1024×1024`), `assets/favicon.png` (`4.3 KB`), and 6 bundled `24 KB` `.wav` ambient audio loops (`assets/audio/*.wav`).
  - Lightweight SVG vector geometry for `FlowCard` (`Wave`, `Orbit`, `Contour`, `Horizon`, `Aurora`), `FocusWorldGlobe`, `FocusWorldMap`, and Share Studio (`utils/shareCardSvg.ts` — pure SVG string generation without heavyweight canvas/emoji asset bundles).
- **Messaging & Feed Optimization**:
  - **Cache-First SQLite Inbox & Conversations (`database/localDb.ts`, `repositories/messagingRepository.ts`)**: `local_inbox_conversations`, `local_messages`, `local_message_drafts`, and `local_pending_messages` render cached conversations immediately before background reconciliation; single aggregated `get_inbox_summaries` RPC eliminates per-conversation N+1 queries for last message, peer profile, and unread counts.
  - **Cursor Pagination & Scoped Subscriptions (`stores/messagingStore.ts`)**: Messages paginate deterministically by `created_at` cursor (30 per page); Realtime opens only 1 user-scoped inbox channel plus 1 active-conversation channel (`conv-live-*`) with ephemeral Broadcast typing indicators (throttled `>= 2s`, zero per-keystroke DB writes).
  - **Feed & Comment Separation (`FeedView.tsx`, `app/community/comments/[postId].tsx`)**: Removed full inline comment threads from feed rows (batched 1-comment preview + on-demand paginated comment route).
- **Production Bundle Sizes (Measured after final edit 2026-12-13)**:
  - Android production JS export (`EXPO_NO_TELEMETRY=1 npx expo export --platform android`): **`2,312` modules**, passed.
  - Web production export (`EXPO_NO_TELEMETRY=1 npx expo export --platform web`): **`1,906` modules**, **`9.6 MB` total `dist/`** (entry JS `4.8 MB`).
  - Earlier Android `arm64-v8a` release APK (`./gradlew assembleRelease`, prior to Share Studio Kotlin helpers): `22 MB` in `5m 35s` (requires JDK locally to recompile after Kotlin Share Studio additions).

## 2026-12-13 Cache & Duplicate-Request Corrections

- **Feed callback stabilization (`components/community/FeedView.tsx`)**: Removed `posts.length` from the feed loader callback dependency. This prevents a new loader identity and effect resubmission whenever the first page changes state while still preserving the existing cursor pagination and 60-second repository cache.
- **Messaging inbox reconciliation guard (`stores/messagingStore.ts`)**: Added an account/filter/search-scoped in-flight promise and a 30-second stale window. Concurrent tab/community callers now await or reuse the same reconciliation; forced reconnect and refresh calls bypass the stale window.
- **Account reset isolation**: Inbox reconciliation state is cleared with the messaging store reset, preventing account-switch reuse.

## Actual Verification (2026-12-13)

- Unit tests: **75/75 passing**.
- TypeScript: **0 errors**.
- Expo ESLint: **passed**.
- Android Hermes export: **passed**, `8.2 MB` entry bundle, `2,329` modules.
- Static request deduplication and callback stability checks passed.

## Before/After & Remaining Measurements

| Metric                                             | Before this pass                                   | After this pass                                                   | Evidence                                  |
| -------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------- |
| Feed loader identity after first-page state change | Changed because `posts.length` was in dependencies | Stable because loader depends only on filter/account/router state | Static diff + TypeScript                  |
| Concurrent inbox reconciliation                    | No store-level in-flight or stale guard            | In-flight reuse plus 30-second stale guard                        | Static implementation + unit suite        |
| Android export modules                             | Prior report: `2,312` modules                      | `2,329` modules                                                   | Live export command                       |
| Live endpoint latency/request counts               | Not available                                      | Not available                                                     | No live backend/browser trace available   |
| Android startup/frame/heap                         | Not available                                      | Not available                                                     | No `adb` or Android device in environment |

## Not Verified (Requires Physical Android Hardware & Live Deployed Backend)

- Cold/warm APK startup latency, JavaScript/native heap memory footprint, 60 FPS scroll frame timing, live Supabase Postgres `EXPLAIN ANALYZE` query plans on `20261213000500_messaging_social_upgrade.sql`, live median/p95/p99 API latency, and multi-device message delivery p95 latency. No physical Android device via `adb`, live deployed Supabase credentials for load testing, or `supabase` CLI were available in this environment.
