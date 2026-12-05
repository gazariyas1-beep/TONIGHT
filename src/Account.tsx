/**
 * The account row on the home screen.
 *
 * Deliberately low-key. Signing in is optional — the app works fully as a
 * guest — so this reads as an offer ("keep your nights") rather than a wall.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import {
  Account,
  PROVIDERS,
  PROVIDER_LABEL,
  Provider,
  ensureAccount,
  onAccountChange,
  signInWith,
  signOutToGuest,
} from './auth';
import { isConfigured } from './backend';
import { Button, C, raised } from './ui';

export function AccountPanel({ onAccount }: { onAccount?: (a: Account | null) => void }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback(
    (a: Account | null) => {
      setAccount(a);
      onAccount?.(a);
    },
    [onAccount],
  );

  useEffect(() => {
    let alive = true;
    ensureAccount().then((a) => {
      if (alive) apply(a);
    });
    const stop = onAccountChange((a) => {
      if (alive) apply(a);
    });
    return () => {
      alive = false;
      stop();
    };
  }, [apply]);

  const run = async (work: () => Promise<Account | null>) => {
    setBusy(true);
    setError(null);
    try {
      const a = await work();
      // A cancelled sign-in returns null and is not worth an error message.
      if (a) apply(a);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work.');
    } finally {
      setBusy(false);
    }
  };

  // No server keys means no accounts to have. Say nothing rather than tease.
  if (!isConfigured) return null;

  // Accounts are switched off for this project, or unreachable. The app still
  // works, so this stays quiet rather than nagging.
  if (!account) return null;

  const who = account.name ?? account.email;

  return (
    <View style={st.panel}>
      {account.isGuest ? (
        <>
          <Text style={st.title}>Keep your nights</Text>
          <Text style={st.body}>
            You're in as a guest, which is enough to plan and vote. Sign in and this phone's plans stay
            yours — on a new phone too.
          </Text>
          {PROVIDERS.map((p: Provider) => (
            <Button
              key={p}
              ghost
              label={busy ? 'Opening…' : `Continue with ${PROVIDER_LABEL[p]}`}
              onPress={() => run(() => signInWith(p))}
              disabled={busy}
            />
          ))}
        </>
      ) : (
        <>
          <Text style={st.title}>{who ? `Signed in as ${who}` : 'Signed in'}</Text>
          <Text style={st.body}>Your plans follow this account.</Text>
          <Button ghost label="Sign out" onPress={() => run(signOutToGuest)} disabled={busy} />
        </>
      )}
      {busy ? <ActivityIndicator color={C.accent} /> : null}
      {error ? <Text style={st.error}>{error}</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  // Matches the other home-screen panels in App.tsx.
  panel: { ...raised(8), borderRadius: 24, padding: 20, gap: 14 },
  title: { color: C.ink, fontSize: 15, fontWeight: '700' },
  body: { color: C.muted, fontSize: 13, lineHeight: 19 },
  error: { color: C.alert, fontSize: 13, lineHeight: 19 },
});
