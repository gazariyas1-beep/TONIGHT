-- Tonight's Plan — database schema
--
-- The Supabase SQL editor runs ONE statement at a time, so this file is written
-- as eighteen numbered steps. Paste each block on its own, press Run, then move
-- to the next. Steps 1-3 make the tables, 4-6 turn on row-level security, 7-9
-- add the access policies, 10-15 record who owns each row, 16-18 hold
-- push notification tokens.
--
-- If you already ran steps 1-9 on this project, you only need 10-18.
--
-- SECURITY NOTE (read before launch):
-- The policies below are deliberately open: they let anyone holding a plan code
-- take part in that plan, which is the point of the app. They are fine for
-- friends testing it and NOT launch-ready, because someone with the anon key
-- could read other people's plans.
--
-- Steps 10-15 are the groundwork for closing that, and supabase/policies.sql
-- finishes the job -- run that next. Every row now records the
-- user who made it, filled in by the database from auth.uid() rather than sent
-- by the app, so a client cannot claim to be someone else. Once the data has
-- owners, the open policies can be replaced with ones scoped to the signed-in
-- user.
--
-- One trap when you do that: an anonymous user's role is `authenticated`, the
-- same as a signed-in one, so a policy written `to authenticated` still lets
-- guests in. Check the is_anonymous claim on the JWT where that matters.
--
-- Realtime is turned on from the dashboard, not here: Database > Publications,
-- open supabase_realtime, enable plans, participants and votes. If you skip it
-- the app still works, re-reading the plan every four seconds instead.


-- ============================================================ 1 of 18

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


-- ============================================================ 2 of 18

create table if not exists public.participants (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references public.plans (id) on delete cascade,
  name        text not null,
  is_host     boolean not null default false,
  finished    boolean not null default false,
  created_at  timestamptz not null default now()
);


-- ============================================================ 3 of 18

create table if not exists public.votes (
  id              uuid primary key default gen_random_uuid(),
  plan_id         uuid not null references public.plans (id) on delete cascade,
  participant_id  uuid not null references public.participants (id) on delete cascade,
  venue_id        text not null,
  yes             boolean not null,
  created_at      timestamptz not null default now(),
  unique (participant_id, venue_id)
);


-- ============================================================ 4 of 18

alter table public.plans enable row level security;


-- ============================================================ 5 of 18

alter table public.participants enable row level security;


-- ============================================================ 6 of 18

alter table public.votes enable row level security;


-- ============================================================ 7 of 18

create policy plans_open on public.plans for all using (true) with check (true);


-- ============================================================ 8 of 18

create policy participants_open on public.participants for all using (true) with check (true);


-- ============================================================ 9 of 18

create policy votes_open on public.votes for all using (true) with check (true);


-- ============================================================ 10 of 18
--
-- Who made each row. The default is auth.uid(), so Postgres fills it in from
-- the caller's token and the app never sends it. on delete set null keeps the
-- plan alive if the account behind it is ever removed — anonymous users build
-- up over time and get cleaned out, and that should not delete the night.

alter table public.plans
  add column if not exists user_id uuid default auth.uid() references auth.users (id) on delete set null;


-- ============================================================ 11 of 18

alter table public.participants
  add column if not exists user_id uuid default auth.uid() references auth.users (id) on delete set null;


-- ============================================================ 12 of 18

alter table public.votes
  add column if not exists user_id uuid default auth.uid() references auth.users (id) on delete set null;


-- ============================================================ 13 of 18
--
-- Indexes for the policies that will filter on user_id, and for "my past
-- nights" when that screen arrives.

create index if not exists plans_user_id_idx on public.plans (user_id);


-- ============================================================ 14 of 18

create index if not exists participants_user_id_idx on public.participants (user_id);


-- ============================================================ 15 of 18

create index if not exists votes_user_id_idx on public.votes (user_id);


-- ============================================================ 16 of 18
--
-- Where to send a push. One row per device, not per person: somebody with a
-- phone and a tablet should get told on both.
--
-- The token is the primary key so a device re-registering overwrites itself
-- instead of adding a duplicate -- otherwise every reinstall earns the user
-- another copy of every notification.

create table if not exists public.push_tokens (
  token       text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  platform    text not null,
  created_at  timestamptz not null default now()
);


-- ============================================================ 17 of 18

alter table public.push_tokens enable row level security;


-- ============================================================ 18 of 18
--
-- Your own device rows and nobody else's. A token is effectively an address
-- for that phone, so this is deliberately tighter than the other tables: no
-- cross-reading at all, not even for people in the same plan.
--
-- on delete cascade above means deleting an account takes its tokens with it,
-- which is what you want when the anonymous-user cleanup runs.

create policy push_tokens_own on public.push_tokens for all to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());
