# Project Aura — Transformation Report (7ask / Task)

Date: 2026-12-20

## 1. Competitive Research Matrix (Grounded)

| Product | Key Pattern Adopted / Adapted | Weakness Avoided | Source / Basis |
|---|---|---|---|
| **Finch** | Immediate emotional anchoring, low-friction onboarding, non-guilt welcome/return states, morning/evening bookends | Avoided heavy mandatory customization before reaching utility | Web research: Finch UX patterns (`prattsi.org`, `ijuhsu.com`, `medium.com`) |
| **Opal** | Calm aspirational utility palette, mindful interruption copy, tiered strictness, contextual permission onboarding | Avoided punitive red error walls or blocking essential/banking apps | Web research: Opal UI/UX patterns (`gummble.com`, `apple.com`, `digitalminimalist.com`) |
| **Structured** | Clean chronological daily timeline, live `NOW` indicator, proportional feel, low-friction quick capture | Avoided cramped calendar grids on small screens | Web research: Structured timeline UX (`structured.app`, `eleken.co`, `inspoai.io`) |
| **YPT (Yeolpumta)** | Body-doubling presence inside study rooms, clean daily rollover boundary, linked tasks + focus time | Avoided punitive group purging / toxic streak pressure | Web research: YPT retention mechanics (`yeolpumta.com`, `google.com`, `latimes.com`) |
| **Anki (FSRS)** | Memory-state scheduling (Retrievability / Stability / Difficulty), simple 4-button grading (`Again/Hard/Good/Easy`) | Avoided complex manual ease tuning on mobile | Web research: FSRS/Anki mobile UX (`ankiweb.net`, `flangu.app`, `huggingface.co`) |
| **Duolingo** | Ultra-simple glanceable home-screen widgets, one-tap deep linking, dynamic mascot states | Avoided guilt-tripping / manipulative mascot urgency | Web research: Duolingo Android widget UX (`duolingo.com`, `daily.dev`) |

*Note: Only the 6 core benchmark apps above were researched via web search in this pass. Other apps mentioned in the brief (e.g., Forest, Freedom, StayFree, one sec, Study Bunny, Focus Plant, Flipd, Tide, Endel, Headspace, Calm, Habitica, Fabulous, TickTick, Todoist, Notion, Quizlet, RemNote, HabitNow, Routinery, Stoic, Apple Health/Fitness, Bitmoji) were not individually web-fetched in this session and are not fabricated here.*

## 2. Design System — Aura Forest

Added the new signature `auraForest` palette to `theme/colors.ts` and set it as the default theme for new installs (all 7 existing palettes remain intact and saved user preferences are preserved):

- **Light mode**: Warm Canvas `#F6F5EF`, Forest Ink `#192C26`, Surface `#FCFBF7`, Surface Secondary `#ECECE2`, Soft Sage pill `#DCE6DD`, Muted Gold highlight `#D8B477`, Quiet Lavender secondary `#B8B4D6`.
- **Dark mode**: Midnight `#111916`, Surface `#18231F`, Text `#F1EFE6`, Soft Sage accent `#B5C9B7`, Muted Gold `#D8B477`, Quiet Lavender `#B8B4D6`.
- **Contrast verified by unit test (`tests/projectAura.test.mjs`)**: Every text, secondary, tertiary, `onAccent`, success, warning, and danger pairing exceeds **4.5:1** (primary text reaches **13.45:1** light / **15.52:1** dark).
- **Typography (`theme/typography.ts`)**: Added `Typography.tabularNums` helper (already applied in `components/timer/CircularTimer.tsx` for jitter-free countdowns).
- **Experience modes (`theme/experienceModes.ts`)**: Preserved all existing IDs (`student`, `comfort`, `professional`, `minimal`) while aligning user-facing names to **Playful**, **Calm**, **Professional**, and **Minimal**.

## 3. Navigation Architecture (5 Primary Destinations)

Consolidated `app/(tabs)/_layout.tsx` from 6 visible tabs into 5 balanced primary destinations while preserving all legacy deep links:

