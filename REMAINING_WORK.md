# 7ask — Remaining Work

**Updated:** 2026-12-13

## Completed in Codebase (Verified Static / Unit Tests / Local APK / Mobile Web Preview)

### Phase 1 — FocusRoomPanel & Managed Realtime Lifecycle
- Eliminated `Error: cannot add postgres_changes callbacks ... after subscribe()` at the root cause:
  - Upgraded `RoomRealtimeManager` (`services/supabase/roomRealtimeManager.ts`) with monotonic channel generation topics (`:g<seq>`), stale-callback guards, and bounded exponential backoff retries (`[1500, 4000, 8000]ms`).
  - Added shared `subscribeManagedPostgresChannel` (`services/supabase/managedChannel.ts`) across `LiveStudySession.tsx`, `app/planner/shared.tsx`, and `stores/notificationStore.ts`, plus monotonic topic generation in `services/supabase/realtimeSync.ts`.
  - Updated `FocusRoomPanel.tsx` to stabilize `loadRooms`/`loadDiscoverableRooms` refs, clean up account channels only on account changes (not component unmount), surface live Realtime connection status (`Live` / `Connecting` / `Offline`), normalize room countries, and invalidate `world_activity` / `country_details` caches immediately on create/join/exit.
- Added unit tests simulating `@supabase/realtime-js` async `removeChannel` collisions & backoff retries (`tests/roomRealtime.test.mjs`).

### Phase 2 — Room Discovery & Focus World
- Authored `supabase/migrations/20261213000300_focus_world_rooms_discovery.sql`:
  - Removed the `DELETE` statement inside `STABLE` `get_world_activity()` that threw PostgreSQL error `42809: DELETE is not allowed in a non-volatile function` on live Supabase.
  - Added `normalize_country_label()` (`IN`/`indian` -> `India`, `US`/`usa` -> `United States`, `Global` -> `NULL`), `FULL OUTER JOIN` over opted-in `active_study_presence` + eligible `focus_rooms` (so open public rooms without active heartbeats appear on Earth/Map/Regions immediately), separated `available_rooms_count` from `active_rooms_count` and `global_rooms_count`, and removed owner profile country fallback so Global rooms stay Global.
- Upgraded `FocusWorldGlobe.tsx` (camera focus on country selection, camera reset button, Mint/Lavender/Amber legend), `FocusWorldMap.tsx` (graticules, ocean tinting, zoom-aware city clusters at `>= 1.35x`, reset button, Mint/Lavender/Amber markers), and `CommunityStats.tsx` (`FlowCard variant="contour"` hero metrics, searchable & sortable `Regions` view, and non-blocking sanitized status banner when server world RPC awaits migration).

### Phase 3 — Automatic Reminders & Advanced Study Alarms
- Extended `utils/reminderSchedule.ts` & `utils/reminderEngine.ts`:
  - Added `WEEKENDS`, `MONTHLY` (leap-year & end-of-month day clamping), and `CUSTOM_DAYS` (weekday subset) recurrences within bounded OS triggers (`maxOccurrences = 24`, `horizonDays = 60`).
  - Deduplicated snoozes per reminder identity (`${id}:snooze`), added `dismissLocalReminder`, `listUserReminders`, `toggleLocalReminder`, `deleteLocalReminder`, and startup reconciliation.
- Extended `utils/learningNotifications.ts` & `utils/deviceNotifications.ts` & `app/_layout.tsx` & `repositories/habitRepository.ts`:
  - Added selectable task reminder offsets (`app/planner/task-editor.tsx`) and opt-in exam countdown intervals (`app/exams/editor.tsx`), due-flashcard daily check-ins, real-data morning agenda digest, habit completion suppression, Android notification channels (`alarms`, `reminders`, `focus_timer`, `default`), notification action categories (`snooze_alarm`, `dismiss_alarm`, `mark_task_complete`, `mark_habit_complete`, `start_focus_from_reminder`), and break-skip timer notification cancellation (`stores/timerStore.ts`).
- Built dedicated screens `app/notifications-settings.tsx` (Notifications & Alarms manager with Android permission status card) and `app/alarm-editor.tsx` (full-screen custom alarm & recurrence editor), linked from `app/preferences.tsx`, `NotificationSettingsSheet.tsx`, and `/notifications`.

