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

When the host taps Start a plan the app asks for location, then searches that far around them.
The distance control on the setup screen offers 2, 5, 10 or 25 miles, defaulting to 10.

The host's six venues are stored on the plan, so everyone joining by code votes on those. The
deck is built around wherever the host was standing, which is right for "where are we meeting"
and wrong for planning a night out across town from home.

If nothing matches, the app keeps you on the setup screen with the reason, so you can widen the
search and try again. If location is declined, the key is wrong, or there is no network, it falls
back to the sample venues and says which of those happened.

### Cost note

The field mask in `worker/index.ts` requests `priceLevel` and `rating`, which puts each call in
Google's Enterprise tier rather than the cheaper Pro tier. Both are needed: price for the budget
filter, rating for the line under each venue name. Drop them from `FIELDS` if you want the cheaper
tier and can live without budget filtering.

Answers are cached at Cloudflare's edge for 10 minutes per ~110 m square, so a group all searching
the same block costs one Google call, not one per person.

### Key safety

The Google Places key does not ship in the app. Anything named `EXPO_PUBLIC_*` is compiled into
the JS bundle, where anyone who downloads the app can read it, so the key lives as a secret on the
Worker in `worker/index.ts` instead. The app calls `/api/places` and `/api/photo` on its own
domain; the Worker adds the key and talks to Google.

To set it: Cloudflare dashboard, the `tonight` Worker, Settings, Variables and Secrets, add
`GOOGLE_PLACES_KEY` with type **Secret**. Not a build variable, which would be the same mistake in
a different place.

Two things this does *not* fix:

- The proxy has no login, so anyone who finds the URL can still spend your quota. The field mask,
  place types, result count and radius are all fixed server-side and answers are cached, which
  limits what an abuser gains, but it is not a substitute for auth. Cap the key's daily quota in
  the Google Cloud console regardless.
- Restrict the key in Google Cloud to the Places API only, so a leak from the Worker side is
  bounded too.

Verify a build never carries the key:

```
grep -r "AIza" dist/            # web
strings dist-android/_expo/static/js/android/*.hbc | grep AIza   # native
```

### How a plan flows

| Step | What happens |
| --- | --- |
| Start a plan | `create_plan` mints a unique code and adds you as host |
| Share the code | Friends tap "Join with a code" and `join_plan` adds them |
| Swipe | Each swipe upserts a row in `votes`, so changing your mind is safe |
| Wait | Realtime pushes every join and vote to all phones; a 4-second poll covers dropped events |
| Reveal | Happens when everyone is finished, or when the host taps "Reveal the pick now" |

## Accounts and sign-in

Signing in is **optional on purpose**. The app exists so you can send someone a six-character
code and have them join with no account, so a login wall would undo the point of it.

Instead every phone gets an anonymous Supabase user on first launch, and Google (later Apple) is
an upgrade on top of that. The upgrade uses `linkIdentity`, not a fresh sign-in, so the user id
stays the same and a guest's plans and votes stay theirs rather than being orphaned.

If none of the setup below is done, the app runs exactly as it did before accounts existed. Every
failure here is soft.

### What to switch on in Supabase

1. **Authentication > Sign In / Providers**: turn on **Anonymous sign-ins**, so guests get an id.
2. Same page: turn on **manual linking**, which is what lets a guest become a real account
   without losing their history.
3. Same page: enable **Google**, and paste in the client ID and secret from a Google Cloud OAuth
   client (type: Web application). Its authorised redirect URI is the one Supabase shows you on
   that screen, ending `/auth/v1/callback`.
4. **Authentication > URL Configuration > Redirect URLs**: add **both** spellings —
   `tonightsplan://*` for a real build and `exp://*` for Expo Go.

Step 4 is the one that bites. `makeRedirectUri()` returns a different URL in Expo Go than in a
built app, Supabase refuses any redirect not on that list, and the symptom is a sign-in that opens
the browser and then silently does nothing. **Check setup** in the app prints the exact value the
running build is using — read it off the screen rather than guessing.

### Sign in with Apple

Wired but switched off, because it needs a paid Apple Developer account, a Service ID and a signing
key before it will do anything but error. When those exist, enable the Apple provider in Supabase
and flip `APPLE_READY` to `true` in `src/auth.ts`; the button appears on its own.

Apple's review guidelines require offering Sign in with Apple once you offer another third-party
sign-in, so this has to be live before an App Store submission, not after.

### A note on session storage

