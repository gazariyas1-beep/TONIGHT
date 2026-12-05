/**
 * The privacy policy, served at /privacy.
 *
 * Written from what the code actually does, not from a template. If you change
 * what the app collects, change this in the same commit.
 *
 * NOT LEGAL ADVICE. Have someone qualified read it before you submit to an app
 * store, and fill in the contact address below — a policy with no way to reach
 * you is rejected by both stores.
 */
export const PRIVACY_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Privacy — Tonight's Plan</title>
<style>
  :root { color-scheme: dark; }
  body {
    margin: 0 auto; padding: 48px 24px 96px; max-width: 46rem;
    background: #1A1C22; color: #EDEFF4;
    font: 16px/1.65 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  h1 { font-size: 2rem; letter-spacing: -0.02em; margin: 0 0 .25rem; }
  h2 { font-size: 1.1rem; margin: 2.5rem 0 .6rem; color: #FF7A5C; }
  p, li { color: #C7CBD6; }
  li { margin: .35rem 0; }
  .date { color: #8A8F9E; font-size: .9rem; margin: 0 0 2rem; }
  .box { background: #22252C; border: 1px solid rgba(255,255,255,.055); border-radius: 14px; padding: 16px 20px; margin: 1.5rem 0; }
  a { color: #FF7A5C; }
  code { background: #1C1F25; padding: .1rem .35rem; border-radius: 5px; font-size: .9em; }
</style>
</head>
<body>
<h1>Privacy</h1>
<p class="date">Tonight's Plan · last updated 5 December 2026</p>

<p>Short version: the app stores the name you type, the venues your group swipes on,
and your votes. It asks for your location to find places nearby and does not keep it.
There are no ads, no trackers, and nothing is sold to anyone.</p>

<h2>What is collected</h2>
<ul>
  <li><strong>The name you type.</strong> Whatever you enter as your name, so other people
      in your plan can see who voted. Use any name you like; it is never verified.</li>
  <li><strong>Your votes and the plan itself.</strong> Which venues were offered, who joined,
      and which way each person swiped.</li>
  <li><strong>An account identifier.</strong> On first launch the app creates an anonymous
      account so your plans stay yours. It contains no personal information.</li>
  <li><strong>Your email address, only if you sign in.</strong> Signing in with Google is
      optional. If you do, the address on that account is stored so your plans follow you to
      another phone. If you never sign in, no email is ever collected.</li>
</ul>

<h2>Location</h2>
<p>If you allow it, the app reads your location once per plan and sends it to our server,
which asks Google for venues nearby. We do not write your location to our database and we do
not keep a history of where you have been.</p>
<p>Our server keeps the <em>answer</em> from Google for ten minutes, filed against a rounded
version of the coordinates — roughly a 110-metre square — so that several people searching
the same block do not each trigger a separate lookup. That cache holds a list of venues, not
a record of who asked.</p>
<p>Declining location is fine. The app falls back to a built-in list of sample venues and
tells you that is what it is doing.</p>

<h2>Who else sees it</h2>
<ul>
  <li><strong>Google Places</strong> receives the coordinates for a venue search. It does not
      receive your name, your votes, or your account.</li>
  <li><strong>Supabase</strong> hosts the database and sign-in.</li>
  <li><strong>Cloudflare</strong> hosts the website and the server that talks to Google.</li>
</ul>
<p>That is the entire list. No advertising networks, no analytics brokers, no data sales.</p>

<h2>How long it is kept</h2>
<p>Plans and votes stay until deleted. Anonymous accounts that have not been used in a long
time are cleaned out periodically. Write to us and we will delete your account and everything
attached to it.</p>

<h2>Children</h2>
<p>The app is not intended for children under 13 and we do not knowingly collect their
information. Some venues it suggests serve alcohol.</p>

<h2>Your choices</h2>
<ul>
  <li>Refuse or revoke location at any time in your phone's settings; the app keeps working.</li>
  <li>Use it without ever signing in.</li>
  <li>Ask us to delete your data, using the address below.</li>
</ul>

<h2>Changes</h2>
<p>If this policy changes in a way that matters, the date at the top changes and the new
version appears here before it takes effect.</p>

<h2>Contact</h2>
<div class="box">
  <p style="margin:0"><strong>Fill this in before submitting to an app store.</strong>
  Both Apple and Google reject a privacy policy with no way to contact the developer.
  Replace this box with a real address, for example <code>privacy@yourdomain.com</code>.</p>
</div>

</body>
</html>`;
