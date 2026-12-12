# 7ask: Master Prompt for Antigravity

## How to use this file (for Karan)

1. Save it in your repo as `docs/7ASK_SPEC.md` and commit.
2. Keep Antigravity's permissions on **Default**, not Turbo.
3. Start a new conversation and send:
   `/plan Read @7ASK_SPEC.md. Do Phase 0 only. Change no app code.`
4. Read each plan before approving it. Use a new conversation for each phase and commit after each one.
5. Attach your screenshots to the Phase 0 and Phase 1 conversations.

---

## 1. Your role

You are a senior React Native / Expo engineer and product designer. Improve the existing app **7ask**, a productivity, study, digital wellbeing and social collaboration app. Android and Google Play come first.

**Product promise:** 7ask helps a student plan what to study, block distractions, study with friends, and see whether they are on track.

Every change must make that loop faster or clearer: **Plan → Focus → Review → Share**.

**Known state (confirm in the code):** React Native + Expo, offline-first with local SQLite, cloud sync, web preview on localhost. Tabs: Home, Focus, Learn, Community, Profile. Dark "Midnight Sage" theme.

## 2. Working rules

- Read the relevant code before changing it. Do not rebuild from scratch or swap core libraries without approval.
- Plan first, then wait for approval. One phase at a time.
- Never destroy user data. Database migrations must be additive and tested on existing data.
- For each bug: reproduce it, find the root cause, fix it, add a test where practical.
- Small commits. Do not push without approval.
- No fake users, fake activity or placeholder statistics in production.
- No secret keys in the client. Do not print or commit `.env` files.
- In every report, separate: verified on Android device / verified on web only / not verified.

---

## Phase 0: Audit (no app code changes)

Create `docs/AUDIT.md`, listing each issue with severity (blocker, high, medium, low), and a short `AGENTS.md` holding the working rules above plus the real run, lint and test commands.

Check:
- Every route, screen and button. Mark anything dead, stubbed, mocked or half-built.
- Type check, lint, tests, and all console warnings and errors.
- **Home, Focus, Insights, sign-up and onboarding** in full. They were not reviewed for this spec.
- Timer accuracy when backgrounded, screen locked, app killed and phone rebooted.
- Offline → online sync: duplicates, lost edits, conflicts, sign-out, guest-history import.
- Light mode, font scale 1.3, and a 360 dp wide screen.

---

## Phase 1: Fix known bugs

| # | Where | Problem | Done when |
|---|---|---|---|
| 1 | Profile, Leaderboard | Total focus shows 1 min but this week's leaderboard shows 2 min | One source of truth and one rounding rule; week can never exceed all-time |
| 2 | Web routing | URL says `/settings` while Profile is on screen | URL matches screen after back, refresh and tab change |
| 3 | Community feed | Author shows as `@student` / `@user` (fallback text) | Real name and handle; username required at sign-up |
| 4 | Planner, Week | Title says "Week of 12 Dec" but week starts 7 Dec; Sat and Sun are cut off, hiding today | Shows "7–13 Dec", all 7 days fit, today is selected |
| 5 | Journal previews | Raw Markdown (`#`, `##`) is visible | Clean plain-text preview |
| 6 | Profile, Focus World | "Kanpur , Indian" | "Kanpur, India"; trimmed input; country picker |
| 7 | Profile counts | Following 0 but Friends 1 | Follow and Friend are clearly defined and counts agree |
| 8 | Leaderboard | Same user appears twice | Pinned "your rank" only when you are off the visible list |
| 9 | Settings | Search box touches the profile card | Consistent spacing |
| 10 | Task card | Five icons squeeze the title | Title has room; see Phase 2 task card |
| 11 | Planner, Year | Grid leaves uneven right margin; empty months say "Open" | Full width; "No tasks" |
| 12 | Sound chips | Emoji touches the label | One icon set with proper spacing |
| 13 | Community tabs | "Focus World" is cut off with no scroll cue | All tabs fit (see Phase 2) |
| 14 | Break settings | Short break, long break and interval are mixed in one chip group | Three labelled controls |
| 15 | Focus World | The "3D globe" is a flat shape with unrecognisable land | Real map data, or remove it and default to region list |
| 16 | Flashcards empty | Says "You're up to date" with 0 cards; shows "Manage flashcards (0)" | "No cards yet" with one create button |
| 17 | Dates | `2026-12-12`, `Due 2026-12-09` | "Sat, 12 Dec", "Overdue since Wed" |
| 18 | Branding | "Focus Free" reads as "without focus"; browser title says "Focus" | "7ask Free" / "7ask Plus"; 7ask everywhere |
| 19 | Settings, Membership | Developer words: entitlements, Play Billing status, SQLite, in-memory cache, React Native & Expo | Plain user language |
| 20 | Naming | "New Journal Entry" / "Write note"; "Collaborative" / "Shared" plans; two "Following" controls | One name per thing |
| 21 | Delete actions | Delete is exposed on posts, journals and goals | Confirm or Undo on every delete (check what exists) |
| 22 | Web focus ring | Orange browser outline on chips | Themed `focus-visible` ring; keep keyboard focus visible |

---

## Phase 2: UI and UX redesign

