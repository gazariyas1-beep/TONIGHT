-- Tonight's Plan — database schema
-- Paste this whole file into the Supabase SQL editor and run it once.
--
-- Plans and joins are done with ordinary inserts from the app rather than
-- database functions, because the Supabase SQL editor cannot parse PL/pgSQL
-- bodies. The app generates the 6-character code and retries if it collides.
--
-- SECURITY NOTE (read before launch):
-- This app has no login, so anyone holding a plan code can take part in that plan.
-- The policies below are deliberately open so that works. They are fine for a
-- prototype and for friends testing the app, but they are NOT launch-ready:
-- someone with the anon key could read other people's plans. Before you ship,
-- add Supabase Auth and tighten the policies to the signed-in user.

-- ---------------------------------------------------------------- tables

create table if not exists public.plans (
  id          uuid primary key default gen_random_uuid(),
  code        text unique not null,
  host_name   text not null,
  mood        text not null,
  budget      smallint not null check (budget between 1 and 3),
  venues      jsonb not null,
  revealed    boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists public.participants (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references public.plans (id) on delete cascade,
  name        text not null,
  is_host     boolean not null default false,
  finished    boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists public.votes (
  id              uuid primary key default gen_random_uuid(),
  plan_id         uuid not null references public.plans (id) on delete cascade,
  participant_id  uuid not null references public.participants (id) on delete cascade,
  venue_id        text not null,
  yes             boolean not null,
  created_at      timestamptz not null default now(),
  unique (participant_id, venue_id)
);

create index if not exists participants_plan_idx on public.participants (plan_id);
create index if not exists votes_plan_idx on public.votes (plan_id);
create index if not exists plans_code_idx on public.plans (code);

-- ------------------------------------------------------------ row security

alter table public.plans        enable row level security;
alter table public.participants enable row level security;
alter table public.votes        enable row level security;

-- Plans: anyone may look one up by code and create one. Nobody may delete one.
drop policy if exists plans_read   on public.plans;
drop policy if exists plans_write  on public.plans;
drop policy if exists plans_update on public.plans;
create policy plans_read   on public.plans for select using (true);
create policy plans_write  on public.plans for insert with check (true);
create policy plans_update on public.plans for update using (true) with check (true);

-- Participants: join, be listed, mark yourself finished.
drop policy if exists participants_read   on public.participants;
drop policy if exists participants_write  on public.participants;
drop policy if exists participants_update on public.participants;
create policy participants_read   on public.participants for select using (true);
create policy participants_write  on public.participants for insert with check (true);
create policy participants_update on public.participants for update using (true) with check (true);

-- Votes: cast and change your own, and read the group's tally.
drop policy if exists votes_read   on public.votes;
drop policy if exists votes_write  on public.votes;
drop policy if exists votes_update on public.votes;
create policy votes_read   on public.votes for select using (true);
create policy votes_write  on public.votes for insert with check (true);
create policy votes_update on public.votes for update using (true) with check (true);

-- ------------------------------------------------------------- realtime

-- Realtime is turned on from the dashboard, not here: the SQL editor's parser
-- rejects ALTER PUBLICATION. Go to Database > Publications, open
-- supabase_realtime, and enable plans, participants and votes.
--
-- If you skip it the app still works. watchPlan re-reads the plan every four
-- seconds as a safety net, so votes appear with a short delay instead of
-- instantly.
