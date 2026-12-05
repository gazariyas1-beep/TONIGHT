/**
 * Tonight's Plan — API worker.
 *
 * This exists for one reason: the Google Places key must not ship inside the
 * app. Anything in the JS bundle is readable by anyone who downloads the app,
 * and a leaked key can be spent until it is rotated. Here the key lives as a
 * Worker secret and never leaves Cloudflare.
 *
 * The same Worker also serves the web build through the ASSETS binding, so
 * there is nothing extra to deploy.
 *
 * NOTE ON ABUSE: this is an unauthenticated proxy, so it is a smaller hole
 * than a leaked key rather than no hole at all. Someone who finds the URL can
 * still spend quota. What limits the damage:
 *   - the venue type list lives here, so callers cannot request expensive fields
 *   - the field mask, result count and radius are capped here
 *   - answers are cached at the edge per ~110m square, so repeat calls are free
 * Put a real login in front of it before launch, and cap the key's quota in
 * the Google Cloud console regardless.
 */

/// <reference types="@cloudflare/workers-types" />

import { PRIVACY_HTML } from './privacy';

type Env = {
  ASSETS: Fetcher;
  GOOGLE_PLACES_KEY?: string;
  /** Apple Developer Team ID, for the app-site-association file. */
  APPLE_TEAM_ID?: string;
  /** iOS bundle identifier, if it ever differs from the default below. */
  IOS_BUNDLE_ID?: string;
  /** Android package name. */
  ANDROID_PACKAGE?: string;
  /** SHA-256 fingerprint of the Android signing certificate, colon-separated. */
  ANDROID_CERT_SHA256?: string;
};

const DEFAULT_IOS_BUNDLE = 'com.gazariyas.tonightsplan';
const DEFAULT_ANDROID_PACKAGE = 'com.gazariyas.tonightsplan';

/** Only the fields the app actually shows. Every extra field costs money per call. */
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

/** Kept server-side so a caller cannot ask Google for arbitrary place types. */
const PLACE_TYPES: Record<string, string[]> = {
  eat: ['restaurant', 'cafe'],
  drink: ['bar', 'night_club'],
  do: ['bowling_alley', 'movie_theater', 'art_gallery', 'tourist_attraction'],
};
const ALL_TYPES = [...new Set(Object.values(PLACE_TYPES).flat())];

const MAX_RESULTS = 20;
const MAX_RADIUS_M = 50_000; // Google's own ceiling for a nearby search
const MIN_RADIUS_M = 500;
const SEARCH_TTL_S = 600; // 10 minutes — venues do not move
const PHOTO_TTL_S = 3_600;

const SEARCH_PATH = '/api/places';
const PHOTO_PATH = '/api/photo';
const AASA_PATH = '/.well-known/apple-app-site-association';
const ASSETLINKS_PATH = '/.well-known/assetlinks.json';
const PRIVACY_PATH = '/privacy';

// ---------------------------------------------------------------- helpers

function corsFor(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin');
  // A native app sends no Origin. The web build is same-origin. Everything else
  // is for local development. CORS is not a security boundary here — curl
  // ignores it — so this only decides which browsers may call us.
  if (!origin) return {};
  let ok = false;
  try {
    const u = new URL(origin);
    ok =
      u.origin === new URL(request.url).origin ||
      u.hostname === 'localhost' ||
      u.hostname === '127.0.0.1';
  } catch {
    ok = false;
  }
  return ok
    ? {
        'Access-Control-Allow-Origin': origin,
        'Vary': 'Origin',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      }
    : {};
}

function json(body: unknown, status: number, request: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsFor(request),
    },
  });
}

function fail(message: string, status: number, request: Request): Response {
  return json({ error: message }, status, request);
}

