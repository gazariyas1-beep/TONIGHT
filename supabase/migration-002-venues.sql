-- Run this ONLY if you already ran an earlier copy of schema.sql that had a
-- "venue_ids" column. A fresh run of schema.sql already has everything below.
--
-- Plans now store the whole venue list, not just ids, so people joining with a
-- code can see venues that came from Google Places rather than the sample list.

alter table public.plans rename column venue_ids to venues;

drop function if exists public.create_plan(text, text, smallint, jsonb);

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
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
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

grant execute on function public.create_plan(text, text, smallint, jsonb) to anon, authenticated;
