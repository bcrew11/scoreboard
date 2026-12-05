-- Scoreboard schema.
-- Original results are the single source of truth. Every standing, rating,
-- record, streak and milestone is derived from them. Cache tables at the end
-- of this file are rebuildable at any time from the results.

create extension if not exists btree_gist;

create type public.app_role as enum ('guest', 'player', 'admin');
create type public.result_status as enum ('official', 'pending', 'disputed', 'rejected', 'voided');
create type public.scoring_format as enum (
  'head_to_head', 'multiplayer_placement', 'highest_score', 'lowest_score', 'fastest_time', 'team', 'outcome_only'
);
create type public.tournament_format as enum ('single_elimination', 'double_elimination', 'round_robin');
create type public.request_status as enum ('open', 'accepted', 'rejected');

-- ---------------------------------------------------------------- people

create table public.players (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(display_name) between 1 and 40),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  avatar_path text,
  joined_at date not null default current_date,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per authenticated user. Role changes are guarded by a trigger.
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  player_id uuid unique references public.players (id) on delete set null,
  role public.app_role not null default 'guest',
  is_active boolean not null default true,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.appearance_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  mode text not null default 'dark' check (mode in ('dark', 'light', 'system')),
  -- A preset id from the accent library or team colorways, or 'custom'.
  accent text not null default 'ice' check (accent ~ '^[a-z0-9-]{1,40}$'),
  custom_accent text check (custom_accent ~ '^#[0-9A-Fa-f]{6}$'),
  custom_secondary text check (custom_secondary ~ '^#[0-9A-Fa-f]{6}$'),
  swap_accents boolean not null default false,
  motion text not null default 'system' check (motion in ('system', 'reduce', 'full')),
  updated_at timestamptz not null default now()
);

-- Admin-created invitations. A new auth user only receives a role when an
-- unexpired invitation exists for their email.
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(email) and email like '%@%'),
  role public.app_role not null default 'player',
  player_id uuid references public.players (id) on delete set null,
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index invitations_open_email on public.invitations (email) where accepted_at is null;

-- ---------------------------------------------------------------- games

create table public.games (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  name text not null check (char_length(name) between 1 and 60),
  description text check (char_length(description) <= 500),
  icon text check (char_length(icon) <= 40),
  image_path text,
  display_order integer not null default 0,
  include_in_overall boolean not null default true,
  weight numeric(6, 3) not null default 1 check (weight >= 0 and weight <= 100),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  name text not null check (char_length(name) between 1 and 60),
  description text check (char_length(description) <= 500),
  display_order integer not null default 0,
  current_version integer not null default 1,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (game_id, slug)
);
create index categories_game on public.categories (game_id);

-- Versioned scoring configuration. Results reference the version they were
-- recorded under, so a rule change never reinterprets history.
create table public.category_rule_versions (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories (id) on delete cascade,
  version integer not null check (version >= 1),
  format public.scoring_format not null,
  rules jsonb not null check (jsonb_typeof(rules) = 'object'),
  effective_from timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (category_id, version),
  check (rules ->> 'format' = format::text)
);

-- ---------------------------------------------------------------- seasons

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  eligible_game_ids uuid[],
  ranking_rules jsonb not null default '{}'::jsonb,
  champion_player_id uuid references public.players (id) on delete set null,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- Seasons never overlap, so every result belongs to at most one season.
  exclude using gist (tstzrange(starts_at, ends_at, '[)') with &&)
);

-- ---------------------------------------------------------------- tournaments

create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  category_id uuid not null references public.categories (id) on delete restrict,
  format public.tournament_format not null,
  best_of integer not null default 1 check (best_of between 1 and 9 and best_of % 2 = 1),
  seeding_method text not null default 'manual' check (seeding_method in ('manual', 'random', 'rating')),
  random_seed integer,
  grand_final_reset boolean not null default true,
  counts_for_career boolean not null default true,
  status text not null default 'draft' check (status in ('draft', 'active', 'complete', 'cancelled')),
  champion_player_id uuid references public.players (id) on delete set null,
  match_rules text check (char_length(match_rules) <= 500),
  started_at timestamptz,
  completed_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.tournament_participants (
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete restrict,
  seed integer not null check (seed >= 1),
  primary key (tournament_id, player_id),
  unique (tournament_id, seed)
);