function num(v: unknown): number | null {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : null;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

type Query = { mood: string; lat: number; lng: number; radius: number };

/** Validates the request and rounds the point, which also buys cache hits. */
function parseQuery(body: unknown): Query | { error: string } {
  // typeof [] is 'object' too, so arrays need their own check to report honestly.
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { error: 'Expected a JSON object.' };
  }
  const b = body as Record<string, unknown>;

  const mood = typeof b.mood === 'string' ? b.mood : '';
  if (mood !== 'any' && !(mood in PLACE_TYPES)) {
    return { error: 'mood must be one of: any, eat, drink, do.' };
  }

  const lat = num(b.lat);
  const lng = num(b.lng);
  if (lat === null || lng === null) return { error: 'lat and lng are required numbers.' };
  if (lat < -90 || lat > 90) return { error: 'lat must be between -90 and 90.' };
  if (lng < -180 || lng > 180) return { error: 'lng must be between -180 and 180.' };

  const radius = num(b.radius);
  if (radius === null) return { error: 'radius is required, in metres.' };

  return {
    mood,
    // ~110 m of precision: plenty for "near me", and it means everyone on the
    // same block shares one cached answer.
    lat: Math.round(lat * 1000) / 1000,
    lng: Math.round(lng * 1000) / 1000,
    radius: Math.round(clamp(radius, MIN_RADIUS_M, MAX_RADIUS_M)),
  };
}

// ---------------------------------------------------------------- search

async function handleSearch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (request.method !== 'POST') return fail('Use POST.', 405, request);
  if (!env.GOOGLE_PLACES_KEY) {
    return fail('This server has no Google Places key set.', 503, request);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail('Expected a JSON body.', 400, request);
  }

  const q = parseQuery(body);
  if ('error' in q) return fail(q.error, 400, request);

  const cache = caches.default;
  const cacheKey = new Request(
    `https://places.cache/${q.mood}/${q.lat},${q.lng}/${q.radius}`,
    { method: 'GET' },
  );

  const hit = await cache.match(cacheKey);
  if (hit) {
    const h = new Headers(hit.headers);
    for (const [k, v] of Object.entries(corsFor(request))) h.set(k, v);
    h.set('X-Cache', 'hit');
    return new Response(hit.body, { status: hit.status, headers: h });
  }

  let res: Response;
  try {
    res = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': env.GOOGLE_PLACES_KEY,
        'X-Goog-FieldMask': FIELDS,
      },
      body: JSON.stringify({
        includedTypes: q.mood === 'any' ? ALL_TYPES : PLACE_TYPES[q.mood],
        maxResultCount: MAX_RESULTS,
        rankPreference: 'POPULARITY',
        locationRestriction: {
          circle: { center: { latitude: q.lat, longitude: q.lng }, radius: q.radius },
        },
      }),
    });
  } catch {
    return fail("Can't reach Google Places right now.", 502, request);
  }

  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 200);
    if (res.status === 403) {
      // Deliberately vague to the caller; the real reason goes to the log.
      console.error('Places rejected the key:', detail);
      return fail('The venue service is not configured correctly.', 502, request);
    }
    if (res.status === 429) return fail('Too many searches right now. Try again shortly.', 429, request);
    console.error(`Places error ${res.status}:`, detail);
    return fail('The venue service returned an error.', 502, request);
  }

  const data = (await res.json()) as { places?: unknown[] };
  const payload = JSON.stringify({ places: data.places ?? [] });

  const stored = new Response(payload, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${SEARCH_TTL_S}`,
    },
  });
  ctx.waitUntil(cache.put(cacheKey, stored.clone()));

  const h = new Headers(stored.headers);
  for (const [k, v] of Object.entries(corsFor(request))) h.set(k, v);
  h.set('X-Cache', 'miss');
  return new Response(payload, { headers: h });
}

// ---------------------------------------------------------------- photo

async function handlePhoto(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (request.method !== 'GET') return fail('Use GET.', 405, request);
  if (!env.GOOGLE_PLACES_KEY) return fail('This server has no Google Places key set.', 503, request);

  const url = new URL(request.url);
  const name = url.searchParams.get('name') ?? '';
  // Google photo names look like places/<place id>/photos/<photo id>. Pinning
  // the shape stops this being a general fetch-anything-from-Google endpoint.
  if (!/^places\/[A-Za-z0-9_-]{1,128}\/photos\/[A-Za-z0-9_-]{1,512}$/.test(name)) {
    return fail('Bad photo name.', 400, request);
  }
  const max = clamp(num(url.searchParams.get('max')) ?? 900, 100, 1600);

  const cache = caches.default;
  const cacheKey = new Request(`https://photo.cache/${name}/${max}`, { method: 'GET' });
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  let res: Response;
  try {
    res = await fetch(
      `https://places.googleapis.com/v1/${name}/media` +
        `?maxHeightPx=${max}&maxWidthPx=${max}&skipHttpRedirect=true` +
        `&key=${encodeURIComponent(env.GOOGLE_PLACES_KEY)}`,
    );
  } catch {
    return fail("Can't reach Google Places right now.", 502, request);
  }

  if (!res.ok) {
    console.error(`Photo error ${res.status}:`, (await res.text().catch(() => '')).slice(0, 200));
    return fail('That photo is unavailable.', 502, request);
  }

  const data = (await res.json()) as { photoUri?: string };
  if (!data.photoUri) return fail('That photo is unavailable.', 502, request);

  // Hand the browser or the Image component straight to Google's CDN.
  const redirect = new Response(null, {
    status: 302,
    headers: {
      Location: data.photoUri,
      'Cache-Control': `public, max-age=${PHOTO_TTL_S}`,
    },
  });
  ctx.waitUntil(cache.put(cacheKey, redirect.clone()));
  return redirect;
}

