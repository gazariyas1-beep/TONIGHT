-- Tonight's Plan — database schema
-- Paste this whole file into the Supabase SQL editor and run it once.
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

-- ------------------------------------------------------- create and join

-- Makes a plan with a unique 6-character code and adds the host as the first
-- participant. Retries on the rare code collision.
create or replace function public.create_plan(
  p_host_name text,
  p_mood      text,
  p_budget    smallint,
  p_venues    jsonb
) returns table (plan_id uuid, plan_code text, participant_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code    text;
  v_plan    uuid;
  v_person  uuid;
  v_tries   int := 0;
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- no I, O, 0, 1
begin
  loop
    v_tries := v_tries + 1;
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;

    begin
      insert into public.plans (code, host_name, mood, budget, venues)
      values (v_code, p_host_name, p_mood, p_budget, p_venues)
      returning id into v_plan;
      exit;
    exception when unique_violation then
      if v_tries >= 12 then
        raise exception 'could not allocate a plan code';
      end if;
    end;
  end loop;

  insert into public.participants (plan_id, name, is_host)
  values (v_plan, p_host_name, true)
  returning id into v_person;

  return query select v_plan, v_code, v_person;
end;
$$;

-- Joins an existing plan by code. Raises if the code is unknown.
create or replace function public.join_plan(
  p_code text,
  p_name text
) returns table (plan_id uuid, participant_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan   uuid;
  v_person uuid;
begin
  select id into v_plan from public.plans where code = upper(trim(p_code));
  if v_plan is null then
    raise exception 'no plan with that code';
  end if;

  insert into public.participants (plan_id, name)
  values (v_plan, p_name)
  returning id into v_person;

  return query select v_plan, v_person;
end;
$$;

grant execute on function public.create_plan(text, text, smallint, jsonb) to anon, authenticated;
grant execute on function public.join_plan(text, text) to anon, authenticated;

-- ------------------------------------------------------------- realtime

-- Push participant and vote changes to every phone in the plan.
do $$
begin
  begin
    alter publication supabase_realtime add table public.participants;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.votes;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.plans;
  exception when duplicate_object then null;
  end;
end
$$;
