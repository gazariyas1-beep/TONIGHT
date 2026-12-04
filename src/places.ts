import { Kind, Venue, hueOf } from './data';

const KEY = process.env.EXPO_PUBLIC_GOOGLE_PLACES_KEY ?? '';

/** True once a Google Places key is in .env. Until then the app uses its sample venues. */
export const hasPlacesKey = KEY.length > 20;

const ENDPOINT = 'https://places.googleapis.com/v1/places:searchNearby';

// Only fields we actually show. Every extra field costs money on each call.
const FIELDS = [
  'places.id',
  'places.displayName',
  'places.primaryTypeDisplayName',
  'places.types',
  'places.location',
  'places.photos',
  'places.priceLevel',
  'places.rating',
  'places.userRatingCount',
  'places.businessStatus',
].join(',');

// Google place types that map onto each of our three vibes.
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

/** Builds the image URL for a venue, from a sample photo or a Google photo name. */
export function photoUrl(v: Venue, maxPx = 900): string | undefined {
  if (v.photo) return v.photo;
  if (v.photoName && KEY) return `https://places.googleapis.com/v1/${v.photoName}/media?maxHeightPx=${maxPx}&maxWidthPx=${maxPx}&key=${KEY}`;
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
  radiusMeters = 4000,
): Promise<Venue[]> {
  if (!hasPlacesKey) throw new Error('No Google Places key set.');

  const includedTypes = mood === 'any' ? [...TYPES.eat, ...TYPES.drink, ...TYPES.do] : TYPES[mood];

  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': KEY, 'X-Goog-FieldMask': FIELDS },
      body: JSON.stringify({
        includedTypes,
        maxResultCount: 20,
        rankPreference: 'POPULARITY',
        locationRestriction: { circle: { center: { latitude: at.lat, longitude: at.lng }, radius: radiusMeters } },
      }),
    });
  } catch {
    throw new Error("Can't reach Google Places. Check your connection.");
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    if (res.status === 403) throw new Error('Google rejected the Places key. Check that the Places API (New) is enabled and the key is unrestricted for testing.');
    if (res.status === 400) throw new Error(`Google Places rejected the request: ${body.slice(0, 160)}`);
    throw new Error(`Google Places error ${res.status}.`);
  }

  const data = (await res.json()) as { places?: GPlace[] };
  const venues = (data.places ?? [])
    .map((p) => toVenue(p, at))
    .filter((v): v is Venue => v !== null)
    .filter((v) => v.price <= budget);

  if (!venues.length) throw new Error('No places matched nearby. Try a wider budget or a different vibe.');

  // Nearest first, then take a deck's worth.
  return venues.sort((a, b) => a.dist - b.dist).slice(0, 6);
}
