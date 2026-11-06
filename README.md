# Minimalist Focus – A Free Study & Productivity App

A production-ready Android & iOS application designed for students and professionals to eliminate distractions, cultivate daily study habits, track focused hours, and understand their productivity through beautiful, calm analytics.

---

## 🌟 Key Features

- **Distraction-Free Minimalist Interface**: Warm off-white (`#F7F7F2`) and deep black (`#101010`) themes with subtle typography, soft forest green accents (`#4A7C59`), and zero visual clutter.
- **Accurate Clock & Background Timer**: Never relies on JavaScript `setInterval` as the source of truth. Stores exact Unix timestamps in SQLite and AsyncStorage, calculating true elapsed time from the system clock across device locks and app suspensions.
- **Versatile Focus Modes**:
  - _Pomodoro_ (25 min focus / 5 min break)
  - _Deep Work_ (90 min focus / 15 min break)
  - _Short Focus_ (15 min sprint)
  - _Long Focus_ (60 min session)
  - _Custom Mode_ (1 - 360 min customizable durations)
- **Rest & Break Management**: Automatic suggestion of 5m, 10m, and 15m breaks after each session with skip/resume controls.
- **Study Subjects Organizer**: Create, edit, and delete subjects (e.g. Mathematics, Computer Science, Data Structures) with color coding, icons, and weekly target progress bars.
- **Ambient Focus Sounds**: Built-in soundscapes (Rain, Forest, White Noise, Brown Noise, Fireplace, Ocean Waves) with background playback and volume control.
- **Productivity Analytics & Visualizations**:
  - Weekly study pattern bar chart
  - 30-day activity intensity heatmap
  - Subject breakdown distribution
  - Peak study day & peak productive hour calculation
  - Daily goal completion rate
- **Productivity Streaks & Milestones**: Consecutive study streak tracking, best streak, and milestone badges (1st Session, 5h, 10h, 50h, 100h, 7-Day & 30-Day Streaks).
- **Post-Session Reflection**: 1-5 star productivity rating, accomplishment summary, and distraction tracking after each session.
- **Offline-First & Cloud Synchronization**: Full local SQLite database support. The app functions 100% offline without network connectivity, queuing changes to sync to Supabase when connected.
- **Free Access**: All current study, focus, planning, and analytics features are available without in-app purchases or subscriptions.

---

## 🚀 Getting Started

### Prerequisites

- Node.js (v20+ recommended)
- Expo Go or Android Emulator / Physical Device

### 1. Installation

```bash
npm install --legacy-peer-deps
```

### 2. Environment Setup (Optional for Supabase Cloud Sync)

Copy `.env.example` to `.env` and set your Supabase HTTPS Project URL and publishable/anon key:

```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-publishable-or-anon-public-key
```

Never put a database password, `service_role`, or `sb_secret_` key in a mobile app. `.env` is gitignored. Rotate any privileged key that has been exposed.

### 3. Supabase Database Migration (If Using Supabase)

The ordered migrations are in `supabase/migrations/`. They include the core schema, RLS, auth backfill, aggregates, integrity and PostgREST fixes, expanded achievements, and server-owned daily statistics. First compare the project reference in the Supabase dashboard with the project linked by the CLI and the HTTPS hostname configured in `.env` (do not print or share the key). Then inspect migration status and apply to the confirmed project:

```bash
npx supabase init
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase migration list --linked
npx supabase db push
```

If the remote schema has been modified outside migrations, reconcile the migration history before pushing; do not use `db reset`. Alternatively, inspect the target project and run each SQL file in filename order in its SQL Editor. Do not separately run the legacy `database/migrations/001_initial_schema.sql`. Repository migrations do not apply themselves to a remote project.

For password recovery, add `focus://reset-password` to Supabase Authentication > URL Configuration > Redirect URLs. The app already declares the `focus` URL scheme; install a development or production build to test native email links (Expo Go does not provide a stable custom-scheme callback).

After applying them, run these checks in the SQL Editor. The first query should return `8`; the trigger query should return one row; and the RLS query should return eight rows with `rls_enabled = true`.