1. **Today** (`index`) — Adaptive home dashboard, live focus ring, daily timeline (`NOW`), deadlines, contextual pills to Focus Rooms & Community, and top-bar access to Search, Taskling, Notifications, and Profile/Settings.
2. **Plan** (`tasks`) — Tasks, calendar, habits, routines, and scheduling (header aligned to `Plan`).
3. **Focus** (`timer`) — Focus timer, countdown, stopwatch, digital wellbeing shield, soundscapes, and focus rooms.
4. **Study** (`subjects`) — Subjects, flashcards, notes, exams, and revision tools (header aligned to `Study`).
5. **Growth** (`growth`) — New tab route (`app/(tabs)/growth.tsx`) mounting `app/insights.tsx` (header aligned to `Growth`) for analytics, history, XP/challenges, milestones, and export.

Legacy routes kept intact with `hidden: true` so existing links never break:
- `app/(tabs)/taskling.tsx` (reachable from Today top bar sparkle icon and `/taskling` routes)
- `app/(tabs)/community.tsx` (reachable from Today quick actions strip and `/(tabs)/community` routes)

## 4. Welcome Experience & Optional Voice Narration

- Added `utils/voiceNarration.ts`: a local-first optional TTS abstraction that:
  - Never forces audio playback.
  - Uses browser Web Speech API when available.
  - Honest fallback (`provider: 'none'`) on runtimes without a TTS engine, keeping captions visible.
  - Supports plugging in a future native/remote TTS provider via `registerVoiceProvider()`.
- Updated Step 0 of `app/(onboarding)/index.tsx`:
  - Geometric `7a.` brand mark.
  - Visible welcome caption (`"Welcome to Task. A little space for big things. Let's build a better day, one moment at a time."`).
  - Explicit **Hear welcome narration / Tap to mute** control with automatic cleanup on unmount.
  - Added `auraForest` first in `ONBOARDING_THEMES`.

## 5. Preserved Existing Systems (Not Rebuilt)

The existing repository already implements and passes unit tests for:
- **Taskling companion** (`stores/tasklingStore.ts`, `utils/tasklingEngine.ts`, `components/taskling/*`, Avatar Studio, Surface Registry, Screen-Mate physics, local Naive Bayes NLP & RL bandit).
- **Digital Wellbeing Android native module** (`modules/digital-wellbeing/`, `RestrictionEngine.kt`, essential/banking/emergency allowlists, selective app blocking).
- **Six native Android home-screen widgets** (plugin & Kotlin manifests verified by `tests/widgetManifest.test.mjs`).
- **Offline-first SQLite + Supabase sync** (`database/localDb.ts`, `services/sync/syncManager.ts`, `repositories/*`).
- **Focus Rooms, Community, Messaging, Exams, Flashcards, Journals, Habits, Insights**.

## 6. Verification Matrix (Strict Separation)

### Verified by static inspection / unit tests only
- `npm run test` -> **162/162 tests passed** (0 failed, including 6 new tests in `tests/projectAura.test.mjs`).
- `npx tsc --noEmit` -> **0 TypeScript errors**.
- `EXPO_NO_TELEMETRY=1 npx expo lint` -> **0 ESLint errors/warnings**.
- `EXPO_NO_TELEMETRY=1 npx expo export --platform android` -> **See live run result in task log**.

### Verified on web only
- None in this pass (no browser automation run requested).

### Verified on Android device / emulator
- **Not verified** (no local Android device/emulator attached in this environment).

### Not verified / Remaining Limitations
- Live Android APK runtime behavior (TalkBack, OEM Samsung/Xiaomi AccessibilityService, reboot persistence, payment app compatibility, home-screen widget rendering) requires physical Android device QA.
- Native Android TTS (`expo-speech`) is not installed; `utils/voiceNarration.ts` currently uses Web Speech on web and honestly keeps captions visible on native until a TTS dependency or custom provider is added.
- Paid subscription billing credentials / Play Billing receipt verification are not configured in this workspace.
- Supabase remote migrations / RLS execution were not run against a live project.
- Before/after device screenshots were not captured due to no attached emulator/device.
- Manrope font asset was not bundled; typography continues using the already-loaded `Inter` family cleanly to avoid APK bloat.

## 7. Android Preview APK Build Instructions

```bash
# Cloud preview APK via EAS
npx eas-cli@latest build --platform android --profile preview
```
