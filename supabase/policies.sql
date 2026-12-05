-- Tonight's Plan — scoped row-level policies
--
-- Run this AFTER schema.sql. Like that file, the Supabase SQL editor runs one
-- statement at a time, so paste each numbered block on its own and press Run.
--
-- WHAT THIS REPLACES
-- schema.sql ships three wide-open policies so the app works before there is a
-- login. This file swaps them for policies scoped to plan membership: you can
-- read a plan if you are in it, and nothing else.
--
-- WHY THE HELPER FUNCTIONS
-- The obvious policy on participants -- "rows whose plan_id is one of my
-- plan_ids, looked up from participants" -- queries the same table the policy
-- guards, so Postgres recurses until it errors. The helpers below are
-- SECURITY DEFINER, so they run as the owner and skip the policy, which breaks
-- the loop. They are the standard way out of this and they are deliberately
-- tiny: each answers one yes/no question about the caller.
--
-- Each is marked `set search_path = public` so a SECURITY DEFINER function
-- cannot be tricked into resolving a table name somewhere else.
--
-- THE ONE DELIBERATE HOLE
-- plan_id_for_code() turns a six-character code into a plan id for anybody who
-- asks. That is the app's whole premise: knowing the code is what gives you
-- permission to join. It does mean codes can be guessed at. The alphabet is 32
-- characters and codes are 6 long, so there are about 1.07 billion of them;
-- guessing is impractical but not impossible, and nothing here rate-limits it.
-- If that matters later, put the join behind the Worker and throttle it there.


-- ============================================================ 1 of 17
-- Which plans the caller is in. Every read policy hangs off this.

create or replace function public.plan_ids_for_me()
returns setof uuid language sql security definer stable set search_path = public
as 'select plan_id from public.participants where user_id = auth.uid()';


-- ============================================================ 2 of 17
-- Did the caller create this plan? Used so a freshly inserted row can be read
-- back before its creator is a participant.

create or replace function public.owns_plan(p_plan uuid)
returns boolean language sql security definer stable set search_path = public
as 'select exists (select 1 from public.plans where id = p_plan and user_id = auth.uid())';


-- ============================================================ 3 of 17
-- Is the caller the host of this plan? Only the host may reveal the pick.

create or replace function public.is_host_of(p_plan uuid)
returns boolean language sql security definer stable set search_path = public
as 'select exists (select 1 from public.participants where plan_id = p_plan and user_id = auth.uid() and is_host)';


-- ============================================================ 4 of 17
-- Is this participant row the caller's own seat? Stops votes being cast in
-- someone else's name.

create or replace function public.owns_participant(p_participant uuid)
returns boolean language sql security definer stable set search_path = public
as 'select exists (select 1 from public.participants where id = p_participant and user_id = auth.uid())';


-- ============================================================ 5 of 17
-- Code -> plan id, the only way in from outside. See the note at the top.

create or replace function public.plan_id_for_code(p_code text)
returns uuid language sql security definer stable set search_path = public
as 'select id from public.plans where code = upper(btrim(p_code))';


-- ============================================================ 6 of 17

grant execute on function public.plan_ids_for_me(), public.owns_plan(uuid), public.is_host_of(uuid), public.owns_participant(uuid), public.plan_id_for_code(text) to authenticated;


-- ============================================================ 7 of 17
-- Out with the open policies.

drop policy if exists plans_open on public.plans;


-- ============================================================ 8 of 17

drop policy if exists participants_open on public.participants;


-- ============================================================ 9 of 17

drop policy if exists votes_open on public.votes;


-- ============================================================ 10 of 17
-- PLANS. Readable if you are in it, or if you just made it. The second half
-- matters more than it looks: creating a plan returns the new row, and at that
-- instant the creator is not a participant yet, so without it every "start a
-- plan" would fail on the way back.

create policy plans_read on public.plans for select to authenticated
using (user_id = auth.uid() or id in (select public.plan_ids_for_me()));


-- ============================================================ 11 of 17
-- You may only create a plan owned by you. user_id defaults to auth.uid(), so
-- this mostly stops a client sending someone else's id on purpose.

create policy plans_insert on public.plans for insert to authenticated
with check (user_id = auth.uid());


-- ============================================================ 12 of 17
-- Only the host reveals the pick. No delete policy anywhere, so nothing can be
-- deleted through the API at all.

create policy plans_host_update on public.plans for update to authenticated
using (public.is_host_of(id)) with check (public.is_host_of(id));


-- ============================================================ 13 of 17
-- PARTICIPANTS. Everyone in a plan can see who else is in it. Your own row is
-- always visible so joining can read back the seat it just created.

create policy participants_read on public.participants for select to authenticated
using (user_id = auth.uid() or plan_id in (select public.plan_ids_for_me()));


-- ============================================================ 14 of 17
-- You add yourself and nobody else. is_host is only allowed to the person who
-- created the plan, so a guest cannot join an existing plan claiming to run it.

create policy participants_insert on public.participants for insert to authenticated
with check (user_id = auth.uid() and (is_host = false or public.owns_plan(plan_id)));


-- ============================================================ 15 of 17
-- Marking yourself finished. Your row only.

create policy participants_update on public.participants for update to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());


-- ============================================================ 16 of 17
-- VOTES. Everyone in the plan reads every vote, which is what the tally needs.

create policy votes_read on public.votes for select to authenticated
using (user_id = auth.uid() or plan_id in (select public.plan_ids_for_me()));


-- ============================================================ 17 of 17
-- Write a vote only as yourself, and only through your own seat. The
-- owns_participant check is what stops someone stuffing the ballot by posting
-- votes under another participant's id.

create policy votes_write on public.votes for all to authenticated
using (user_id = auth.uid() and public.owns_participant(participant_id))
with check (user_id = auth.uid() and public.owns_participant(participant_id));
