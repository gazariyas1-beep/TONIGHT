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

/** Code alphabet with no I, O, 0 or 1, so a code read aloud is unambiguous. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeCode(): string {
  let out = '';
  for (let i = 0; i < 6; i += 1) out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return out;
}

const isDuplicate = (message: string) => /duplicate key|unique constraint|23505/i.test(message);

/**
 * Starts a plan and puts the host in it. The code is minted here and retried on
 * the rare collision, which the unique index on plans.code catches.
 */
export async function createPlan(hostName: string, mood: string, budget: number, venues: Venue[]) {
  const db = need();
  let planId = '';
  let code = '';

  for (let tries = 0; tries < 12 && !planId; tries += 1) {
    code = makeCode();
    const { data, error } = await db
      .from('plans')
      .insert({ code, host_name: hostName, mood, budget, venues })
      .select('id')
      .single();
    if (!error && data) {
      planId = data.id as string;
      break;
    }
    if (error && !isDuplicate(error.message)) fail('Could not start the plan', error);
  }
  if (!planId) fail('Could not start the plan', { message: 'ran out of free plan codes, try again' });

  const { data: me, error: joinError } = await db
    .from('participants')
    .insert({ plan_id: planId, name: hostName, is_host: true })
    .select('id')
    .single();
  if (joinError || !me) fail('Could not add you to the plan', joinError);

  return { planId, code, participantId: me.id as string };
}

export async function joinPlan(code: string, name: string) {
  const db = need();
  const tidy = code.trim().toUpperCase();

  const { data: plan, error } = await db.from('plans').select('id').eq('code', tidy).maybeSingle();
  if (error) fail('Could not join', error);
  if (!plan) throw new Error("That code doesn't match a plan. Check it and try again.");

  const { data: me, error: joinError } = await db
    .from('participants')
    .insert({ plan_id: plan.id, name })
    .select('id')
    .single();
  if (joinError || !me) fail('Could not join', joinError);

  return { planId: plan.id as string, participantId: me.id as string };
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