### Phase 4 — Remote Social Push Notifications & Redesigned Notification Center
- Upgraded `supabase/functions/send-push-notifications/index.ts` to check recipient `notification_preferences`, enforce category mutes, quiet hours (`suppressed`), lock-screen `preview_privacy` (`full` / `hide_sensitive` / `generic`), and deactivate only the exact invalid push tokens per receipt index.
- Authored `supabase/migrations/20261213000400_push_preferences_and_triggers.sql` adding `notification_preferences` (owner RLS) and triggers for `friend_requests`, `group_invitations`, `study_plan_members`, and `journal_access_grants` (respecting blocks).
- Redesigned `app/notifications.tsx` with flat divider rows, `All | Social | Study | Reminders` filter tabs, inline active reminders preview, unread dot indicators, settings shortcut, and deleted/ended resource validation on tap.

### Phase 5 — Sage Flow Visual Refinement & Native APK Build
- Upgraded `components/ui/FlowCard.tsx` with gradient-depth SVG geometry (`wave`, `orbit`, `contour`, `horizon`, `aurora`), `standard`/`hero` radii, optional reduced-motion-safe entrance fade, and `useId()` stability; applied selectively to Home hero (`orbit`), Flashcards Revision center (`aurora`), Exam prep cards (`contour`), Profile Milestones (`aurora`), and Focus World hero (`contour`) while keeping lists/settings/forms clean and flat.
- Compiled local Android `arm64-v8a` release APK (`android/app/build/outputs/apk/release/app-release.apk`, `22 MB`) via Gradle prior to the Share Studio Kotlin additions.

### Phase 6 — Messaging, Study Together Redesign, Dedicated Comments, Share Studio & Engagement
- Implemented full Direct & Group Messaging (`app/messages/index.tsx`, `app/messages/[id].tsx`, `repositories/messagingRepository.ts`, `stores/messagingStore.ts`, `database/localDb.ts`, `supabase/migrations/20261213000500_messaging_social_upgrade.sql`), Message Requests, typing indicators, privacy settings (`app/privacy.tsx`), WhatsApp-style notification grouping/quick-reply (`send-push-notifications/index.ts`, `utils/deviceNotifications.ts`, `app/_layout.tsx`), and single authoritative `totalUnreadMessages` badge on Community tab & header.
- Redesigned Study Together (`components/engagement/FocusRoomPanel.tsx`), built `/rooms/create`, dedicated Active Study Room (`/rooms/[id]`) with authoritative shared timer (`utils/roomTimerMath.ts`), and separated `/rooms/[id]/chat`.
- Upgraded Community Feed (`FeedView.tsx`), Polls, Emoji Picker (`EmojiPickerSheet.tsx`), Reactions (`ReactionBar.tsx`), dedicated `/community/comments/[postId]`, Share Studio (`/share`, `utils/shareCardSvg.ts`, `utils/shareCardExport.ts`, `DigitalWellbeingModule.kt` image writer), and `/community/engagement`.

---

## Remaining External / Hardware Blockers

1. **Deploy Pending Supabase Migrations & Edge Functions**: Run `supabase db push` / SQL deployment for `20261213000100`–`20261213000500` (including `20261213000300_focus_world_rooms_discovery.sql` and `20261213000500_messaging_social_upgrade.sql`) and deploy updated `send-push-notifications` (`supabase` and `deno` CLIs are absent locally). Must apply `20261213000500` to enable live DM/group RPCs, `post_reactions`, `post_poll_votes`, `focus_room_members.last_read_chat_at`, and non-recursive `study_challenges` RLS (`is_challenge_participant`).
2. **Multi-Account Live Integration Verification**: Test 2+ signed-in accounts against deployed Supabase for DMs, message requests, group chats, read receipts, room creation/discovery/join/shared timer, Realtime presence expiry, RLS boundaries, and actual Expo push receipt delivery.
3. **Java Runtime & Physical Android Device / Emulator Verification**: Install JDK locally to recompile the APK including the Share Studio `DigitalWellbeingModule.kt` image helpers, then install on physical Android hardware (`adb devices` currently empty) to verify Share Studio MediaStore/native sharing, DM Quick Reply push actions, Digital Wellbeing app blocking, `FocusBootReceiver`, home-screen widgets, TalkBack, and 60 FPS profiling.
4. **EAS Project Slug & Play Billing**: Align `app.json` `"slug": "7ask"` vs EAS project slug `"app"`, and provision `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` & Play Console product IDs.
