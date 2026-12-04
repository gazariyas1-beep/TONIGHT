import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'tonights-plan/session/v1';

export type SavedSession = {
  name: string;
  planId?: string;
  participantId?: string;
  code?: string;
  savedAt?: number;
};

/** A plan older than this is not worth offering to rejoin. */
const STALE_MS = 12 * 60 * 60 * 1000;

/**
 * Remembers who you are and which plan you are in, so reloading the app
 * rejoins the same seat instead of adding a second person to the vote count.
 * Storage is best effort: every failure here is survivable, so none of it throws.
 */
export async function loadSession(): Promise<SavedSession | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as SavedSession;
    if (typeof s?.name !== 'string') return null;
    if (s.savedAt && Date.now() - s.savedAt > STALE_MS) {
      return { name: s.name };
    }
    return s;
  } catch {
    return null;
  }
}

export async function saveSession(s: SavedSession): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify({ ...s, savedAt: Date.now() }));
  } catch {
    // Not worth interrupting the night over.
  }
}

/** Forgets the current plan but keeps the name, so you do not retype it. */
export async function clearPlan(name: string): Promise<void> {
  await saveSession({ name });
}
