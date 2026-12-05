import AsyncStorage from '@react-native-async-storage/async-storage';
import { forgetIntro, hasSeenIntro, markIntroSeen } from '../src/firstRun';

// Exposed by the in-memory stub in tests/run.mjs.
const store = AsyncStorage as unknown as { __setBroken: (v: boolean) => void; __clear: () => void };

let pass = 0, fail = 0;
const ok = (label: string, cond: boolean, extra = '') => {
  if (cond) { console.log(`  PASS  ${label}`); pass++; }
  else { console.log(`  FAIL  ${label} ${extra}`); fail++; }
};

async function main() {
  store.__clear();
  ok('a fresh install has not seen the intro', (await hasSeenIntro()) === false);

  await markIntroSeen();
  ok('after marking, the intro is seen', (await hasSeenIntro()) === true);
  ok('and it stays seen on the next launch', (await hasSeenIntro()) === true);

  await forgetIntro();
  ok('forgetting brings the intro back', (await hasSeenIntro()) === false);

  // The important decision: when storage is unreadable we claim the intro was
  // already seen. Showing it to a returning user every single launch is worse
  // than skipping it once for a new one.
  store.__clear();
  store.__setBroken(true);
  ok('unreadable storage reports seen, not unseen', (await hasSeenIntro()) === true);

  // And none of the writers may throw into the UI.
  let threw = false;
  try { await markIntroSeen(); await forgetIntro(); } catch { threw = true; }
  ok('writes never throw when storage is broken', threw === false);

  store.__clear();
  console.log(`\n  ${pass} passed, ${fail} failed`);
  process.exit(fail);
}
main();
