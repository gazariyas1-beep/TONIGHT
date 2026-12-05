/**
 * Whether the walkthrough has been seen.
 *
 * Versioned so a future rewrite of the intro can show itself again without
 * clearing anything else. Storage is best effort: if it fails we would rather
 * show the intro twice than block someone out of the app, so every path
 * resolves rather than throwing.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'tonights-plan/seen-intro/v1';

export async function hasSeenIntro(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY)) === 'yes';
  } catch {
    // Can't tell, so assume seen. Showing the intro to a returning user every
    // launch is worse than skipping it once for a new one.
    return true;
  }
}

export async function markIntroSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, 'yes');
  } catch {
    // Not worth interrupting anyone over.
  }
}

/** For testing the intro again without reinstalling. */
export async function forgetIntro(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    // Nothing to do.
  }
}
