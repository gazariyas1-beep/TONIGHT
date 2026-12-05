import { Linking, Platform, Share } from 'react-native';
import * as ExpoLinking from 'expo-linking';
import * as Sharing from 'expo-sharing';
import { PRICE, Venue } from './data';

/**
 * A link that opens the app straight into a plan. In a real build this is
 * tonightsplan://join/ABC123; in Expo Go it is the exp:// development URL,
 * which still works for testing between two devices on the same project.
 */
export function inviteLink(code: string): string {
  return ExpoLinking.createURL(`/join/${code}`);
}

/**
 * Pulls a plan code out of an incoming link, or null if there isn't one.
 *
 * Reads the raw URL rather than a parsed one on purpose: a custom scheme like
 * tonightsplan://join/ABC123 puts "join" in the hostname on some platforms and
 * in the path on others, and the dev-build link adds a /--/ prefix. Matching
 * the text is the one shape that holds everywhere.
 */
export function codeFromLink(url: string): string | null {
  if (!url) return null;
  const found = url.match(/(?:join\/|[?&]code=)([A-Za-z0-9]{6})(?:[/?#&]|$)/i)?.[1];
  const code = (found ?? '').toUpperCase();
  return /^[A-Z0-9]{6}$/.test(code) ? code : null;
}

/** Opens the system share sheet with the invite. Returns false if it was dismissed. */
export async function shareInvite(code: string, hostName: string): Promise<boolean> {
  const link = inviteLink(code);
  const message = `${hostName || 'Someone'} started a plan for tonight. Tap to swipe on where we go: ${link}\n\nOr open Tonight's Plan and join with code ${code}.`;
  try {
    const res = await Share.share({ message, ...(Platform.OS === 'ios' ? { url: link } : {}) });
    return res.action === Share.sharedAction;
  } catch {
    return false;
  }
}

/**
 * Shares a captured image of the result, falling back to the text version when
 * the capture fails or the platform has no file sharing (web).
 */
export async function shareResultImage(
  capture: () => Promise<string>,
  fallback: () => Promise<boolean>,
): Promise<boolean> {
  try {
    if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) return fallback();
    const uri = await capture();
    await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: "Tonight's pick", UTI: 'public.png' });
    return true;
  } catch {
    return fallback();
  }
}

export async function shareResult(venue: Venue, yes: number, of: number, time: string): Promise<boolean> {
  const message = `Tonight: ${venue.name} at ${time}.\n${yes} of ${of} voted yes. ${venue.line} · ${PRICE[venue.price]} · ${venue.dist} mi away.\n\nDecided with Tonight's Plan.`;
  try {
    const res = await Share.share({ message });
    return res.action === Share.sharedAction;
  } catch {
    return false;
  }
}

/**
 * Opens the venue in a maps app. Venues from Google Places carry a real place
 * id, which pins the exact business; sample venues fall back to a name search.
 */
/**
 * Opens the place on Google Maps, where a bookable restaurant shows its own
 * Reserve or Order button.
 *
 * Deliberately not an OpenTable or Resy deep link: those only work for venues
 * on that particular network, and a dead link on the winner is worse than one
 * extra tap. Google already knows which booking partner a place uses, if any.
 *
 * For a venue with no Google place id — the built-in samples — this falls back
 * to a plain search, which is the honest best effort.
 */
export async function openReservation(venue: Venue): Promise<boolean> {
  const looksLikePlaceId = /^[A-Za-z0-9_-]{20,}$/.test(venue.id);
  const url = looksLikePlaceId
    ? `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(venue.id)}`
    : `https://www.google.com/search?q=${encodeURIComponent(`${venue.name} reservation`)}`;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

/** True when booking is worth offering: somewhere you sit down and eat. */
export function canBook(venue: Venue): boolean {
  return venue.kind === 'eat';
}

export async function openDirections(venue: Venue): Promise<boolean> {
  const looksLikePlaceId = /^[A-Za-z0-9_-]{20,}$/.test(venue.id);
  const query = encodeURIComponent(venue.name);
  const url = looksLikePlaceId
    ? `https://www.google.com/maps/search/?api=1&query=${query}&query_place_id=${venue.id}`
    : `https://www.google.com/maps/search/?api=1&query=${query}`;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
