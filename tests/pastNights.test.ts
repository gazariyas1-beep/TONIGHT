import { buildPastNights, describeWhen } from '../src/pastNights';

let pass = 0, fail = 0;
const ok = (label: string, cond: boolean, extra = '') => {
  if (cond) { console.log(`  PASS  ${label}`); pass++; }
  else { console.log(`  FAIL  ${label} ${extra}`); fail++; }
};

const venue = (id: string, name: string, dist: number) =>
  ({ id, name, kind: 'eat', price: 2, dist, line: '', hue: 1, ini: 'XX' }) as any;

const plan = (id: string, code: string, created: string, venues: any[], revealed = true) =>
  ({ id, code, host_name: 'Azi', mood: 'eat', budget: 2, venues, revealed, created_at: created }) as any;

const A = venue('v1', 'Ember Pizza', 1.2);
const B = venue('v2', 'Blue Room', 0.4);

// --- three people, Ember wins 2-1
const plans = [plan('p1', 'AB3K9M', '2026-12-01T20:00:00Z', [A, B])];
const people = [
  { id: 'u1', name: 'Azi', is_host: true, finished: true, plan_id: 'p1' },
  { id: 'u2', name: 'Robel', is_host: false, finished: true, plan_id: 'p1' },
  { id: 'u3', name: 'Sam', is_host: false, finished: true, plan_id: 'p1' },
];
const votes = [
  { participant_id: 'u1', venue_id: 'v1', yes: true, plan_id: 'p1' },
  { participant_id: 'u2', venue_id: 'v1', yes: true, plan_id: 'p1' },
  { participant_id: 'u3', venue_id: 'v1', yes: false, plan_id: 'p1' },
  { participant_id: 'u1', venue_id: 'v2', yes: true, plan_id: 'p1' },
];
let out = buildPastNights(plans as any, people as any, votes as any);
ok('one night returned', out.length === 1);
ok('winner is the most-liked venue', out[0].winner?.name === 'Ember Pizza', JSON.stringify(out[0].winner));
ok('winner yes count is right', out[0].winner?.yes === 2, String(out[0].winner?.yes));
ok('people counted', out[0].people === 3, String(out[0].people));

// --- nobody voted yes: that is no pick, not "first venue wins"
out = buildPastNights(plans as any, people as any, [
  { participant_id: 'u1', venue_id: 'v1', yes: false, plan_id: 'p1' },
] as any);
ok('all-no night has no winner', out[0].winner === null, JSON.stringify(out[0].winner));

// --- no votes at all
out = buildPastNights(plans as any, people as any, []);
ok('unvoted night has no winner', out[0].winner === null);

// --- a tie goes to the nearer venue (matches the live results screen)
out = buildPastNights(plans as any, people as any, [
  { participant_id: 'u1', venue_id: 'v1', yes: true, plan_id: 'p1' },
  { participant_id: 'u2', venue_id: 'v2', yes: true, plan_id: 'p1' },
] as any);
ok('tie breaks to the nearer venue', out[0].winner?.name === 'Blue Room', JSON.stringify(out[0].winner));

// --- several plans sort newest first, and rows never cross between plans
const many = [
  plan('p1', 'AAA111', '2026-11-20T20:00:00Z', [A, B]),
  plan('p2', 'BBB222', '2026-12-02T20:00:00Z', [A, B]),
];
const manyPeople = [
  { id: 'u1', name: 'Azi', is_host: true, finished: true, plan_id: 'p1' },
  { id: 'u9', name: 'Azi', is_host: true, finished: true, plan_id: 'p2' },
];
const manyVotes = [
  { participant_id: 'u1', venue_id: 'v1', yes: true, plan_id: 'p1' },
  { participant_id: 'u9', venue_id: 'v2', yes: true, plan_id: 'p2' },
];
out = buildPastNights(many as any, manyPeople as any, manyVotes as any);
ok('newest night first', out[0].code === 'BBB222', out.map((o) => o.code).join(','));
ok('each plan keeps its own winner', out[0].winner?.name === 'Blue Room' && out[1].winner?.name === 'Ember Pizza',
   JSON.stringify(out.map((o) => o.winner?.name)));
ok('votes do not leak between plans', out[0].people === 1 && out[1].people === 1);

// --- a plan with no participant rows must not crash
out = buildPastNights([plan('p3', 'CCC333', '2026-12-03T20:00:00Z', [A])] as any, [], []);
ok('empty plan survives', out.length === 1 && out[0].winner === null && out[0].people === 0);

// --- dates
const now = Date.parse('2026-12-05T18:00:00Z');
ok('today reads Tonight', describeWhen(Date.parse('2026-12-05T02:00:00Z'), now) === 'Tonight');
ok('yesterday reads Last night', describeWhen(Date.parse('2026-12-04T02:00:00Z'), now) === 'Last night');
ok('this week reads a weekday', /day$/.test(describeWhen(Date.parse('2026-12-01T02:00:00Z'), now)));
ok('older reads a date', /\d/.test(describeWhen(Date.parse('2026-10-03T02:00:00Z'), now)));
ok('missing date survives', describeWhen(0, now) === 'Earlier');

console.log(`\n  ${pass} passed, ${fail} failed`);
process.exit(fail);
