# Tonight's Plan

A group night-out app. One person starts a plan and shares a 6-character code. Everyone
swipes the same venues on their own phone, and the group's pick comes out with a live tally.

Expo SDK 58 / React Native 0.88, TypeScript, Supabase for the backend, Google Places for venues.

## Run it

```bash
npm install
npx expo start
```

Scan the QR code with Expo Go. Without a backend it runs in **solo mode**: you swipe, and
four simulated friends vote. That is enough to see the whole flow.

## Check your setup

The home screen has a **Check setup** link. It tests the keys, the database tables, the schema
version, the plan functions, live updates and the venue search, and says what to fix for anything
that fails. It creates no plan and casts no vote. Run it first whenever something is not working.

## Turn on real multiplayer

1. Make a free project at [supabase.com](https://supabase.com).
2. Open the SQL editor, paste in all of `supabase/schema.sql`, and run it. That creates the
   tables, the `create_plan` and `join_plan` functions, and turns on realtime.
3. Copy `.env.example` to `.env` and fill in two values from your project:
   - `EXPO_PUBLIC_SUPABASE_URL` — Project Settings > Data API
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY` — Project Settings > API Keys (the anon / publishable key)
4. Restart with `npx expo start -c`. The `-c` clears the cache so the new env values are picked up.

The home screen now offers "Join with a code". To test it, run the app on two phones, or on a
phone and in a browser with `npx expo start --web`.

If you already ran an earlier copy of `schema.sql`, also run `supabase/migration-002-venues.sql`.
It renames one column so that plans carry the whole venue list, which people joining by code need.

## Turn on real venues

Without a key the deck is 10 sample spots, the same everywhere in the world.

1. In [Google Cloud](https://console.cloud.google.com/), create a project and enable **Places API (New)**.
   Billing has to be on, though the monthly free credit covers development easily.
2. Create an API key under Credentials.
3. Add it to `.env` as `EXPO_PUBLIC_GOOGLE_PLACES_KEY`, then restart with `npx expo start -c`.
4. **Set a quota cap** in Google Cloud under APIs & Services > Places API > Quotas before you share
   the app. Without one, a bug or a leaked key can run up a real bill.

The app then asks for location when you start a plan, and pulls venues within about 2.5 miles. If
you decline location, or the key is wrong, or nothing matches, it falls back to the sample spots
and says why on screen.

### Cost note

The field mask in `src/places.ts` requests `priceLevel` and `rating`, which puts each call in
Google's Enterprise tier rather than the cheaper Pro tier. Both are needed: price for the budget
filter, rating for the line under each venue name. Drop them from `FIELDS` if you want the cheaper
tier and can live without budget filtering.

### Key safety

`EXPO_PUBLIC_` values are compiled into the app bundle, so anyone with the app can extract the
Google key. For a prototype shared with friends that is acceptable alongside a quota cap. Before a
public release, move the Places call behind a server you control (a Supabase Edge Function works)
so the key never ships to a phone.

### How a plan flows

| Step | What happens |
| --- | --- |
| Start a plan | `create_plan` mints a unique code and adds you as host |
| Share the code | Friends tap "Join with a code" and `join_plan` adds them |
| Swipe | Each swipe upserts a row in `votes`, so changing your mind is safe |
| Wait | Realtime pushes every join and vote to all phones; a 4-second poll covers dropped events |
| Reveal | Happens when everyone is finished, or when the host taps "Reveal the pick now" |

## Security, before you launch

The app has no login, so the row-level policies in `schema.sql` are deliberately open: anyone
holding the anon key could read other people's plans. That is fine for friends testing, and
not fine for a public release. Add Supabase Auth and scope the policies to the signed-in user
before you ship. The note is repeated at the top of the schema file.

## Put the web version online

`npm run build` writes a static site to `dist/`. The repo ships a `wrangler.jsonc` for Cloudflare
Workers, so a connected Git repo needs these settings:

| Cloudflare setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Build output / assets | `dist` (already set in `wrangler.jsonc`) |

Add these build environment variables in Cloudflare, since `.env` is not committed:
`NODE_VERSION` = `22`, plus `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` and
`EXPO_PUBLIC_GOOGLE_PLACES_KEY`. Without them the deployed site runs in solo mode with sample venues.

A public web build puts those keys in a file anyone can read with view-source. Set a Google Cloud
quota cap before you deploy, and restrict the key to your site's domain under
Credentials > Application restrictions > Websites.

To deploy by hand instead: `npm run deploy`.

## Layout

| Path | What it holds |
| --- | --- |
| `App.tsx` | Screens and flow: home, setup, join, lobby, swipe, wait, results |
| `src/backend.ts` | Supabase client, plan calls, live subscription, error messages |
| `src/places.ts` | Google Places search, result mapping, photo URLs |
| `src/selftest.ts` | The setup check behind the home screen's "Check setup" link |
| `src/tally.ts` | Vote counting and ranking, shared by solo and live mode |
| `src/Swipe.tsx` | Swipe deck: drag gestures, stamps, haptics |
| `src/Results.tsx` | Winner reveal, confetti, invite message, bill splitter, vote breakdown |
| `src/data.ts` | Sample venues, photo URLs, simulated friend voting |
| `src/ui.tsx` | Theme and shared components |
| `supabase/schema.sql` | Tables, policies, functions, realtime |
| `supabase/migration-002-venues.sql` | Only for databases created before venues were stored in full |
| `wrangler.jsonc` | Cloudflare Workers config for the web build |

## Known gaps

- Sample venue photos load from generated image URLs that may expire. Save them into `assets/`.
- Google photo names can expire too, so a plan left open for days may lose its images.
- Your seat in a plan lives in memory, so reloading the app rejoins you as a new participant.
- Bundle ID is still the placeholder `com.example.tonightsplan`.
