# PROJECT ADAPTIVE 3.0 — Audit, Corrections & Domain Access Control Report

## 1. Root Causes Found & Fixed

| Bug Reported | Root Cause | Fix Applied |
|--------------|------------|-------------|
| Focus tab showed **Select Subject** under project selection | `components/ui/SubjectSelectorSheet.tsx` had hardcoded strings (`Select Subject`, `Create Subject`, `+ Create subject`, `General / No Subject`, `Organic Chemistry`). | Wired `SubjectSelectorSheet` to `getVocabulary(userPersona, jobRole)` so Professionals see `Select project`, `Create Project`, `+ Create project`, `General / No Project`, `e.g. Mobile App v2`, and `💼` icons. |
| Projects tab showed **Mathematics** multiple times | `repositories/subjectRepository.ts` seeds default student subjects including `Mathematics`, and `app/(tabs)/subjects.tsx` rendered `activeSubjects` even when in Professional mode, plus hardcoded `Study Coach`. | Switched `app/(tabs)/subjects.tsx` to load & display real Professional Projects from `adaptiveRepository` + role templates when `userPersona === 'professional'`, with zero student subjects or `Study Coach` shown. Replaced bottom row with **Optional: Upskilling Track**. |
| Professional OS looked too basic | `app/adaptive/professional.tsx` had flat minimal cards without summary metrics, templates, or rich Kanban badges. | Rebuilt into a compact **Command Center**: Bento Metrics Strip (Big 3, Open Tasks, Logged Time, Billable), icon segmented tabs (`Big 3`, `Board`, `Projects`, `Time`, `Review`), color-coded Kanban board with priority/type badges & one-tap move, **one-tap role project templates** that seed milestones & starter tasks, calculated project progress bars, Timesheet CSV export, and Weekly Review Scorecard. |
| Working professionals could join study rooms & Class 10 students could join DSA rooms/groups | Rooms (`app/rooms/[id].tsx`) and groups (`app/groups/[id].tsx`) had no domain eligibility check — public visibility allowed unrestricted cross-domain joining. | Created centralized **`utils/domainAccess.ts`** + additive SQL migration **`supabase/migrations/20261221000300_domain_access_control.sql`**, and gated `app/rooms/[id].tsx` and `app/groups/[id].tsx` with `checkRoomOrGroupAccess`. Cross-domain users (even on public rooms/groups) now see a **Domain-Restricted** gate with reason + **Request Admin Approval** button. |
| Community feed did not filter content per user domain | `components/community/FeedView.tsx` showed all public posts regardless of persona or domain. | Added **`For My Domain` / `All Domains`** toggle powered by `getPostDomainRelevance`, hiding mismatched student/exam posts from professionals (and vice versa) and ranking domain-matching posts first. |

---

## 2. Domain Taxonomy & Access Control Architecture

- Domains: `school_k12`, `college_study`, `competitive_exam`, `software_tech`, `design_creative`, `business_freelance`, `general`.
- Server-side schema (`supabase/migrations/20261221000300_domain_access_control.sql`):
  - `community_domain_policies` (`domain_restricted`, `approval_required`, `cross_domain_allowed`, `invite_only`, `private`).
  - `domain_join_requests` (statuses: `pending`, `approved`, `rejected`, `cancelled`, `expired`, `revoked`, unique pending constraint per user+target).
  - Row-Level Security enabled on both tables.
- Key invariants tested:
  - Class 10 student (`school_k12`) → public DSA room (`software_tech`): **blocked, requires admin approval**.
  - Working professional (`software_tech`) → public Class 10 / JEE study room: **blocked, requires admin approval**.
  - Same-domain users, hosts, approved members, and general rooms: **allowed**.

---

## 3. Verification Results

### Verified by static inspection / unit tests only
- `npm run test` — **191/191 passed** (includes 4 new tests in `tests/projectAdaptiveV3.test.mjs`).
- `npx eslint` on all V3 modified files — **verified below**.
- `npx tsc --noEmit` — **verified below** (note: pre-existing untracked files `components/adaptive/WorkScreen.tsx` and `utils/workLedger.ts` contain unrelated TypeScript errors outside our edits).

### Verified on web only
- None in this pass.

### Verified on Android device / emulator
- None in this pass (no local `adb` / physical Samsung device run executed).

### Not verified
- Applying `supabase/migrations/20261221000300_domain_access_control.sql` to a live Supabase project.
- Live backend RPCs for admin approval notifications and cross-account realtime event filtering.
- Before-and-after physical device screenshots.
