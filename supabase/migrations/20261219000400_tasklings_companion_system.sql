-- Tasklings Living, Adaptive Companion System
-- Additive migration: creates 12 companion tables with strict RLS account isolation.

create table if not exists public.companions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 32),
  species text not null default 'zen',
  birthday timestamptz not null default now(),
  adopted_at timestamptz not null default now(),
  has_hatched boolean not null default false,
  started_as text not null default 'egg' check (started_as in ('egg', 'baby')),
  growth_stage text not null default 'egg' check (growth_stage in ('egg', 'baby', 'toddler', 'kid', 'teen', 'adult', 'guardian')),
  visual_stage_lock text check (visual_stage_lock in ('egg', 'baby', 'toddler', 'kid', 'teen', 'adult', 'guardian')),
  communication_style text not null default 'gentle',
  learning_mode text not null default 'self_learning' check (learning_mode in ('self_learning', 'parent_training', 'hybrid')),
  mood text not null default 'curious',
  appearance jsonb not null default '{}'::jsonb,
  controls jsonb not null default '{}'::jsonb,
  last_active_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id)
);

create table if not exists public.companion_traits (
  id uuid primary key default gen_random_uuid(),
  companion_id uuid not null references public.companions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  dimension text not null,
  value integer not null default 50 check (value between 0 and 100),
  history jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  unique (companion_id, dimension)
);

create table if not exists public.companion_memories (
  id text primary key,
  companion_id uuid not null references public.companions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  title text not null,
  description text not null,
  glyph text not null default '⭐',
  accent_color text not null default '#65D6B0',
  user_note text,
  related_achievement_id text,
  is_private boolean not null default true,
  memory_date timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.companion_skills (
  id uuid primary key default gen_random_uuid(),
  companion_id uuid not null references public.companions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  skill_key text not null,
  category text not null,
  mastery integer not null default 0 check (mastery between 0 and 100),
  unlocked boolean not null default false,
  practice_count integer not null default 0,
  last_practiced_at timestamptz,
  unique (companion_id, skill_key)
);

create table if not exists public.companion_training_sessions (
  id text primary key,
  companion_id uuid not null references public.companions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  topic text not null,
  instruction text not null,
  confirmation_response text,
  category text not null,
  practiced_count integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.companion_preferences (
  id text primary key,
  companion_id uuid not null references public.companions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null,
  pref_key text not null,
  pref_value text not null,
  source text not null check (source in ('explicit', 'inferred')),
  active boolean not null default true,
  confidence numeric(4,3) not null default 1.000 check (confidence between 0 and 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.companion_routines (
  id text primary key,
  companion_id uuid not null references public.companions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  trigger_phrase text not null,
  category text not null,
  steps jsonb not null default '[]'::jsonb,
  usage_count integer not null default 0,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.companion_feedback (
  id text primary key,
  companion_id uuid not null references public.companions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  suggestion_key text not null,
  action text not null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.companion_progression (
  companion_id uuid primary key references public.companions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  growth_points integer not null default 0 check (growth_points >= 0),
  intelligence_xp integer not null default 0 check (intelligence_xp >= 0),
  event_aggregates jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.companion_inventory (
  id uuid primary key default gen_random_uuid(),
  companion_id uuid not null references public.companions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  item_key text not null,
  acquired_at timestamptz not null default now(),
  unique (companion_id, item_key)
);

create table if not exists public.companion_environments (
  companion_id uuid primary key references public.companions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  theme text not null default 'cozy_meadow',
  wallpaper text not null default 'sage',
  lighting text not null default 'natural',
  window_style text not null default 'bay',
  furniture jsonb not null default '{}'::jsonb,
  decorations jsonb not null default '[]'::jsonb,
  weather_mood text not null default 'clear',
  updated_at timestamptz not null default now()
);

create table if not exists public.companion_learning_patterns (
  id text primary key,
  companion_id uuid not null references public.companions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  pattern_key text not null,
  kind text not null,
  label text not null,
  value text not null,
  numeric_value numeric,
  confidence numeric(4,3) not null default 0 check (confidence between 0 and 1),
  evidence_count integer not null default 0,
  last_evidence_at timestamptz not null default now(),
  source text not null default 'inferred',
  explanation text not null,
  suppressed boolean not null default false,
  unique (companion_id, pattern_key)
);

-- Enable Row Level Security on every Tasklings table
alter table public.companions enable row level security;
alter table public.companion_traits enable row level security;
alter table public.companion_memories enable row level security;
alter table public.companion_skills enable row level security;
alter table public.companion_training_sessions enable row level security;
alter table public.companion_preferences enable row level security;
alter table public.companion_routines enable row level security;
alter table public.companion_feedback enable row level security;
alter table public.companion_progression enable row level security;
alter table public.companion_inventory enable row level security;
alter table public.companion_environments enable row level security;
alter table public.companion_learning_patterns enable row level security;

-- Owner-only policies for strict account isolation
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'companions',
    'companion_traits',
    'companion_memories',
    'companion_skills',
    'companion_training_sessions',
    'companion_preferences',
    'companion_routines',
    'companion_feedback',
    'companion_progression',
    'companion_inventory',
    'companion_environments',
    'companion_learning_patterns'
  ] loop
    execute format(
      'drop policy if exists %I_owner_all on public.%I',
      tbl, tbl
    );
    execute format(
      'create policy %I_owner_all on public.%I for all using (auth.uid() = user_id) with check (auth.uid() = user_id)',
      tbl, tbl
    );
  end loop;
end $$;

create index if not exists idx_companion_memories_owner_date on public.companion_memories(user_id, memory_date desc);
create index if not exists idx_companion_patterns_owner_key on public.companion_learning_patterns(user_id, pattern_key);
create index if not exists idx_companion_routines_owner on public.companion_routines(user_id, created_at desc);
create index if not exists idx_companion_prefs_owner_active on public.companion_preferences(user_id, active);
