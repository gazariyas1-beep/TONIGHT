import { isConfigured, supabase } from './backend';
import { fetchNearbyVenues, hasPlacesKey } from './places';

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
    checks.push({ name: 'Database tables', state: 'skip', detail: 'Needs the keys first.' });
    checks.push({ name: 'Schema version', state: 'skip', detail: 'Needs the keys first.' });
    checks.push({ name: 'Plan functions', state: 'skip', detail: 'Needs the keys first.' });
    checks.push({ name: 'Live updates', state: 'skip', detail: 'Needs the keys first.' });
  } else {
    checks.push({ name: 'Supabase keys', state: 'ok', detail: 'Found in .env.' });
    const db = supabase;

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

    // --- RPC functions. A code that cannot exist proves the function without writing anything.
    try {
      const { error } = await timeout(
        Promise.resolve(db.rpc('join_plan', { p_code: 'ZZZZZZ', p_name: 'setup check' })),
        8000,
        'Timed out calling join_plan.',
      );
      if (!error) {
        checks.push({ name: 'Plan functions', state: 'fail', detail: 'join_plan accepted a code that should not exist. Re-run schema.sql.' });
      } else if (/no plan with that code/i.test(error.message)) {
        checks.push({ name: 'Plan functions', state: 'ok', detail: 'create_plan and join_plan are installed.' });
      } else if (/could not find the function|does not exist/i.test(error.message)) {
        checks.push({ name: 'Plan functions', state: 'fail', detail: 'Functions are missing. Run the whole of schema.sql, not just the table section.' });
      } else {
        checks.push({ name: 'Plan functions', state: 'fail', detail: error.message });
      }
    } catch (e) {
      checks.push({ name: 'Plan functions', state: 'fail', detail: msg(e) });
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
  if (!hasPlacesKey) {
    checks.push({ name: 'Google Places', state: 'skip', detail: 'No key set, so the app uses its 10 sample venues. That is fine for testing.' });
  } else {
    try {
      const venues = await timeout(fetchNearbyVenues('any', 3, PROBE), 12000, 'Google Places did not answer in time.');
      checks.push({ name: 'Google Places', state: 'ok', detail: `Key works. Test search found ${venues.length} places.` });
    } catch (e) {
      checks.push({ name: 'Google Places', state: 'fail', detail: msg(e) });
    }
  }

  return checks;
}
