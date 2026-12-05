/**
 * Past nights.
 *
 * Row-level security already limits the plans table to plans you were in, so
 * this does not filter by user: it asks for your plans and the database
 * decides which those are. One less place for the rule to be written down
 * differently and drift.
 *
 * The winner is worked out here rather than stored on the plan. Votes can
 * still change until everyone is finished, and a stored winner would be a
 * second copy of the truth that quietly goes stale.
 */
import type { Participant, PlanRow, Vote } from './backend';
import { isConfigured, supabase } from './backend';
import { rankFromPlan } from './tally';

export type PastNight = {
  planId: string;
  code: string;
  /** Milliseconds, so the UI can format it however it likes. */
  when: number;
  mood: string;
  budget: number;
  people: number;
  /** Null until a plan has a pick: nobody voted, or nobody has finished yet. */
  winner: { name: string; yes: number } | null;
  revealed: boolean;
};

type PlanRowWithMeta = PlanRow & { created_at: string };

/**
 * Groups the three tables into one row per night. Pure, so it can be checked
 * without a database.
 */
export function buildPastNights(
  plans: PlanRowWithMeta[],
  participants: (Participant & { plan_id: string })[],
  votes: (Vote & { plan_id: string })[],
): PastNight[] {
  const byPlan = <T extends { plan_id: string }>(rows: T[]): Map<string, T[]> => {
    const m = new Map<string, T[]>();
    for (const r of rows) {
      const list = m.get(r.plan_id);
      if (list) list.push(r);
      else m.set(r.plan_id, [r]);
    }
    return m;
  };

  const people = byPlan(participants);
  const cast = byPlan(votes);

  return plans
    .map((plan) => {
      const mine = people.get(plan.id) ?? [];
      const theirVotes = cast.get(plan.id) ?? [];
      const { rows } = rankFromPlan({ plan, participants: mine, votes: theirVotes });
      const top = rows[0];
      return {
        planId: plan.id,
        code: plan.code,
        when: Date.parse(plan.created_at) || 0,
        mood: plan.mood,
        budget: plan.budget,
        people: mine.length,
        // A top row with no yes votes is not a pick, it is just the first venue.
        winner: top && top.yes > 0 ? { name: top.v.name, yes: top.yes } : null,
        revealed: plan.revealed,
      };
    })
    .sort((a, b) => b.when - a.when);
}

/**
 * The nights you have been part of, newest first. Returns an empty list rather
 * than throwing: a history panel is never worth breaking the home screen over.
 */
export async function loadPastNights(limit = 8): Promise<PastNight[]> {
  if (!supabase || !isConfigured) return [];
  try {
    const { data: plans, error } = await supabase
      .from('plans')
      .select('id,code,host_name,mood,budget,venues,revealed,created_at')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error || !plans?.length) return [];

    const ids = plans.map((p) => p.id as string);
    const [people, votes] = await Promise.all([
      supabase.from('participants').select('id,name,is_host,finished,plan_id').in('plan_id', ids),
      supabase.from('votes').select('participant_id,venue_id,yes,plan_id').in('plan_id', ids),
    ]);

    return buildPastNights(
      plans as PlanRowWithMeta[],
      (people.data ?? []) as (Participant & { plan_id: string })[],
      (votes.data ?? []) as (Vote & { plan_id: string })[],
    );
  } catch {
    return [];
  }
}

/** "Friday night", "last Tuesday", "3 Oct" — whichever is most useful at that distance. */
export function describeWhen(ms: number, now: number = Date.now()): string {
  if (!ms) return 'Earlier';
  const date = new Date(ms);
  const days = Math.floor((now - ms) / 86_400_000);
  if (days <= 0) return 'Tonight';
  if (days === 1) return 'Last night';
  if (days < 7) return date.toLocaleDateString(undefined, { weekday: 'long' });
  if (days < 14) return `Last ${date.toLocaleDateString(undefined, { weekday: 'long' })}`;
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
