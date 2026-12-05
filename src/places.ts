import { Kind, Venue, hueOf } from './data';

/**
 * Where the venue API lives. This is a public URL, not a secret.
 *
 * The Google Places key is NOT here and must never be: anything in this file
 * ends up in the JS bundle, which anyone who downloads the app can read. The
 * key lives as a secret on the Worker in worker/index.ts, which also decides
 * the field mask, the place types and the result count.
 *
 * Set EXPO_PUBLIC_API_BASE to point at a different deployment, or to an empty
 * string to force the sample venues.
 */
const API_BASE = (process.env.EXPO_PUBLIC_API_BASE ?? 'https://tonight.gazariyas1.workers.dev')
  .trim()
  .replace(/\/+$/, '');

/** True when a venue API is configured. Without one the app uses its sample venues. */
export const hasLiveVenues = API_BASE.length > 0;

const SEARCH_URL = `${API_BASE}/api/places`;
const PHOTO_URL = `${API_BASE}/api/photo`;

// Which of our three vibes a Google place type belongs to. The server owns the
// list it actually sends to Google; this copy only reads results back.
const TYPES: Record<Kind, string[]> = {
  eat: ['restaurant', 'cafe'],
  drink: ['bar', 'night_club'],
  do: ['bowling_alley', 'movie_theater', 'art_gallery', 'tourist_attraction'],
};

const PRICE_MAP: Record<string, 1 | 2 | 3> = {
  PRICE_LEVEL_FREE: 1,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 3,
};

export type Coords = { lat: number; lng: number };

/** How far to look, in miles. Google caps a nearby search at about 31 miles. */
export const DISTANCES = [2, 5, 10, 25] as const;
export type Distance = (typeof DISTANCES)[number];
export const DEFAULT_DISTANCE: Distance = 10;

const METRES_PER_MILE = 1609.34;

type GPlace = {
  id: string;
  displayName?: { text?: string };
  primaryTypeDisplayName?: { text?: string };
  types?: string[];
  location?: { latitude: number; longitude: number };
  photos?: { name: string }[];
  priceLevel?: string;
  rating?: number;
  userRatingCount?: number;
  businessStatus?: string;
};

/**
 * Builds the image URL for a venue, from a sample photo or a Google photo name.
 * Google photos go through our own Worker, which adds the key and redirects to
 * Google's CDN, so no key appears in the app.
 */
export function photoUrl(v: Venue, maxPx = 900): string | undefined {
  if (v.photo) return v.photo;
  if (v.photoName && hasLiveVenues) {
    return `${PHOTO_URL}?name=${encodeURIComponent(v.photoName)}&max=${Math.round(maxPx)}`;
  }
  return undefined;
}

function milesBetween(a: Coords, b: Coords): number {
  const R = 3958.8;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}

function kindOf(types: string[] | undefined): Kind {
  const t = types ?? [];
  if (t.some((x) => TYPES.drink.includes(x))) return 'drink';
  if (t.some((x) => TYPES.do.includes(x))) return 'do';
  return 'eat';
}

function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2);
  return letters.toUpperCase();
}

/** One line under the venue name, built from what Google gives without paying for a description. */
function describe(p: GPlace): string {
  const label = p.primaryTypeDisplayName?.text ?? 'Spot nearby';
  if (p.rating && p.userRatingCount) {
    const count = p.userRatingCount >= 1000 ? `${Math.round(p.userRatingCount / 100) / 10}k` : String(p.userRatingCount);
    return `${label} · ${p.rating.toFixed(1)}★ from ${count} reviews`;
  }
  return label;
}

function toVenue(p: GPlace, from: Coords): Venue | null {
  const name = p.displayName?.text;
  if (!name || !p.location) return null;
  if (p.businessStatus && p.businessStatus !== 'OPERATIONAL') return null;
  return {
    id: p.id,
    name,
    kind: kindOf(p.types),
    price: p.priceLevel ? PRICE_MAP[p.priceLevel] ?? 2 : 2,
    dist: milesBetween(from, { lat: p.location.latitude, lng: p.location.longitude }),
    line: describe(p),
    hue: hueOf(name),
    ini: initials(name),
    photoName: p.photos?.[0]?.name,
  };
}

/**
 * Finds real venues near the given point. Throws a readable error so the caller
 * can fall back to the sample list and tell the user why.
 */
export async function fetchNearbyVenues(
  mood: 'any' | Kind,
  budget: number,
  at: Coords,
  miles: number = DEFAULT_DISTANCE,
): Promise<Venue[]> {
  if (!hasLiveVenues) throw new Error('No venue API configured.');

  let res: Response;
  try {
    res = await fetch(SEARCH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mood,
        lat: at.lat,
        lng: at.lng,
        radius: Math.min(miles * METRES_PER_MILE, 50000),
      }),
    });
  } catch {
    throw new Error("Can't reach the venue service. Check your connection.");
  }

  if (!res.ok) {
    // The server sends a readable reason; fall back to the status if it didn't.
    const said = await res
      .json()
      .then((b) => (b && typeof (b as { error?: unknown }).error === 'string' ? (b as { error: string }).error : ''))
      .catch(() => '');
    if (res.status === 503) throw new Error(said || 'The venue service has no Google Places key set.');
    if (res.status === 429) throw new Error(said || 'Too many searches right now. Try again shortly.');
    throw new Error(said || `The venue service returned error ${res.status}.`);
  }

  const data = (await res.json()) as { places?: GPlace[] };
  const venues = (data.places ?? [])
    .map((p) => toVenue(p, at))
    .filter((v): v is Venue => v !== null)
    .filter((v) => v.price <= budget);

  if (!venues.length) {
    throw new Error(`Nothing matched within ${miles} miles. Try a wider search, a higher budget, or a different vibe.`);
  }

  // Nearest first, then take a deck's worth.
  return venues.sort((a, b) => a.dist - b.dist).slice(0, 6);
}