-- The fixed bracket skeleton. Occupants are resolved from linked results.
create table public.tournament_matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  slot_key text not null,
  bracket text not null check (bracket in ('W', 'L', 'GF', 'RR')),
  round integer not null,
  idx integer not null,
  source_a jsonb not null,
  source_b jsonb not null,
  reset_of text,
  unique (tournament_id, slot_key)
);

-- ---------------------------------------------------------------- results

create table public.results (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories (id) on delete restrict,
  rule_version_id uuid not null references public.category_rule_versions (id) on delete restrict,
  played_at timestamptz not null,
  submitted_at timestamptz not null default now(),
  submitted_by uuid references auth.users (id) on delete set null,
  status public.result_status not null default 'official',
  notes text check (char_length(notes) <= 500),
  -- Client-generated key: retries and double taps return the same result.
  idempotency_key uuid not null unique,
  parent_result_id uuid references public.results (id) on delete restrict,
  tournament_match_id uuid references public.tournament_matches (id) on delete restrict,
  revision integer not null default 1,
  voided_at timestamptz,
  voided_by uuid references auth.users (id) on delete set null,
  void_reason text check (char_length(void_reason) <= 500),
  updated_at timestamptz not null default now(),
  check (played_at <= submitted_at + interval '1 day'),
  check ((status = 'voided') = (voided_at is not null)),
  check (parent_result_id is null or parent_result_id <> id)
);
create index results_played_at on public.results (played_at);
create index results_category_played on public.results (category_id, played_at);
create index results_status on public.results (status) where status <> 'official';
create index results_parent on public.results (parent_result_id) where parent_result_id is not null;
create index results_match on public.results (tournament_match_id) where tournament_match_id is not null;
create index results_submitted_by on public.results (submitted_by, submitted_at desc);

create table public.result_teams (
  id uuid primary key default gen_random_uuid(),
  result_id uuid not null references public.results (id) on delete cascade,
  team_index smallint not null check (team_index between 0 and 15),
  placement smallint check (placement >= 1),
  score numeric(14, 3),
  unique (result_id, team_index)
);