```sql
SELECT COUNT(*) AS application_tables
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN (
    'profiles', 'subjects', 'focus_sessions', 'study_goals',
    'achievements', 'user_achievements', 'daily_statistics', 'user_preferences'
  );

SELECT trigger_name
FROM information_schema.triggers
WHERE event_object_schema = 'auth'
  AND event_object_table = 'users'
  AND trigger_name = 'on_auth_user_created';

SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN (
    'profiles', 'subjects', 'focus_sessions', 'study_goals',
    'achievements', 'user_achievements', 'daily_statistics', 'user_preferences'
  )
ORDER BY c.relname;
```

The trigger migration also backfills existing users who are missing profiles, preferences, or any of the four starter subjects. Re-running the SQL files does not drop application tables or records.

For a more comprehensive report, run [`supabase/verification/database_health_check.sql`](./supabase/verification/database_health_check.sql) in the SQL Editor after migrations. It reports required columns, keys, indexes, RLS/policies, trigger/backfill state, and seed count, then requests a PostgREST schema reload. The notification requests a reload but is not itself proof the cache has refreshed.

For API-level verification, use the same project's Project URL and publishable key from local environment variables (do not paste or log the key) and request `GET /rest/v1/profiles?select=id&limit=1` with headers `apikey: <publishable-key>` and `Authorization: Bearer <authenticated-user-access-token>`. An HTTP 200 with an empty array means the relation is exposed but no visible rows were returned; PGRST205 means the table is not in the API schema cache or the request targets the wrong project. A 401/403 is an authentication or RLS issue, not proof the relation is missing.

### 4. Supabase verification checklist

Run these checks against the deployed project with two separate authenticated test accounts:

- [ ] Register a new account, confirm its email, and verify one profile, one preferences row, and four starter subjects were created.
- [ ] Sign out, sign in again, restart the app, and verify the authenticated session is restored.
- [ ] Run the migration backfill and verify a pre-existing account missing profile/preferences receives those rows and only the missing starter subjects.
- [ ] Create, read, update, and delete a subject; verify the result after app restart.
- [ ] Start and complete a focus session; verify the session, daily statistics, and subject totals in Supabase.
- [ ] Update preferences; verify they remain after restart and are isolated when switching accounts.
- [ ] Verify User A cannot read, update, or delete User B's subjects, sessions, goals, preferences, statistics, or achievements.
- [ ] Verify User A cannot attach User B's subject ID to a session or goal, and anonymous users cannot access protected rows.
- [ ] Verify authenticated users can read the achievements catalog but cannot insert, update, or delete catalog or earned-achievement rows directly.
- [ ] Verify authenticated users can read daily statistics but cannot directly insert, update, or delete them; completed-session triggers maintain those aggregates.
- [ ] Verify authenticated users can read daily statistics but cannot directly insert, update, or delete them; completed-session triggers maintain those aggregates.

Do not treat these remote checks as passed until they have been run against the deployed database.

### 5. Running the App

```bash
# Start Expo development server
npx expo start

# Run on Android
npx expo start --android

# Run TypeScript type check
npx tsc --noEmit
```

---

## 🏛️ Project Architecture

```text
app/                        # Expo Router file-based screens
  (auth)/                   # Login, Register, Forgot Password
  (onboarding)/             # Multi-step goal & duration onboarding
  (tabs)/                   # Tab navigation (Home, Focus, Subjects, Analytics, Settings)
  _layout.tsx               # Root layout & providers
components/
  ui/                       # Button, Card, Typography, ProgressRing, ProgressBar, Badge, EmptyState
  timer/                    # CircularTimer (SVG), ReflectionModal
  charts/                   # WeeklyBarChart, HeatmapChart, SubjectPieChart
constants/                  # Focus modes, achievements, sounds, durations
database/                   # Expo SQLite local database & migrations
repositories/               # Repository pattern for sessions, subjects, stats
services/                   # Supabase client & audio services
stores/                     # Zustand stores (timer, auth, subject, settings)
theme/                      # Minimalist colors, spacing, typography, shadows
types/                      # Strict TypeScript interfaces
utils/                      # Time formatting, calculations, storage helpers
```

---

## 🛡️ Android Lifecycle & Distraction Policy

- **Accurate Timekeeping**: When Android pauses the application or turns the screen off, the exact start timestamp is preserved. Upon resuming or app restart, elapsed seconds are accurately recalculated from `Date.now()`.
- **Distraction Reduction (Focus Lock)**: In compliance with Google Play Store developer guidelines, Focus provides a dedicated "Keep Screen Awake" mode and seamless integration with Android's system-level Digital Wellbeing Focus Mode and Do Not Disturb APIs.