Sessions are kept in `AsyncStorage`, not `expo-secure-store`. SecureStore rejects values over
2 KB and a Supabase session goes past that as soon as a real provider fills in the user object —
which means it works in testing with a bare account and breaks on the first real sign-in. The
trade-off is that the token is not encrypted at rest; it is short-lived and scoped by row-level
security, so that is the better side to err on. Swap in a chunking secure store if you want both.

## Sound

A tick on each swipe and a chime on the reveal, at the same moments the haptics
already fire. There is a **Sounds** switch on the home screen, on by default.

Two settings in `src/sound.ts` matter more than the sounds themselves:

- `playsInSilentMode: false` — if the phone is on silent, the app is silent. These
  are interface noises, not media, and somebody who flipped that switch in a bar
  meant it.
- `interruptionMode: 'mixWithOthers'` — never duck or pause what is already playing.
  This app gets used while someone's music is on, and interrupting a speaker to tick
  at a swipe would be unforgivable.

Both are asserted in `tests/sound.test.ts`, along with the mute actually muting.

The three files are **generated, not recorded**, so the repo carries no opaque binary
blobs and the CDN ban that blocks downloaded assets does not apply. To change one,
edit the numbers and re-run:

```
python3 tools/make_sounds.py
```

Each is a decaying sine — square and saw waves read as "error beep" on a phone
speaker — mixed down to 55% with a 4 ms attack and a 3 ms fade so nothing clicks.
38 KB for all three.

## First run

Three screens, once, then never again. Three is the budget: anything longer and people
swipe past it to reach the thing they downloaded, which is worse than having no intro.

Each pane is a real swipeable page rather than a fade, since the gesture is the app's
whole interaction and this is a free place to teach it. Skip is always available, the
dots carry an accessibility label, and each pane is announced to a screen reader --
a page change on its own says nothing. Paging animation is dropped when the system
asks for reduced motion.

The seen-flag is versioned (`tonights-plan/seen-intro/v1`), so rewriting the intro
later can show it again without clearing anything else. If storage is unreadable the
app reports the intro as *seen*: showing it to a returning user every launch is worse
than skipping it once for a new one. **Check setup** has "Show the intro again" for
testing it without reinstalling.

## Dark only

There is no light mode, on purpose. `userInterfaceStyle` is pinned to `dark` in
`app.json` so the OS does not apply light chrome around a dark app.

The reasoning: the ember palette is built on a mid-dark ground with raised surfaces
and a coral gradient. A light variant is not a toggle, it is a second palette to
design, contrast-check and maintain forever — and this is an app people open at
night. If you want one later, start from `tests/contrast.test.ts`: it will tell you
immediately which pairs fail.

## Colour contrast

`npm test` checks every text-on-background pair against WCAG AA.

Two things came out of the first run worth recording:

- A third grey (`#70757F`) failed AA against both the ground and the panels — 3.68
  and 3.32 — and it was used for the Skip link, an interactive control. Lightening
  it far enough to pass landed within 0.014 luminance of `muted`: the same colour
  with extra steps. It was deleted and its uses moved to `muted`.
- The primary button label is near-white on coral at **3.57:1**. That clears AA for
  *large* text, which at 17pt bold it legitimately is — but only while it stays
  large. The test reads the real `btnText` style out of `ui.tsx` and fails if the
  size or weight ever drops below the large-text threshold, because at that point
  the colour stops being compliant.

Large-text *layout* — Dynamic Type at its biggest settings — still needs a real
device. The maths can be checked here; whether a heading wraps into three lines
cannot.

## Universal links

`tonightsplan://join/ABC123` works today. The https version, so a link opens the app
instead of the website when it is installed, needs two files that the Worker serves:

| Path | Needs | Where it comes from |
| --- | --- | --- |
| `/.well-known/apple-app-site-association` | `APPLE_TEAM_ID` | Apple Developer account |
| `/.well-known/assetlinks.json` | `ANDROID_CERT_SHA256` | `eas credentials` after the first Android build |

Set those as Worker variables. Until then both return **503 with a readable reason**
rather than a file with a placeholder in it — Apple caches what it fetches, and a
wrong file cached is worse than no file at all.

`app.json` already carries the matching `associatedDomains` and the Android
`intentFilters` with `autoVerify`.

One trap: `/.well-known/*` is not under `/api/*`, so it needed adding to
`run_worker_first` in `wrangler.jsonc`. Without that the SPA fallback answers those
paths with `index.html`, Apple and Google see HTML where JSON should be, and links
go on quietly opening the website with no error anywhere.

