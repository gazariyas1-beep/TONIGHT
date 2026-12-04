import type { Venue } from './data';
import type { PlanState } from './backend';

export type Row = { v: Venue; votes: boolean[]; yes: number };

/** Orders venues by how many people said yes, nearest first on a tie. */
export function rank(deck: Venue[], voterCount: number, votedYes: (voterIndex: number, venueId: string) => boolean): Row[] {
  return deck
    .map((v) => {
      const votes = Array.from({ length: voterCount }, (_, i) => votedYes(i, v.id));
      return { v, votes, yes: votes.filter(Boolean).length };
    })
    .sort((a, b) => b.yes - a.yes || a.v.dist - b.v.dist);
}

/** Builds the result table from what the server holds for a live plan. */
export function rankFromPlan(state: PlanState): { rows: Row[]; people: string[] } {
  const deck = state.plan.venues;
  const people = state.participants.map((p) => p.name);
  const yesSet = new Set(state.votes.filter((v) => v.yes).map((v) => `${v.participant_id}|${v.venue_id}`));
  const rows = rank(deck, people.length, (i, venueId) => yesSet.has(`${state.participants[i].id}|${venueId}`));
  return { rows, people };
}

/** Makes names unique for display, so two Sams don't look like one person. */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const count = (seen.get(n) ?? 0) + 1;
    seen.set(n, count);
    return count === 1 ? n : `${n} ${count}`;
  });
}