-- Participant scores, placements and timed performances live on this row:
-- one row per player per result. Times are integer milliseconds.
create table public.result_participants (
  id uuid primary key default gen_random_uuid(),
  result_id uuid not null references public.results (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete restrict,
  team_index smallint check (team_index between 0 and 15),
  placement smallint check (placement >= 1),
  absolute_position smallint check (absolute_position between 1 and 999),
  score numeric(14, 3),
  time_ms bigint check (time_ms > 0 and time_ms < 360000000),
  unique (result_id, player_id)
);
create index result_participants_player on public.result_participants (player_id);

-- Full modification history: the state before every change.
create table public.result_revisions (
  id uuid primary key default gen_random_uuid(),
  result_id uuid not null references public.results (id) on delete cascade,
  revision integer not null,
  action text not null check (action in ('edit', 'void', 'restore', 'approve', 'reject', 'dispute', 'confirm')),
  snapshot jsonb not null,
  reason text check (char_length(reason) <= 500),
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz not null default now()
);
create index result_revisions_result on public.result_revisions (result_id, changed_at);

create table public.correction_requests (
  id uuid primary key default gen_random_uuid(),
  result_id uuid not null references public.results (id) on delete cascade,
  requested_by uuid references auth.users (id) on delete set null,
  reason text not null check (char_length(reason) between 1 and 1000),
  proposed jsonb,
  status public.request_status not null default 'open',
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (char_length(review_note) <= 1000),
  created_at timestamptz not null default now()
);
create index correction_requests_open on public.correction_requests (created_at) where status = 'open';

-- ---------------------------------------------------------------- settings, audit, activity

create table public.app_settings (
  id boolean primary key default true check (id),
  guest_access boolean not null default false,
  verification_mode text not null default 'none' check (verification_mode in ('none', 'opponent', 'admin')),
  timezone text not null default 'America/Chicago',
  championship jsonb not null default '{"minContestsPerGame":3,"minGames":2,"minCategoriesPerGame":1,"weights":{},"eligibleGameIds":null}'::jsonb,
  milestones jsonb not null default '{"victoryThresholds":[1,10,25,50,100,250,500],"streakThresholds":[5,10],"ratingThresholds":[1600,1700,1800,1900,2000]}'::jsonb,
  display jsonb not null default '{"rotate":true,"intervalSeconds":20}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.app_settings (id) values (true);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor uuid,
  action text not null,
  entity text not null,
  entity_id text,
  before jsonb,
  after jsonb,
  at timestamptz not null default now()
);
create index audit_log_at on public.audit_log (at desc);
create index audit_log_entity on public.audit_log (entity, entity_id);

-- Events that cannot be derived from results (corrections, voids, season closures).
create table public.activity_events (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('correction', 'void', 'restore', 'season_closed', 'tournament_started', 'tournament_completed')),
  at timestamptz not null default now(),
  actor uuid references auth.users (id) on delete set null,
  result_id uuid references public.results (id) on delete cascade,
  tournament_id uuid references public.tournaments (id) on delete cascade,
  season_id uuid references public.seasons (id) on delete cascade,
  payload jsonb not null default '{}'::jsonb
);
create index activity_events_at on public.activity_events (at desc);

create table public.rate_limits (
  user_id uuid not null,
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (user_id, bucket, window_start)
);

-- ---------------------------------------------------------------- derived caches
-- Written only by "Recalculate statistics" (admin). Always reproducible from
-- results; the application computes live statistics from results directly and
-- uses these for exports, integrity checks and the audit trail of ratings.

create table public.rating_events (
  result_id uuid not null references public.results (id) on delete cascade,
  pool text not null,
  player_id uuid not null references public.players (id) on delete cascade,
  rating_before numeric(10, 4) not null,
  rating_after numeric(10, 4) not null,
  delta numeric(10, 4) not null,
  provisional boolean not null,
  played_at timestamptz not null,
  computed_at timestamptz not null default now(),
  primary key (result_id, pool, player_id)
);

create table public.rating_snapshots (
  pool text not null,
  player_id uuid not null references public.players (id) on delete cascade,
  rating numeric(10, 4) not null,
  peak numeric(10, 4),
  contests integer not null,
  provisional boolean not null,
  computed_at timestamptz not null default now(),
  primary key (pool, player_id)
);

create table public.record_history (
  record_key text not null,
  entry_index integer not null,
  record_type text not null,
  game_id uuid references public.games (id) on delete cascade,
  category_id uuid references public.categories (id) on delete cascade,
  value numeric(16, 4) not null,
  holders jsonb not null,
  established_at timestamptz not null,
  broken_at timestamptz,
  improvement numeric(16, 4),
  computed_at timestamptz not null default now(),
  primary key (record_key, entry_index)
);

create table public.milestones (
  key text primary key,
  player_id uuid not null references public.players (id) on delete cascade,
  kind text not null,
  label text not null,
  achieved_at timestamptz not null,
  result_id uuid references public.results (id) on delete cascade,
  computed_at timestamptz not null default now()
);

-- updated_at maintenance
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create trigger players_touch before update on public.players for each row execute function public.touch_updated_at();
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger games_touch before update on public.games for each row execute function public.touch_updated_at();
create trigger categories_touch before update on public.categories for each row execute function public.touch_updated_at();
create trigger results_touch before update on public.results for each row execute function public.touch_updated_at();
create trigger appearance_touch before update on public.appearance_preferences for each row execute function public.touch_updated_at();