## Booking

The winner gets a **Book a table** button for food venues, opening the place on
Google Maps where a bookable restaurant shows its own Reserve button.

Deliberately not an OpenTable or Resy deep link: those only work for venues on that
one network, and a dead link on the winner is worse than an extra tap. Google
already knows which booking partner a place uses, if any.

## Push notifications

Built: asking permission, getting the device token, storing it against the account
(schema steps 16-18, with policies that let nobody read anyone else's token).
Permission is asked on the waiting screen — the one moment it is obviously worth it.
Asking on first launch, before anyone knows what the app does, is how you get denied
forever.

**Not built: actually sending anything.** That needs two more pieces:

1. An EAS project id, so Expo's push service can route to this app. Until `eas init`
   runs, the app reports "needs a real build rather than Expo Go" and stops there.
2. Something that fires on a database change. A Supabase webhook on `votes` and
   `plans` calling an edge function that reads `push_tokens` and posts to
   `https://exp.host/--/api/v2/push/send` is the shortest path.

None of it is testable from Expo Go, which is why it stops here rather than being
half-wired and untested.

## Crash reporting

Sentry, off unless `EXPO_PUBLIC_SENTRY_DSN` is set. With no DSN it never starts and
the app behaves as if it were not installed. The DSN only permits writing events, so
unlike the Places key it is safe in the bundle.

`sendDefaultPii` is off and `beforeSend` drops `user.username`, which is the name
someone typed to join a night and is not needed to debug a crash.

**It costs 1.95 MB.** The Android bundle goes from 3.65 MB to 5.60 MB, and Metro
cannot tree-shake it, so that cost is paid whether or not a DSN is set. If you would
rather not carry it until launch:

```
npm uninstall @sentry/react-native
```

then delete `src/crash.ts` and its two lines in `App.tsx`.

## Tests

```
npm test
```

Runs the pure logic in `tests/`. The modules import React Native, which node
cannot load, so `tests/run.mjs` bundles each file with the native edges stubbed and
runs the result. Only logic that is genuinely pure belongs here — anything needing a
real device or database is not testable this way and should not pretend to be.

Covered today, 47 assertions: the past-nights grouping and its date wording — ties,
all-no nights, unvoted nights, and rows leaking between plans; the first-run flag;
the sound preference, including that muting silences every cue and that the audio
mode respects silent mode; and every colour pair in the theme against WCAG AA. Each
suite also checks what happens when storage is broken, since that is the path nobody
exercises by hand.

The database policies are checked separately, against a real Postgres — see
"Locking down the database".

## Your nights

The home screen lists the last five plans you were in, with the winner and how many
people were in. Tapping one carries its vibe and budget to the setup screen.

It does not reuse the old venue list. You are probably somewhere else, places close,
and a three-week-old deck is worse than a fresh search. Same settings, new venues.

The winner is worked out on read rather than stored on the plan. Votes can change
until everyone finishes, and a stored winner would be a second copy of the truth
that quietly goes stale. Row-level security already limits `plans` to plans you were
in, so this does not filter by user — it asks for your plans and lets the database
decide which those are, instead of writing the same rule down twice.

## Locking down the database

`schema.sql` ships three wide-open policies so the app works before there is a login.
`supabase/policies.sql` replaces them with policies scoped to plan membership. Run it the same
way: one numbered block at a time.

**Check setup** tells you which set you are on — look for the "Row-level security" line.

### What the scoped policies allow

| | host | someone in the plan | anyone else |
| --- | --- | --- | --- |
| Read the plan | yes | yes | **no** |
| See who joined | yes | yes | **no** |
| See the votes | yes | yes | **no** |
| Join using the code | — | — | yes, that is the point |
| Vote | own seat only | own seat only | **no** |
| Reveal the pick | yes | **no** | **no** |
| Delete anything | **no** | **no** | **no** |

### Why there are helper functions

The obvious policy on `participants` — rows whose `plan_id` is one of mine, looked up from
`participants` — queries the table the policy is guarding, so Postgres recurses until it errors.
The five `security definer` helpers run as the owner and skip the policy, which breaks the loop.
Each answers one yes/no question about the caller and pins `search_path`, so it cannot be tricked
into resolving a table name somewhere else.

### The one deliberate hole

`plan_id_for_code()` turns a six-character code into a plan id for anybody who asks. That is the
app's premise: knowing the code is what earns you a way in. It does mean codes can be guessed at.
There are about 1.07 billion of them, so guessing is impractical, but nothing rate-limits it. If
that matters later, move the join behind the Worker and throttle it there.

### Two things that follow from this

`joinPlan` in `src/backend.ts` can no longer read the `plans` table to resolve a code, so it calls
the function instead, and falls back to a direct read when the function is absent. That keeps the
app working whether or not `policies.sql` has been applied — the two can be deployed in either
order without a broken window in between.

An anonymous user's Postgres role is `authenticated`, the same as a signed-in user's, so a policy
written `to authenticated` still admits every guest. The policies here scope on `auth.uid()` and
plan membership rather than on the role, so that distinction does not bite — but check the
`is_anonymous` claim if you add policies that need it.

### Still to do before launch

Anonymous users are real rows in `auth.users`, they count toward your monthly active users, and
nothing deletes them on its own. Plan a cleanup job for stale ones. The `on delete set null` on
each `user_id` means that cleanup will not take the plans with it.

### Testing the policies yourself

The policies were checked against a real Postgres with three users — a host, someone in the plan,
and a stranger — asserting that the stranger can read nothing, that votes cannot be cast through
another person's seat, that only the host can reveal, and that nothing can be deleted. If you
change a policy, re-run something equivalent. A policy that applies without error is not the same
as a policy that keeps anyone out, and the difference does not show up in the app.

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

## The look

Ember: soft dark surfaces lifted off a mid-dark ground (`#1A1C22`), with one coral
gradient (`#FF7A5C` to `#EE3F3A`) carrying every emphasis — the primary button, the
yes control, progress, the winner.

The ground is deliberately not black. These surfaces read as raised because a shadow
falls behind them, and on true black there is nothing for that shadow to fall against.

React Native draws one shadow per view and Android only offers `elevation`, so true
two-sided neumorphism is not available. `raised()` in `src/ui.tsx` approximates it
with a dark drop shadow plus a faint light rim; `sunk` does the pressed-in look for
chips with a dark top border and a light bottom one. Every colour is in `C` at the
top of that file — change them there and the whole app follows.

## Invites

The host gets a **Send invite link** button that opens the system share sheet. The link
goes straight into the plan, so nobody reads a code out loud. The 6-character code is
still there as a fallback for anyone who'd rather type it.

`app.json` sets the scheme to `tonightsplan`, so a real build receives
`tonightsplan://join/ABC123`. In Expo Go the link is the `exp://` development URL
instead, which still works between two devices on the same project — worth knowing
when the link looks odd during testing.

`codeFromLink` matches against the raw URL rather than a parsed one. A custom scheme
puts `join` in the hostname on some platforms and in the path on others, and dev links
add a `/--/` prefix; matching the text is the one shape that holds everywhere.

The winner also has **Directions**, which opens the venue in maps — pinned by Google
place id when the venue came from Places, by name search when it's a sample — and
**Share**, which sends the result out to a group chat.

## Gestures

The swipe deck runs on Reanimated and Gesture Handler, which means the drag, the
rotation, the stamps and the card underneath are all computed on the UI thread. They
keep 60fps even while JavaScript is busy saving a vote to Supabase.

Two things are load-bearing:

- `babel.config.js` must keep `react-native-worklets/plugin`. Without it the worklets
  silently fall back to the JS thread and the swipe gets choppy under load — it still
  works, so it is easy to miss.
- `App.tsx` must not remount the deck between cards. It passes `idx` as a prop rather
  than a `key`; remounting restarts the gesture handler mid-flick.

## Accessibility

The swipe deck works without swiping. Each card is one element a screen reader reads in full —
name, description, price, distance and how far through the deck you are — and the ✓, ✕ and undo
buttons name the venue they act on. Card changes are announced, since the card remounts and focus
would otherwise be lost. Decorative parts (the IN / PASS stamps, the progress dots) are hidden from
screen readers, and the winner's confetti is skipped when the system's reduce-motion setting is on.

## Layout

| Path | What it holds |
| --- | --- |
| `App.tsx` | Screens and flow: home, setup, join, lobby, swipe, wait, results |
| `src/backend.ts` | Supabase client, plan calls, live subscription, error messages |
| `src/places.ts` | Google Places search, result mapping, photo URLs |
| `src/selftest.ts` | The setup check behind the home screen's "Check setup" link |
| `src/session.ts` | Remembers your name and your seat in a plan between launches |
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
- Bundle ID is still the placeholder `com.example.tonightsplan`.
- No login yet, so a plan is only as private as its code.
