# PROJECT ADAPTIVE 2.0 — Verification & Architecture Report

## 1. Root Causes of Previous Personalization Failures

1. **Additive card instead of true replacement**: `ProfessionalTodayView` was rendered above existing student widgets (`Cards`, `Exams`, `Habits`, `Subjects`) rather than replacing them with role-driven modules.
2. **Hardcoded student terminology**: `timer.tsx`, `subjects.tsx`, `profile/index.tsx`, and `preferences.tsx` contained hardcoded strings (`Select subject`, `Study subject`, `Choose a study task`, `Set study status`, `Study journey`, `Study passport`, `Weekly study recap`, `30-Day Study Consistency`, `Study Together`, `Study materials`, `Flashcards`, `Examinations`).
3. **Missing Job Role dimension**: Persona only distinguished `student` vs `professional` without a centralized typed registry for professions, task types, conditional custom fields, project templates, or focus presets.
4. **Account identity inconsistency**: `app/profile/index.tsx` read `socialProfile?.display_name || user?.display_name || 'Guest Scholar'`, whereas `app/preferences.tsx` read only `user?.display_name || 'Guest Scholar'` (from `authStore`). Both now fall back to the persona-aware `vocab.guestDisplayName`. Note: no screenshots were attached to the prompt, so this audit was performed directly against source code.

---

## 2. Architecture Changes

| Area | Key Files |
|------|-----------|
| Role Intelligence Types | `types/roleIntelligence.ts` |
| Centralized 15-Role Registry, Semantic Vocabulary, NL Task Parser, Kanban Workflow & Sustainable Leaderboard Scoring | `utils/roleIntelligence.ts` |
| Settings Store (`jobRole`, `customRoleName`, `workStyle`, `secondaryInterests`) | `stores/settingsStore.ts` |
| Offline-First Work Task CRUD (`workTasks`) | `repositories/adaptiveRepository.ts` |
| Role Picker (15 roles) inside Persona Switcher | `components/persona/PersonaSwitcherSheet.tsx` |
| Dynamic Intelligent Task Composer (Quick NL + conditional role fields) | `components/adaptive/RoleTaskComposerSheet.tsx` |
| Professional Today (Zero student Cards/Exams/Subjects/Habits leakage) | `app/(tabs)/index.tsx` |
| Professional Projects Workspace (Role board, project templates, work notes, work planner — no Flashcards/Exams/Study Materials) | `app/(tabs)/subjects.tsx` |
| Kanban Board (`Backlog → To Do → In Progress → Review → Done`) + Calculated Project Progress | `app/adaptive/professional.tsx` |
| Focus Timer Semantic Vocabulary | `app/(tabs)/timer.tsx` |
| Profile Semantic Vocabulary | `app/profile/index.tsx` |
| Settings Role Display & Persona-Aware Guest Fallback | `app/preferences.tsx` |
| Additive PostgreSQL Migration (`job_role`, `work_style`, `adaptive_work_tasks` with RLS) | `supabase/migrations/20261221000200_project_adaptive_v2_roles.sql` |
| Automated Test Suite | `tests/projectAdaptiveV2.test.mjs` |

---

## 3. Supported Roles (15)

`software_developer`, `ui_ux_designer`, `graphic_designer`, `freelancer`, `entrepreneur`, `product_manager`, `project_manager`, `marketing`, `content_creator`, `sales`, `researcher`, `consultant`, `remote_worker`, `general_professional`, `custom_profession`.

All 3 personalization dimensions remain strictly independent:
- **Persona** (`student` | `professional`)
- **Job Role** (15 roles above + custom)
- **Experience Mode** (`playful` | `calm` | `professional` | `minimal`)
- **Focus Profile** (`study`, `exam_prep`, `work`, `deep_work`, `after_hours`, `night_lock`, `custom`)

---

## 4. Verification Results

### Verified by static inspection / unit tests only
- `npm run test` — **187/187 passed** (including 5 new test groups in `tests/projectAdaptiveV2.test.mjs` verifying all 15 roles, vocabulary isolation from student-only terms, conditional Bug vs Documentation fields, deterministic natural-language task parser & ambiguity detection, Kanban workflow & calculated project progress, and capped sustainable leaderboard fairness scoring).
- `npx tsc --noEmit` — **Passed (0 errors)**.
- `EXPO_NO_TELEMETRY=1 npx expo lint` — **Passed (0 errors, 0 warnings)**.

### Verified on web only
- None in this pass.

### Verified on Android device / emulator
- None in this pass (no local `adb` / physical Samsung device run executed).

### Not verified
- Live Supabase execution of `supabase/migrations/20261221000200_project_adaptive_v2_roles.sql`.
- Live Google Calendar OAuth, GitHub issue/PR sync, Slack status sync, and billing purchases (intentionally behind disabled feature flags).
- Before-and-after device screenshots (no screenshots were attached to the prompt and no device capture was run).
- Physical Samsung device testing (split-screen, floating windows, PiP, DND restoration, Play Protect, banking apps).

---

## 5. Honest Remaining Work

- Extend remaining secondary screens (`app/insights.tsx`, `app/community/*`, `components/social/StudyStatusSheet.tsx`, `components/home/HabitsGoalsSheet.tsx`, and native Android widget labels) to pull labels directly from `getVocabulary(userPersona, jobRole)`.
- Wire Supabase bidirectional sync for `adaptive_work_tasks` and `user_persona_preferences` once the migrations are applied to the target Supabase project.
- Add drag-and-drop gestures for Kanban columns and Big 3 reordering on mobile viewports.
