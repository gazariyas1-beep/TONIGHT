/**
 * UI sounds.
 *
 * Two decisions worth knowing about, both in configure():
 *
 * `playsInSilentMode: false` — if the phone is on silent, we stay silent.
 * These are interface noises, not media. Somebody who flipped the switch in a
 * bar meant it.
 *
 * `interruptionMode: 'mixWithOthers'` — never duck or pause what is already
 * playing. This app gets used while somebody's music is on, and interrupting a
 * speaker to tick at a swipe would be unforgivable.
 *
 * Everything is best effort. Audio hardware fails in strange ways and none of
 * it is worth an error in front of someone deciding where to eat, so every
 * path here swallows its failures.
 *
 * The files are generated, not recorded: see tools/make_sounds.py.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

export type Cue = 'yes' | 'no' | 'match';

const SOURCES: Record<Cue, number> = {
  yes: require('../assets/sounds/yes.wav'),
  no: require('../assets/sounds/no.wav'),
  match: require('../assets/sounds/match.wav'),
};

const KEY = 'tonights-plan/sound/v1';

const players: Partial<Record<Cue, AudioPlayer>> = {};
let enabled = true;
let configured = false;

/** Reads the saved preference. Defaults to on; silent mode still wins. */
export async function loadSoundPreference(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    enabled = raw !== 'off';
  } catch {
    enabled = true;
  }
  return enabled;
}

export function soundEnabled(): boolean {
  return enabled;
}

export async function setSoundEnabled(on: boolean): Promise<void> {
  enabled = on;
  try {
    await AsyncStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // The setting will not survive a restart. Not worth saying so.
  }
}

async function configure(): Promise<void> {
  if (configured) return;
  configured = true;
  try {
    await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' });
  } catch {
    // Older or unusual platforms: carry on with whatever the default is.
  }
}

function playerFor(cue: Cue): AudioPlayer | null {
  const existing = players[cue];
  if (existing) return existing;
  try {
    const made = createAudioPlayer(SOURCES[cue]);
    players[cue] = made;
    return made;
  } catch {
    return null;
  }
}

/**
 * Plays a cue. Deliberately not awaited by callers: a swipe should never wait
 * on audio.
 */
export function play(cue: Cue): void {
  if (!enabled) return;
  void configure();
  try {
    const player = playerFor(cue);
    if (!player) return;
    // Rewind first, or a fast second swipe plays nothing because the player is
    // still sitting at the end of the last one.
    void player.seekTo(0).catch(() => {});
    player.play();
  } catch {
    // Never let a sound break an interaction.
  }
}

/** Frees the players. Only needed if the app tears down its audio. */
export function releaseSounds(): void {
  for (const cue of Object.keys(players) as Cue[]) {
    try {
      players[cue]?.remove();
    } catch {
      // Already gone.
    }
    delete players[cue];
  }
}