// ------------------------------------------------------- universal links

/**
 * Apple's app-site-association. Makes tonight.../join/ABC123 open the app
 * directly instead of the web page, when the app is installed.
 *
 * Served as application/json with no extension and NO redirect — Apple fetches
 * this itself and is unforgiving about both.
 *
 * Needs the Team ID, which only exists once there is a paid Apple Developer
 * account. Until then this answers 503 rather than serving a file with a
 * placeholder in it: Apple caches what it fetches, and a wrong file cached is
 * worse than no file.
 */
function appleAppSiteAssociation(env: Env): Response {
  if (!env.APPLE_TEAM_ID) {
    return new Response(
      JSON.stringify({
        error: 'APPLE_TEAM_ID is not set on this Worker, so universal links are not configured yet.',
      }),
      { status: 503, headers: { 'Content-Type': 'application/json' } },
    );
  }
  const appID = `${env.APPLE_TEAM_ID}.${env.IOS_BUNDLE_ID ?? DEFAULT_IOS_BUNDLE}`;
  return new Response(
    JSON.stringify({
      applinks: {
        details: [{ appIDs: [appID], components: [{ '/': '/join/*', comment: 'Join a plan' }] }],
      },
    }),
    {
      // Apple re-fetches periodically; a day is long enough to be cheap and
      // short enough that a fix lands without waiting a week.
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400' },
    },
  );
}

/**
 * Android's equivalent. The fingerprint comes from the signing certificate, so
 * it cannot exist before the first build:
 *
 *   eas credentials   ->  Android  ->  production  ->  SHA-256 Fingerprint
 */
function assetLinks(env: Env): Response {
  if (!env.ANDROID_CERT_SHA256) {
    return new Response(
      JSON.stringify({
        error: 'ANDROID_CERT_SHA256 is not set on this Worker, so app links are not configured yet.',
      }),
      { status: 503, headers: { 'Content-Type': 'application/json' } },
    );
  }
  return new Response(
    JSON.stringify([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: env.ANDROID_PACKAGE ?? DEFAULT_ANDROID_PACKAGE,
          sha256_cert_fingerprints: [env.ANDROID_CERT_SHA256],
        },
      },
    ]),
    { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400' } },
  );
}

// ---------------------------------------------------------------- entry

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (request.method === 'OPTIONS' && pathname.startsWith('/api/')) {
      const cors = corsFor(request);
      return new Response(null, {
        status: Object.keys(cors).length ? 204 : 403,
        headers: { ...cors, 'Access-Control-Max-Age': '86400' },
      });
    }

    if (pathname === SEARCH_PATH) return handleSearch(request, env, ctx);
    if (pathname === PHOTO_PATH) return handlePhoto(request, env, ctx);
    if (pathname.startsWith('/api/')) return fail('No such endpoint.', 404, request);

    if (pathname === AASA_PATH) return appleAppSiteAssociation(env);
    if (pathname === ASSETLINKS_PATH) return assetLinks(env);
    if (pathname === PRIVACY_PATH || pathname === '/privacy/') {
      return new Response(PRIVACY_HTML, {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
      });
    }

    // run_worker_first only sends /api/* here, but if that config ever changes
    // the web build must still be served rather than 404.
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
