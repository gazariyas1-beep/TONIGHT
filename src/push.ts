/**
 * Push notification groundwork.
 *
 * What is here: asking permission at a sensible moment, getting the device's
 * Expo push token, and storing it against the current account.
 *
 * What is NOT here: actually sending anything. That needs a server triggered
 * by a database change ("Robel voted", "your group picked Ember Pizza"), and
 * it cannot be tested from Expo Go at all — push needs a real build. See the
 * README for the delivery path.
 *
 * Permission is asked only when it is obviously worth it: the moment you are
 * waiting on other people. Asking on first launch, before anyone understands
 * what the app does, is how you get it denied forever.
 */
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { supabase } from './backend';

/** Foreground behaviour: a vote landing should not cover the screen. */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export type PushState = 'granted' | 'denied' | 'unsupported' | 'unconfigured';

/**
 * EAS project id, which Expo's push service needs to route to this app. It
 * only exists once the project has been linked with `eas init`, so everything
 * here degrades to 'unconfigured' rather than throwing before that.
 */
function projectId(): string | null {
  const fromExtra = Constants.expoConfig?.extra?.eas?.projectId;
  const fromEas = (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId;
  const id = (typeof fromExtra === 'string' && fromExtra) || (typeof fromEas === 'string' && fromEas) || '';
  return id || null;
}

/** Whether push could work here at all. Simulators and the web cannot. */
export function pushSupported(): boolean {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

/**
 * Asks for permission if it has not been decided, and returns what happened.
 * Never prompts twice: once denied, the OS ignores further asks anyway.
 */
export async function requestPush(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  try {
    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== 'granted' && existing.canAskAgain) {
      status = (await Notifications.requestPermissionsAsync()).status;
    }
    if (status !== 'granted') return 'denied';
    return projectId() ? 'granted' : 'unconfigured';
  } catch {
    return 'unsupported';
  }
}

/**
 * The device's Expo push token, or null if it cannot be had. Android also
 * needs a channel or notifications arrive silently and unsorted.
 */
export async function pushToken(): Promise<string | null> {
  const id = projectId();
  if (!id || !pushSupported()) return null;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('plans', {
        name: 'Plans',
        importance: Notifications.AndroidImportance.DEFAULT,
        sound: null,
      });
    }
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    return data || null;
  } catch {
    return null;
  }
}

/**
 * Stores the token against the signed-in account so a server can find it
 * later. Upserts on the token itself: the same device re-registering must not
 * create a second row, or everyone gets duplicate notifications.
 */
export async function registerPushToken(): Promise<boolean> {
  if (!supabase) return false;
  const token = await pushToken();
  if (!token) return false;
  try {
    const { error } = await supabase
      .from('push_tokens')
      .upsert({ token, platform: Platform.OS }, { onConflict: 'token' });
    return !error;
  } catch {
    return false;
  }
}

/**
 * Asks, then registers. Returns why it did not work, for the setup screen.
 * Safe to call more than once.
 */
export async function enablePush(): Promise<{ ok: boolean; state: PushState }> {
  const state = await requestPush();
  if (state !== 'granted') return { ok: false, state };
  return { ok: await registerPushToken(), state };
}
