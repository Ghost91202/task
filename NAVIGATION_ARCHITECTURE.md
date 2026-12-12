# 7ask — Canonical Navigation Architecture

This document records the canonical navigation structure implemented across `app/` for **7ask** (Expo SDK 58 / Expo Router).

## Primary Bottom Tabs (`app/(tabs)/_layout.tsx`)

| Tab | Route | Responsibility |
|---|---|---|
| **Home** | `/(tabs)/index` | Today's focus progress hero, next/top tasks, weekly summary chart, habits, subjects, today's sessions |
| **Focus** | `/(tabs)/timer` | Distraction-free timer, Solo / Together / Wellbeing segmented views, mode picker, ambient sounds, room study |
| **Learn** | `/(tabs)/subjects` | Calm Learn Hub with Revision hero card and canonical entries for Subjects, Flashcards, Exams, Journal, Study Coach, and Study Planner |
| **Community** | `/(tabs)/community` | Underlined tabs (`Discover`, `Following`, `Groups`), quick cards for Focus World & Leaderboard, and study feed |
| **Profile** | `/(tabs)/profile` | User identity, follower/following/friend counts, edit/share actions, underlined sub-tabs (`Overview`, `Posts`, `Badges`, `Journals`, `Plans`), Study journey links |

## Canonical Sub-Routes & Stack Navigation

- **Planning & Subjects**
  - `/planner` (`app/planner/index.tsx`) — Canonical 4-view Study Planner (`Day`, `Week`, `Month`, `Year`), unified filter/sort/options bottom sheet, inline quick add, task overflow actions, Year goal hierarchy
  - `/planner/task-editor` (`app/planner/task-editor.tsx`) — Full-screen create/edit task & subtask form
  - `/planner/shared` (`app/planner/shared.tsx`) — Shared collaborative plans & role management
  - `/subjects/manage` (`app/subjects/manage.tsx`) — Manage study subjects
  - `/subjects/editor` (`app/subjects/editor.tsx`) — Full-screen create/edit subject form
- **Learning Tools**
  - `/learn/cards` (`app/learn/cards.tsx`) — Flashcard decks, SM-2 spaced repetition review, and card authoring
  - `/learn/exams` (`app/learn/exams.tsx`) — Exams, syllabus topics, generated revision plans, and practice quizzes
  - `/learn/journal` (`app/learn/journal.tsx`) — Private PIN-lockable study journal & markdown preview list
  - `/learn/coach` (`app/learn/coach.tsx`) — Offline Exam-Backward Plan generator (`utils/examPlanner.ts`) + AI Roadmap
  - `/exams/editor` (`app/exams/editor.tsx`) — Create/edit exam modal form
  - `/journal/editor` (`app/journal/editor.tsx`) — Write/edit journal note + sharing panel
  - `/journal/shared` (`app/journal/shared.tsx`) — Shared journal publication viewer
- **Community, World & Social**
  - `/community/world` (`app/community/world.tsx`) — Interactive orthographic globe (`FocusWorldGlobe`), country/city live study activity, check-in, and region picker
  - `/community/leaderboard` (`app/community/leaderboard.tsx`) — Metric switch (`Focus time` / `XP`), single timeframe & scope filter sheet, podium & flat ranking rows
  - `/community/post-editor` (`app/community/post-editor.tsx`) — Create community post with optional Supabase image attachment
  - `/groups` (`app/groups/index.tsx`), `/groups/[id]` (`app/groups/[id].tsx`) — Private study groups, feeds, and member management
  - `/social/connections` (`app/social/connections.tsx`) — Followers, following, friends, pending requests, and relationship search
  - `/u/[username]` (`app/u/[username].tsx`), `/profile/public` (`app/profile/public.tsx`), `/profile/edit` (`app/profile/edit.tsx`) — Public profiles & per-field visibility editor
- **Insights, Notifications & Settings**
  - `/insights` (`app/insights.tsx`) — Productivity score, Focus DNA, time-range reports (`7d`, `30d`, `90d`, `All`), CSV/JSON/HTML export, milestone catalog
  - `/notifications` (`app/notifications.tsx`) — Chronological activity inbox with inline Follow Request accept/decline actions
  - `/preferences` (`app/preferences.tsx`, with `/settings` redirect in `app/settings.tsx`) — 9 clean category rows opening dedicated sheets/routes (`Account`, `Privacy & safety`, `Appearance & motion`, `Focus preferences`, `Digital wellbeing`, `Notifications`, `Data & sync`, `Membership`, `Help & about`)
  - `/privacy` (`app/privacy.tsx`) — Account privacy, blocked accounts, leaderboard opt-in, Focus World location opt-in
- **Auth & Onboarding**
  - `/(auth)/login`, `/(auth)/register`, `/(auth)/forgot-password`, `/(auth)/reset-password`, `/(auth)/username-setup`
  - `/(onboarding)` (`app/(onboarding)/index.tsx`) — First-run walkthrough and settings revisit (`?revisit=1`)

## Deep-Link Consolidation

- Notification deep links in `app/_layout.tsx` route `task` notifications directly to `/planner`, `exam` to `/learn/exams`, `review` to `/learn/cards`, and `report`/`challenge` to `/insights`.
- `app/(tabs)/subjects.tsx` cleanly forwards legacy `?section=planner|cards|exams|journal` params to their canonical routes.
