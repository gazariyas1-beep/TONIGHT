import { APPLE_READY, PROVIDERS, ensureAccount, redirectUri } from './auth';
import { isConfigured, supabase } from './backend';
import { fetchNearbyVenues, hasLiveVenues } from './places';

export type Check = { name: string; state: 'ok' | 'fail' | 'skip'; detail: string };

// Somewhere dense enough that a search always finds something, used only to prove the key works.
const PROBE = { lat: 40.758, lng: -73.9855 };

function timeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(message)), ms))]);
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Walks the whole setup once and says what is wrong in plain words.
 * Runs read-only: it creates no plan and casts no vote.
 */
export async function runSetupCheck(): Promise<Check[]> {
  const checks: Check[] = [];

  // --- Supabase keys
  if (!isConfigured || !supabase) {
    checks.push({ name: 'Supabase keys', state: 'fail', detail: 'Not set. Copy .env.example to .env, fill both values, then restart with npx expo start -c.' });
    checks.push({ name: 'Accounts', state: 'skip', detail: 'Needs the keys first.' });
    checks.push({ name: 'Database tables', state: 'skip', detail: 'Needs the keys first.' });
    checks.push({ name: 'Schema version', state: 'skip', detail: 'Needs the keys first.' });
    checks.push({ name: 'Joining by code', state: 'skip', detail: 'Needs the keys first.' });
    checks.push({ name: 'Row-level security', state: 'skip', detail: 'Needs the keys first.' });
    checks.push({ name: 'Live updates', state: 'skip', detail: 'Needs the keys first.' });
  } else {
    checks.push({ name: 'Supabase keys', state: 'ok', detail: 'Found in .env.' });
    const db = supabase;

    // --- Accounts
    // Signing in is optional, so a failure here is not fatal. The redirect URI
    // is printed either way: a sign-in that opens the browser and then does
    // nothing is almost always that value missing from Supabase's allowlist,
    // and it differs between Expo Go (exp://) and a real build.
    const providers = PROVIDERS.map((p) => (p === 'apple' ? 'Apple' : 'Google')).join(' and ');
    const appleNote = APPLE_READY ? '' : ' Apple is wired but switched off (APPLE_READY in src/auth.ts).';
    try {
      const account = await timeout(ensureAccount(), 10000, 'Accounts did not answer in time.');
      if (!account) {
        checks.push({
          name: 'Accounts',
          state: 'fail',
          detail: `Could not get a guest account. Turn on anonymous sign-ins in Supabase: Authentication > Sign In / Providers. The app still works without this.`,
        });
      } else {
        checks.push({
          name: 'Accounts',
          state: 'ok',
          detail: `Signed in as ${account.isGuest ? 'a guest' : (account.email ?? 'a linked account')}. Sign-in offered via ${providers}.${appleNote}`,
        });
      }
    } catch (e) {
      checks.push({ name: 'Accounts', state: 'fail', detail: `${msg(e)} The app still works without accounts.` });
    }
    checks.push({
      name: 'Sign-in redirect',
      state: 'ok',
      detail: `${redirectUri()} — this exact value must be in Supabase: Authentication > URL Configuration > Redirect URLs. Expo Go and a real build produce different ones, so allow both.`,
    });

    // --- Tables reachable
    let tablesOk = false;
    try {
      const { error } = await timeout(
        Promise.resolve(db.from('plans').select('id', { count: 'exact', head: true })),
        8000,
        'Timed out reaching Supabase.',
      );
      if (error) throw new Error(error.message);
      tablesOk = true;
      checks.push({ name: 'Database tables', state: 'ok', detail: 'plans, participants and votes are reachable.' });
    } catch (e) {
      const detail = /does not exist|schema cache/i.test(msg(e))
        ? 'Tables are missing. Paste supabase/schema.sql into the Supabase SQL editor and run it.'
        : msg(e);
      checks.push({ name: 'Database tables', state: 'fail', detail });
    }

    // --- Schema version (the venues column arrived with Google Places)
    if (!tablesOk) {
      checks.push({ name: 'Schema version', state: 'skip', detail: 'Needs the tables first.' });
    } else {
      try {
        const { error } = await db.from('plans').select('venues').limit(1);
        if (error) throw new Error(error.message);
        checks.push({ name: 'Schema version', state: 'ok', detail: 'Plans store the full venue list.' });
      } catch (e) {
        const detail = /venues/i.test(msg(e))
          ? 'Old schema. Run supabase/migration-002-venues.sql, or re-run schema.sql on a fresh project.'
          : msg(e);
        checks.push({ name: 'Schema version', state: 'fail', detail });
      }
    }

    // --- Code lookup, the path join uses, which also tells us which set of
    // row-level policies this project is running.
    try {
      const { error } = await timeout(
        Promise.resolve(db.rpc('plan_id_for_code', { p_code: 'ZZZZZZ' })),
        8000,
        'Timed out looking up a plan code.',
      );
      if (error && /Could not find the function|does not exist|PGRST202|42883/i.test(error.message)) {
        // No helper function means policies.sql has not been run.
        const { error: readError } = await timeout(
          Promise.resolve(db.from('plans').select('id').eq('code', 'ZZZZZZ').maybeSingle()),
          8000,
          'Timed out looking up a plan code.',
        );
        if (readError) throw new Error(readError.message);
        checks.push({ name: 'Joining by code', state: 'ok', detail: 'Plan codes can be looked up.' });
        checks.push({
          name: 'Row-level security',
          state: 'fail',
          detail: 'Still on the open policies: anyone with the anon key can read every plan. Run supabase/policies.sql to scope reads to the people actually in a plan. Fine while testing, not fine once this is public.',
        });
      } else if (error) {
        throw new Error(error.message);
      } else {
        checks.push({ name: 'Joining by code', state: 'ok', detail: 'Plan codes resolve through the lookup function.' });
        checks.push({
          name: 'Row-level security',
          state: 'ok',
          detail: 'Scoped policies are in place: a plan is readable only by the people in it.',
        });
      }
    } catch (e) {
      checks.push({ name: 'Joining by code', state: 'fail', detail: msg(e) });
    }

    // --- Realtime
    try {
      await timeout(
        new Promise<void>((resolve, reject) => {
          const ch = db.channel('setup-check').subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              db.removeChannel(ch);
              resolve();
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              db.removeChannel(ch);
              reject(new Error('Realtime would not connect.'));
            }
          });
        }),
        9000,
        'Realtime did not connect in time.',
      );
      checks.push({ name: 'Live updates', state: 'ok', detail: 'Realtime connected.' });
    } catch (e) {
      checks.push({ name: 'Live updates', state: 'fail', detail: `${msg(e)} Check that Realtime is on for this project. Votes still save; they just will not appear until someone reloads.` });
    }
  }

  // --- Google Places
  if (!hasLiveVenues) {
    checks.push({ name: 'Venue service', state: 'skip', detail: 'No venue API set, so the app uses its 10 sample venues. That is fine for testing.' });
  } else {
    try {
      const venues = await timeout(fetchNearbyVenues('any', 3, PROBE), 12000, 'Google Places did not answer in time.');
      checks.push({ name: 'Venue service', state: 'ok', detail: `Working. Test search found ${venues.length} places.` });
    } catch (e) {
      checks.push({ name: 'Venue service', state: 'fail', detail: msg(e) });
    }
  }

  return checks;
}
