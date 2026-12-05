import AsyncStorage from '@react-native-async-storage/async-storage';
import * as audio from 'expo-audio';
import { loadSoundPreference, play, setSoundEnabled, soundEnabled } from '../src/sound';

const store = AsyncStorage as unknown as { __setBroken: (v: boolean) => void; __clear: () => void };
const a = audio as unknown as { __played: () => string[]; __mode: () => Record<string, unknown> | null; __reset: () => void };

let pass = 0, fail = 0;
const ok = (label: string, cond: boolean, extra = '') => {
  if (cond) { console.log(`  PASS  ${label}`); pass++; }
  else { console.log(`  FAIL  ${label} ${extra}`); fail++; }
};

async function main() {
  store.__clear(); a.__reset();

  ok('sound is on by default', (await loadSoundPreference()) === true);

  play('yes');
  ok('a cue plays when enabled', a.__played().length === 1, JSON.stringify(a.__played()));

  // The two settings that matter: respect the silent switch, never interrupt
  // whatever the user is already listening to.
  const mode = a.__mode();
  ok('does not override silent mode', mode?.playsInSilentMode === false, JSON.stringify(mode));
  ok('mixes instead of ducking other audio', mode?.interruptionMode === 'mixWithOthers', JSON.stringify(mode));

  a.__reset();
  await setSoundEnabled(false);
  ok('preference reports off', soundEnabled() === false);
  play('yes'); play('no'); play('match');
  ok('muting actually silences every cue', a.__played().length === 0, JSON.stringify(a.__played()));

  ok('off survives a restart', (await loadSoundPreference()) === false);

  await setSoundEnabled(true);
  ok('on survives a restart', (await loadSoundPreference()) === true);
  a.__reset();
  play('match');
  ok('cues resume once re-enabled', a.__played().length === 1);

  // Broken storage should leave sound working rather than silently dead.
  store.__clear();
  store.__setBroken(true);
  ok('unreadable storage defaults to on', (await loadSoundPreference()) === true);
  let threw = false;
  try { await setSoundEnabled(false); } catch { threw = true; }
  ok('saving never throws when storage is broken', threw === false);

  store.__clear();
  console.log(`\n  ${pass} passed, ${fail} failed`);
  process.exit(fail);
}
main();
