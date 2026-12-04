import 'react-native-url-polyfill/auto';
import type { Venue } from './data';
import { RealtimeChannel, SupabaseClient, createClient } from '@supabase/supabase-js';

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

/** True once both keys are in .env. Until then the app runs in solo mode. */
export const isConfigured = URL.startsWith('http') && KEY.length > 20;

export const supabase: SupabaseClient | null = isConfigured
  ? createClient(URL, KEY, { auth: { persistSession: false }, realtime: { params: { eventsPerSecond: 5 } } })
  : null;

export type Participant = { id: string; name: string; is_host: boolean; finished: boolean };
export type Vote = { participant_id: string; venue_id: string; yes: boolean };

export type PlanRow = {
  id: string;
  code: string;
  host_name: string;
  mood: string;
  budget: number;
  venues: Venue[];
  revealed: boolean;
};

export type PlanState = { plan: PlanRow; participants: Participant[]; votes: Vote[] };

function need(): SupabaseClient {
  if (!supabase) throw new Error('Supabase is not configured. Add your keys to .env and restart.');
  return supabase;
}

/** Turns a Supabase error into a message worth showing someone. */
function fail(context: string, error: { message?: string } | null): never {
  const detail = error?.message ?? 'unknown error';
  if (/Failed to fetch|Network request failed/i.test(detail)) {
    throw new Error("Can't reach the server. Check your connection and try again.");
  }
  throw new Error(`${context}: ${detail}`);
}

export async function createPlan(hostName: string, mood: string, budget: number, venues: Venue[]) {
  const { data, error } = await need().rpc('create_plan', {
    p_host_name: hostName,
    p_mood: mood,
    p_budget: budget,
    p_venues: venues,
  });
  if (error) fail('Could not start the plan', error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) fail('Could not start the plan', { message: 'no plan came back' });
  return { planId: row.plan_id as string, code: row.plan_code as string, participantId: row.participant_id as string };
}

export async function joinPlan(code: string, name: string) {
  const { data, error } = await need().rpc('join_plan', { p_code: code.trim().toUpperCase(), p_name: name });
  if (error) {
    if (/no plan with that code/i.test(error.message)) throw new Error("That code doesn't match a plan. Check it and try again.");
    fail('Could not join', error);
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error("That code doesn't match a plan. Check it and try again.");
  return { planId: row.plan_id as string, participantId: row.participant_id as string };
}

export async function loadPlan(planId: string): Promise<PlanState> {
  const db = need();
  const [plan, participants, votes] = await Promise.all([
    db.from('plans').select('*').eq('id', planId).single(),
    db.from('participants').select('id,name,is_host,finished').eq('plan_id', planId).order('created_at'),
    db.from('votes').select('participant_id,venue_id,yes').eq('plan_id', planId),
  ]);
  if (plan.error) fail('Could not load the plan', plan.error);
  if (participants.error) fail('Could not load who joined', participants.error);
  if (votes.error) fail('Could not load the votes', votes.error);
  return {
    plan: plan.data as PlanRow,
    participants: (participants.data ?? []) as Participant[],
    votes: (votes.data ?? []) as Vote[],
  };
}

export async function castVote(planId: string, participantId: string, venueId: string, yes: boolean) {
  const { error } = await need()
    .from('votes')
    .upsert({ plan_id: planId, participant_id: participantId, venue_id: venueId, yes }, { onConflict: 'participant_id,venue_id' });
  if (error) fail('Could not save your vote', error);
}

/** Takes a vote back, so an undone swipe leaves nothing behind. */
export async function removeVote(participantId: string, venueId: string) {
  const { error } = await need().from('votes').delete().eq('participant_id', participantId).eq('venue_id', venueId);
  if (error) fail('Could not undo your vote', error);
}

export async function markFinished(participantId: string) {
  const { error } = await need().from('participants').update({ finished: true }).eq('id', participantId);
  if (error) fail('Could not mark you finished', error);
}

export async function revealPlan(planId: string) {
  const { error } = await need().from('plans').update({ revealed: true }).eq('id', planId);
  if (error) fail('Could not reveal the pick', error);
}

/**
 * Watches a plan. Realtime can miss an event on a flaky connection, so this also
 * re-reads the whole plan every few seconds as a safety net.
 */
export function watchPlan(planId: string, onState: (s: PlanState) => void, onError: (message: string) => void) {
  const db = need();
  let stopped = false;

  const refresh = async () => {
    if (stopped) return;
    try {
      const state = await loadPlan(planId);
      if (!stopped) onState(state);
    } catch (e) {
      if (!stopped) onError(e instanceof Error ? e.message : 'Lost contact with the plan.');
    }
  };

  const channel: RealtimeChannel = db
    .channel(`plan:${planId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'votes', filter: `plan_id=eq.${planId}` }, refresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'participants', filter: `plan_id=eq.${planId}` }, refresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'plans', filter: `id=eq.${planId}` }, refresh)
    .subscribe();

  refresh();
  const poll = setInterval(refresh, 4000);

  return () => {
    stopped = true;
    clearInterval(poll);
    db.removeChannel(channel);
  };
}