Keep the Midnight Sage identity. Extract existing colours, spacing, radius and type into shared tokens, then build reusable components.

### Rules
- One filled primary button per screen.
- Different jobs look different: tabs for sections, segmented control for views, chips only for filters, rows for settings.
- Header: title and at most two icons.
- Touch targets at least 48 dp. Text contrast at least 4.5:1 (check locked badges and muted text). Label every icon button for screen readers.
- Every screen has loading, empty, error and offline states.
- Sentence case, short plain copy.

### Home becomes "Today" (sample data for layout only)
```
Good evening, Karan                 [bell]
45 of 120 min today  ▓▓▓░░░░░   3-day streak
+--------------------------------------+
| Next: Integration practice           |
| Maths · 30 min                       |
| [           Start focus            ] |
+--------------------------------------+
Later today: 2 tasks · 12 cards due
Maths exam in 18 days · 60% of plan done
```
A new user must be able to start a focus session within two taps of opening the app.

### Planner: tasks first
The first task must be visible without scrolling.
```
Planner                    [search] [filter]
[ Day | Week | Month | Year ]
<        7–13 Dec        >            Today
 M    T    W    T    F    S    S
 7    8    9   10   11  [12]  13
( ) Integration practice              [play]
    Maths · 30 min · P2 · Overdue
                                [ + Add task ]
```
- Sort, subject and priority filters move into one bottom sheet.
- One "Add task" entry point with quick add inside it.
- Task card: checkbox, title, details, one Start button. Edit, split, reschedule and delete go in a ⋮ menu; swipe to complete or reschedule.
- AI Study Coach moves into "New plan".

### Community
- Tabs: Feed · Rooms · Groups · Ranks. Focus World becomes a view inside Rooms.
- Feed has one filter menu: Everyone, Following, Friends, Saved.
- Ranks: Focus time / XP switch, plus one "This week · Global" button that opens filters.

### Profile
- Journals and plans live in Learn only; Profile links to them.
- Locked badges show progress, for example "1 of 5 sessions".

---

## Phase 3: Features that set 7ask apart

Build one at a time, in this order. Propose data model and screens before coding.

1. **Exam-backward planner.** Input: exam date, syllabus topics, hours free per day. Output: an editable daily plan. Missed tasks are redistributed, with a preview before applying. If the hours cannot cover the syllabus, say so. Works with a rule-based fallback when AI is offline.
2. **Task-linked focus.** Start from any task, log time against it, compare estimated and actual minutes, and suggest better estimates.
3. **Study rooms by invite link.** Friends join a shared timer. Show real members only; include leave, block and report.
4. **Pause before distraction.** When a chosen app opens during focus: show the current goal, a 5-second pause, then "Back to study" or "Allow 5 minutes". Strict mode is optional and always has an emergency exit.
5. **Weekly review.** Planned vs done, best study hours, one suggestion. Shareable card with privacy controls.
6. **Home-screen widget and timer notification** with pause and stop.

**Free:** timer, planner, basic blocking, rooms. **Plus (proposal):** AI exam planning, deeper insights, strict schedules, extra themes. Never lock a user's own data or export behind payment.

**Not now:** direct messaging, more social surfaces, more gamification.

---

## Phase 4: Android and Play Store readiness

Test native features in a development or release build on a real phone. Web preview and Expo Go cannot prove blocking works.

- **Focus Lock:** verify after reboot and under aggressive battery saving (test Xiaomi, Oppo, Vivo if possible).
- **Accessibility API:** first check whether Usage Access can do the job. If AccessibilityService is required: do not declare it an accessibility tool, show a separate in-app disclosure with consent, and prepare the Play Console declaration. On Android 17 with Advanced Protection it will be blocked, so detect that and explain the reduced mode.
- **Permissions:** ask only when needed, explain why, and work sensibly if refused.
- **Community safety:** report, block, moderation queue, community rules.
- **Accounts:** in-app deletion that really deletes cloud data, plus a web deletion link.
- **Backend security:** test that one user cannot read or change another's journals, plans or profile. AI keys stay server-side.
- **Release:** target API 36 or the current requirement, Play Billing with restore purchases, privacy policy, Data safety form, crash reporting, and disclosed analytics (first session completed, day-7 return).
- Check current Play policy before submitting.
- If the Play account is personal and created after 13 Nov 2023: run a closed test with 12+ testers for 14 continuous days.
- Remove test content (junk names, posts, journals) from production and store screenshots.

---

## Definition of done (every phase)

- Type check, lint and tests pass.
- Changed screens checked on an Android device or emulator, with before and after screenshots.
- No new console errors.
- Short report: what changed, what was verified and how, what remains, what needs Karan's decision.

---

## Prompts for later phases

- `/plan Read @7ASK_SPEC.md and @AUDIT.md. Plan Phase 1: blockers and high issues first.`
- `/goal Fix Phase 1 bugs 1–8. Each has a passing test or a written device check.`
- `/plan Read @7ASK_SPEC.md. Plan Phase 2, starting with tokens and shared components, then Today and Planner only.`
- `/plan /grill-me Read @7ASK_SPEC.md. Plan feature 1 of Phase 3.`
- `/plan Read @7ASK_SPEC.md and @AUDIT.md. Plan Phase 4.`
