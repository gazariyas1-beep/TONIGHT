/**
 * Accounts.
 *
 * Signing in is optional, on purpose. The whole point of this app is that you
 * send someone a six-character code and they join — no account, no install
 * barrier. So everyone gets an anonymous Supabase user on first launch, and
 * Apple or Google is an *upgrade* on top of that, not a gate in front of it.
 *
 * Upgrading uses linkIdentity rather than a fresh sign-in, which keeps the same
 * user id. That matters: a guest's plans and votes stay theirs after they sign
 * in, instead of being orphaned under an id nobody owns any more.
 *
 * Everything here fails soft. If anonymous sign-ins are switched off in the
 * Supabase dashboard, or the network is down, the app carries on exactly as it
 * did before accounts existed.
 */
import { makeRedirectUri } from 'expo-auth-session';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import type { User } from '@supabase/supabase-js';
import { isConfigured, supabase } from './backend';

// Needed on web, where the sign-in window posts its result back. No-op on native.
WebBrowser.maybeCompleteAuthSession();

/**
 * Sign in with Apple needs a paid Apple Developer account, a Service ID and a
 * signing key before it will do anything but error. Flip this to true once
 * those exist and the Apple provider is enabled in Supabase.
 */
export const APPLE_READY = false;

export type Provider = 'google' | 'apple';

/** Which buttons to show. Apple joins the list when APPLE_READY turns on. */
export const PROVIDERS: Provider[] = APPLE_READY ? ['apple', 'google'] : ['google'];

export const PROVIDER_LABEL: Record<Provider, string> = {
  apple: 'Apple',
  google: 'Google',
};

export type Account = {
  id: string;
  email: string | null;
  name: string | null;
  /** True for an anonymous user: a real identity, just no provider attached yet. */
  isGuest: boolean;
};

/**
 * The redirect the OAuth round trip comes back through.
 *
 * In Expo Go this is an exp:// URL; in a real build it is tonightsplan://.
 * Both spellings have to be on Supabase's redirect allowlist, and a sign-in
 * that opens the browser then does nothing is nearly always this. The setup
 * check screen prints the live value so there is no guessing.
 */
export function redirectUri(): string {
  return makeRedirectUri();
}

function accountOf(user: User | null | undefined): Account | null {
  if (!user) return null;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name =
    typeof meta.full_name === 'string' ? meta.full_name :
    typeof meta.name === 'string' ? meta.name :
    null;
  return {
    id: user.id,
    email: user.email ?? null,
    name,
    isGuest: user.is_anonymous === true,
  };
}

/** Turns a Supabase auth error into something worth showing a person. */
function readable(message: string): string {
  if (/[Aa]nonymous sign-ins are disabled/.test(message)) {
    return 'Guest accounts are switched off for this project. Turn on anonymous sign-ins in Supabase: Authentication > Sign In / Providers.';
  }
  if (/[Mm]anual linking is disabled/.test(message)) {
    return 'Account linking is switched off for this project. Turn on manual linking in Supabase: Authentication > Sign In / Providers.';
  }
  if (/provider is not enabled|Unsupported provider/i.test(message)) {
    return 'That sign-in provider is not enabled in Supabase yet.';
  }
  if (/redirect|not allowed/i.test(message)) {
    return `Supabase refused the redirect. Add ${redirectUri()} to Authentication > URL Configuration > Redirect URLs.`;
  }
  if (/Failed to fetch|Network request failed/i.test(message)) {
    return "Can't reach the server. Check your connection and try again.";
  }
  return message;
}

/** The account as it stands, without creating one. */
export async function currentAccount(): Promise<Account | null> {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return accountOf(data.session?.user);
  } catch {
    return null;
  }
}

/**
 * Makes sure there is an identity to hang rows off, creating an anonymous one
 * on first launch. Returns null, rather than throwing, when accounts are not
 * available — the caller should carry on regardless.
 */
export async function ensureAccount(): Promise<Account | null> {
  if (!supabase || !isConfigured) return null;

  const existing = await currentAccount();
  if (existing) return existing;

  try {
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) {
      console.warn('Guest sign-in failed:', readable(error.message));
      return null;
    }
    return accountOf(data.user);
  } catch (e) {
    console.warn('Guest sign-in failed:', e instanceof Error ? e.message : e);
    return null;
  }
}

/** Reads the session out of the URL the browser came back with. */
async function completeFromUrl(url: string): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured.');

  const parsed = Linking.parse(url);
  const param = (k: string): string | null => {
    const v = parsed.queryParams?.[k];
    return typeof v === 'string' ? v : null;
  };

  // PKCE: the code comes back as a query parameter and is traded for a session
  // using the verifier held in storage.
  const code = param('code');
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw new Error(readable(error.message));
    return;
  }

  // Implicit flow puts the tokens in the fragment, which Linking.parse drops.
  const fragment = new URLSearchParams(url.split('#')[1] ?? '');
  const access_token = fragment.get('access_token');
  const refresh_token = fragment.get('refresh_token');
  if (access_token && refresh_token) {
    const { error } = await supabase.auth.setSession({ access_token, refresh_token });
    if (error) throw new Error(readable(error.message));
    return;
  }

  const why = param('error_description') ?? fragment.get('error_description') ?? param('error');
  throw new Error(why ? readable(why) : 'Sign-in did not complete.');
}

/**
 * Signs in with a provider, upgrading the current guest in place when there is
 * one so their history follows them over.
 *
 * Returns the account, or null if the person closed the sign-in window.
 */
export async function signInWith(provider: Provider): Promise<Account | null> {
  if (!supabase) throw new Error('Supabase is not configured. Add your keys to .env and restart.');
  if (provider === 'apple' && !APPLE_READY) {
    throw new Error('Sign in with Apple is not set up yet.');
  }

  // Make sure there is something to upgrade before deciding how to sign in.
  const before = await ensureAccount();
  const redirectTo = redirectUri();
  const options = { redirectTo, skipBrowserRedirect: true };

  const { data, error } = before?.isGuest
    ? await supabase.auth.linkIdentity({ provider, options })
    : await supabase.auth.signInWithOAuth({ provider, options });

  if (error) throw new Error(readable(error.message));
  if (!data?.url) throw new Error('Supabase did not return a sign-in link.');

  // Only returns when the browser lands back on redirectTo.
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return null; // dismissed or cancelled

  await completeFromUrl(result.url);
  return currentAccount();
}

/**
 * Signs out and hands back a fresh guest, so the app always has an identity to
 * write rows against. The old plans stay with the signed-out account.
 */
export async function signOutToGuest(): Promise<Account | null> {
  if (!supabase) return null;
  try {
    await supabase.auth.signOut();
  } catch {
    // Already gone as far as we are concerned.
  }
  return ensureAccount();
}

/** Calls back whenever the signed-in account changes. Returns an unsubscribe. */
export function onAccountChange(cb: (a: Account | null) => void): () => void {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    cb(accountOf(session?.user));
  });
  return () => data.subscription.unsubscribe();
}
