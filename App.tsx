import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StatusBar as RNStatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as ExpoLinking from 'expo-linking';
import * as Location from 'expo-location';
import { FRIENDS, HERO, Kind, PRICE, VENUES, Venue, friendLikes } from './src/data';
import { Avatar, Button, C, Chip, Media, raised, sunk } from './src/ui';
import { SwipeDeck, describeCard } from './src/Swipe';
import { Results } from './src/Results';
import { AccountPanel } from './src/Account';
import { HistoryPanel } from './src/HistoryPanel';
import { Intro } from './src/Intro';
import { forgetIntro, hasSeenIntro, markIntroSeen } from './src/firstRun';
import { loadSoundPreference, setSoundEnabled } from './src/sound';
import { startCrashReporting } from './src/crash';
import { enablePush, pushSupported } from './src/push';

// Before anything else, so an error during startup is still caught.
startCrashReporting();
import type { Account } from './src/auth';
import { Row, rank, rankFromPlan, uniqueNames } from './src/tally';
import { PlanState, castVote, createPlan, isConfigured, joinPlan, markFinished, removeVote, revealPlan, watchPlan } from './src/backend';
import { DEFAULT_DISTANCE, DISTANCES, Distance, fetchNearbyVenues, hasLiveVenues } from './src/places';
import { Check, runSetupCheck } from './src/selftest';
import { clearPlan, loadSession, saveSession } from './src/session';
import { codeFromLink, shareInvite } from './src/share';

type Screen = 'home' | 'setup' | 'join' | 'lobby' | 'swipe' | 'wait' | 'results' | 'check';
type Mood = 'any' | Kind;

const MOODS: [Mood, string][] = [
  ['any', 'Anything'],
  ['eat', 'Eat'],
  ['drink', 'Drinks'],
  ['do', 'Do something'],
];

function pickDeck(mood: Mood, budget: number): Venue[] {
  let pool = VENUES.filter((v) => v.price <= budget && (mood === 'any' || v.kind === mood));
  if (pool.length < 4) pool = pool.concat(VENUES.filter((v) => v.price <= budget && !pool.includes(v)));
  return pool.slice(0, 6);
}

/**
 * Builds the night's deck. Uses real places near you when a venue API is
 * configured, and falls back to the sample list with a reason whenever that
 * can't happen.
 */
type DeckResult = { deck: Venue[]; note: string | null; widen?: boolean };

async function resolveDeck(mood: Mood, budget: number, miles: Distance): Promise<DeckResult> {
  if (!hasLiveVenues) return { deck: pickDeck(mood, budget), note: null };
  try {
    const { status, canAskAgain } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      const how = canAskAgain
        ? 'Tap Start a plan again to allow it.'
        : 'Turn it on for this app in your phone settings, then try again.';
      return { deck: pickDeck(mood, budget), note: `Without your location these are sample spots, the same everywhere. ${how}` };
    }
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const deck = await fetchNearbyVenues(mood, budget, { lat: pos.coords.latitude, lng: pos.coords.longitude }, miles);
    return { deck, note: null };
  } catch (e) {
    const why = e instanceof Error ? e.message : 'Could not load nearby places.';
    // Nothing nearby is worth another go at a wider radius, so stay on setup
    // rather than dropping the user into sample venues.
    if (/Nothing matched within/.test(why)) return { deck: [], note: why, widen: true };
    return { deck: pickDeck(mood, budget), note: `${why} Showing sample spots instead.` };
  }
}

function SoloWaitRow({ name, delay }: { name: string; delay: number }) {
  const p = useRef(new Animated.Value(0)).current;
  const [done, setDone] = useState(false);
  useEffect(() => {
    Animated.timing(p, { toValue: 1, duration: delay, easing: Easing.out(Easing.quad), useNativeDriver: false }).start(() => setDone(true));
  }, [p, delay]);
  return (
    <View style={st.wrow}>
      <Avatar name={name} />
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={st.rowName}>{name}</Text>
        <View style={st.track}>
          <Animated.View style={[st.fill, { width: p.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
        </View>
      </View>
      <Text style={[st.status, done && { color: C.accent, fontWeight: '800' }]}>{done ? 'Done' : 'Swiping'}</Text>
    </View>
  );
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('home');
  /**
   * Borrow the first name from a signed-in account as a starting point. Never
   * overwrite something already typed — people shorten their own names.
   */
  const rerun = useCallback((oldMood: string, oldBudget: number) => {
    const moods: Mood[] = ['any', 'eat', 'drink', 'do'];
    if ((moods as string[]).includes(oldMood)) setMood(oldMood as Mood);
    if (oldBudget === 1 || oldBudget === 2 || oldBudget === 3) setBudget(oldBudget);
    setScreen('setup');
  }, []);

  const onAccount = useCallback((a: Account | null) => {
    const first = a?.name?.trim().split(/\s+/)[0];
    if (first) setName((current) => (current.trim() ? current : first));
  }, []);
  const [name, setName] = useState('');
  const [mood, setMood] = useState<Mood>('any');
  /** Bumped when a night ends, so the history panel re-reads itself. */
  const [historyKey, setHistoryKey] = useState(0);
  /** null while we are still asking storage whether the intro has been seen. */
  const [introSeen, setIntroSeen] = useState<boolean | null>(null);
  const [sounds, setSounds] = useState(true);
  /** null = not asked yet. Set to a sentence once we know how it went. */
  const [pushNote, setPushNote] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadSoundPreference().then((on) => {
      if (alive) setSounds(on);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    hasSeenIntro().then((seen) => {
      if (alive) setIntroSeen(seen);
    });
    return () => {
      alive = false;
    };
  }, []);

  const finishIntro = useCallback(() => {
    setIntroSeen(true);
    // Don't block the UI on the write; worst case the intro shows once more.
    markIntroSeen();
  }, []);
  const [budget, setBudget] = useState<1 | 2 | 3>(2);
  const [miles, setMiles] = useState<Distance>(DEFAULT_DISTANCE);
  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [saved, setSaved] = useState<{ planId: string; participantId: string; code: string } | null>(null);

  // Live plan
  const [planId, setPlanId] = useState<string | null>(null);
  const [meId, setMeId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [state, setState] = useState<PlanState | null>(null);

  // Deck and my own votes
  const [deck, setDeck] = useState<Venue[]>([]);
  const [idx, setIdx] = useState(0);
  const [mine, setMine] = useState<Record<string, boolean>>({});

  // Solo mode
  const [friends, setFriends] = useState<string[]>(['Maya', 'Jordan', 'Sam', 'Priya']);
  const [soloRows, setSoloRows] = useState<Row[]>([]);

  const live = isConfigured && !!planId;
  const iAmHost = !!state?.participants.find((p) => p.id === meId)?.is_host;

  // Pick up the name and any plan left open last time.
  useEffect(() => {
    loadSession().then((s) => {
      if (!s) return;
      if (s.name) setName(s.name);
      if (s.planId && s.participantId && s.code) setSaved({ planId: s.planId, participantId: s.participantId, code: s.code });
    });
  }, []);

  // An invite link joins the plan without anyone reading a code out loud.
  useEffect(() => {
    const open = (url: string | null) => {
      if (!url) return;
      const code = codeFromLink(url);
      if (!code || !isConfigured) return;
      setCodeInput(code);
      setScreen('join');
    };
    ExpoLinking.getInitialURL().then(open).catch(() => {});
    const sub = ExpoLinking.addEventListener('url', (e) => open(e.url));
    return () => sub.remove();
  }, []);

  // Keep the plan in sync while one is open.
  useEffect(() => {
    if (!planId) return;
    return watchPlan(planId, setState, setError);
  }, [planId]);

  // Move everyone to the result once all have finished, or the host reveals it.
  useEffect(() => {
    if (screen !== 'wait' || !state) return;
    const everyoneDone = state.participants.length > 0 && state.participants.every((p) => p.finished);
    if (everyoneDone || state.plan.revealed) setScreen('results');
  }, [state, screen]);

  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const startPlan = () =>
    run(async () => {
      const { deck: chosen, note, widen } = await resolveDeck(mood, budget, miles);
      setStatusNote(note);
      if (widen) return;
      if (!isConfigured) {
        setDeck(chosen);
        setIdx(0);
        setMine({});
        setScreen('swipe');
        return;
      }
      const who = name.trim() || 'Host';
      const made = await createPlan(who, mood, budget, chosen);
      setPlanId(made.planId);
      setCode(made.code);
      setMeId(made.participantId);
      setSaved(null);
      saveSession({ name: who, planId: made.planId, participantId: made.participantId, code: made.code });
      setScreen('lobby');
    });

  const join = () =>
    run(async () => {
      const who = name.trim() || 'Guest';
      const joined = await joinPlan(codeInput, who);
      const theCode = codeInput.trim().toUpperCase();
      setPlanId(joined.planId);
      setMeId(joined.participantId);
      setCode(theCode);
      setSaved(null);
      saveSession({ name: who, planId: joined.planId, participantId: joined.participantId, code: theCode });
      setScreen('lobby');
    });

  const beginSwiping = () => {
    const fromPlan = state?.plan.venues ?? [];
    setDeck(fromPlan.length ? fromPlan : pickDeck(mood, budget));
    setIdx(0);
    setMine({});
    setScreen('swipe');
  };

  const decide = (yes: boolean) => {
    const venue = deck[idx];
    const updated = { ...mine, [venue.id]: yes };
    setMine(updated);

    if (live && planId && meId) {
      castVote(planId, meId, venue.id, yes).catch((e) => setError(e instanceof Error ? e.message : 'Vote not saved.'));
    }

    if (idx + 1 < deck.length) {
      setIdx(idx + 1);
      return;
    }

    if (live && meId) {
      markFinished(meId).catch((e) => setError(e instanceof Error ? e.message : 'Could not mark you finished.'));
      setScreen('wait');
      return;
    }

    const people = ['You', ...friends];
    setSoloRows(rank(deck, people.length, (i, venueId) => {
      const v = deck.find((d) => d.id === venueId)!;
      return i === 0 ? !!updated[venueId] : friendLikes(people[i], v, budget);
    }));
    setScreen('wait');
  };

  const undo = () => {
    if (idx === 0) return;
    const previous = deck[idx - 1];
    const without = { ...mine };
    delete without[previous.id];
    setMine(without);
    setIdx(idx - 1);
    if (live && meId) {
      removeVote(meId, previous.id).catch((e) => setError(e instanceof Error ? e.message : 'Could not undo that vote.'));
    }
    AccessibilityInfo.announceForAccessibility(`Undid ${previous.name}.`);
  };

  const soloWaits = friends.map((f, i) => 1100 + i * 450 + (f.charCodeAt(0) % 30) * 20);
  useEffect(() => {
    if (screen !== 'wait' || live) return;
    const t = setTimeout(() => setScreen('results'), Math.max(...soloWaits, 1200) + 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, live]);

  const rejoin = () => {
    if (!saved) return;
    setPlanId(saved.planId);
    setMeId(saved.participantId);
    setCode(saved.code);
    setSaved(null);
    setScreen('lobby');
  };

  const forgetSaved = () => {
    setSaved(null);
    clearPlan(name.trim());
  };

  const checkSetup = () => {
    setScreen('check');
    setChecks(null);
    runSetupCheck().then(setChecks).catch((e) => setChecks([{ name: 'Setup check', state: 'fail', detail: e instanceof Error ? e.message : 'Check failed.' }]));
  };

  // Screen readers lose focus when the card remounts, so say what is on top now.
  useEffect(() => {
    if (screen !== 'swipe') return;
    const v = deck[idx];
    if (v) AccessibilityInfo.announceForAccessibility(describeCard(v, idx, deck.length));
  }, [screen, idx, deck]);

  const reset = () => {
    clearPlan(name.trim());
    setSaved(null);
    setPlanId(null);
    setMeId(null);
    setState(null);
    setCode('');
    setCodeInput('');
    setDeck([]);
    setIdx(0);
    setMine({});
    setError(null);
    setStatusNote(null);
    // The night just ended, so the history panel is now one entry out of date.
    setHistoryKey((k) => k + 1);
    setScreen('home');
  };

  const liveResult = live && state ? rankFromPlan(state) : null;
  const results = liveResult
    ? { rows: liveResult.rows, people: uniqueNames(liveResult.people) }
    : { rows: soloRows, people: ['You', ...friends] };

  const header = () => {
    if (screen === 'swipe') return <Pressable onPress={reset} accessibilityRole="button" style={st.topPill}><Text style={st.topPillText}>Start over</Text></Pressable>;
    if (live && code) return <View style={st.topPill}><Text style={st.topPillText}>{code}</Text></View>;
    if (screen === 'results') return <View style={st.topPill}><Text style={st.topPillText}>{`${results.people.length} people`}</Text></View>;
    return <View style={st.topPill}><Text style={st.topPillText}>{`${new Date().toLocaleDateString('en-US', { weekday: 'long' })} night`}</Text></View>;
  };

  // Hold the frame until storage answers, rather than flashing the intro at
  // someone who has already seen it.
  if (introSeen === null) {
    return (
      <GestureHandlerRootView style={st.root}>
        <StatusBar style="light" />
      </GestureHandlerRootView>
    );
  }

  if (!introSeen) {
    return (
      <GestureHandlerRootView style={st.root}>
        <StatusBar style="light" />
        <Intro onDone={finishIntro} />
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={st.root}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={st.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={st.top}>
          <Text style={st.brand}>
            {"Tonight's "}
            <Text style={{ color: C.muted }}>Plan</Text>
          </Text>
          {header()}
        </View>

        {error ? (
          <Pressable onPress={() => setError(null)} accessibilityRole="button" style={st.error}>
            <Text style={st.errorText}>{error}</Text>
            <Text style={st.errorHint}>Tap to dismiss</Text>
          </Pressable>
        ) : null}

        {statusNote ? (
          <Pressable onPress={() => setStatusNote(null)} accessibilityRole="button" style={st.notice}>
            <Text style={st.noticeText}>{statusNote}</Text>
          </Pressable>
        ) : null}

        {screen === 'home' ? (
          <View style={{ gap: 16 }}>
            <View style={st.hero}>
              <Media hue={HERO.hue} ini={HERO.ini} photo={HERO.photo} style={StyleSheet.absoluteFill} />
              <LinearGradient colors={['rgba(26,28,34,0)', 'rgba(26,28,34,0.94)']} locations={[0.28, 1]} style={StyleSheet.absoluteFill} />
              <Text style={st.heroTitle}>{'Tonight,\ndecided.'}</Text>
              <Text style={st.heroSub}>Everyone swipes. One pick comes out.</Text>
            </View>
            {saved ? (
              <View style={st.panel}>
                <Text style={st.h2}>{`You were in plan ${saved.code}`}</Text>
                <Text style={st.muted}>Pick up where you left off, with the same seat and the votes you already cast.</Text>
                <Button label="Rejoin" onPress={rejoin} />
                <Button ghost label="Start fresh instead" onPress={forgetSaved} />
              </View>
            ) : null}
            <View style={st.panel}>
              <Text style={st.label}>Your name</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Who's planning?"
                placeholderTextColor={C.muted}
                autoCapitalize="words"
                accessibilityLabel="Your name"
                style={st.input}
              />
              <Button label="Start a plan" onPress={() => setScreen('setup')} disabled={busy} />
              <Button ghost label="Join with a code" onPress={() => setScreen('join')} disabled={busy || !isConfigured} />
              <View style={st.settingRow}>
                <Pressable onPress={checkSetup} accessibilityRole="button" hitSlop={8}>
                  <Text style={st.link}>Check setup</Text>
                </Pressable>
                <View style={st.soundRow}>
                  <Text style={st.note}>Sounds</Text>
                  <Switch
                    value={sounds}
                    onValueChange={(on) => {
                      setSounds(on);
                      setSoundEnabled(on);
                    }}
                    accessibilityLabel="Swipe and match sounds"
                    trackColor={{ true: C.accent2, false: C.sunk }}
                    thumbColor={sounds ? C.accentInk : C.muted}
                  />
                </View>
              </View>
              {!isConfigured ? (
                <Text style={st.note}>
                  Solo mode: no server keys yet, so friends are simulated. Add your Supabase keys to .env to swipe together for real.
                </Text>
              ) : null}
            </View>
            <AccountPanel onAccount={onAccount} />
            <HistoryPanel reloadKey={historyKey} hidePlanId={planId} onRerun={rerun} />
          </View>
        ) : null}

        {screen === 'check' ? (
          <View style={st.panel}>
            <Text style={st.h2}>Setup check</Text>
            {!checks ? (
              <View style={{ gap: 12, paddingVertical: 8 }}>
                <ActivityIndicator color={C.accent} />
                <Text style={st.muted}>Testing the database, the plan functions, live updates and the venue search. Nothing is created.</Text>
              </View>
            ) : (
              checks.map((c) => (
                <View key={c.name} style={st.check}>
                  <Text style={[st.checkMark, { color: c.state === 'ok' ? C.accent : c.state === 'fail' ? C.alert : C.muted }]}>
                    {c.state === 'ok' ? '✓' : c.state === 'fail' ? '✕' : '–'}
                  </Text>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={st.rowName}>{c.name}</Text>
                    <Text style={st.checkDetail}>{c.detail}</Text>
                  </View>
                </View>
              ))
            )}
            {checks ? <Button ghost label="Run again" onPress={checkSetup} /> : null}
            <Button
              ghost
              label="Show the intro again"
              onPress={() => {
                forgetIntro();
                setScreen('home');
                setIntroSeen(false);
              }}
            />
            <Button label="Back" onPress={() => setScreen('home')} />
          </View>
        ) : null}

        {screen === 'setup' ? (
          <View style={st.panel}>
            <Text style={st.h2}>What are you up for?</Text>
            <Text style={st.label}>Vibe</Text>
            <View style={st.seg}>
              {MOODS.map(([k, l]) => (
                <Chip key={k} label={l} on={mood === k} onPress={() => setMood(k)} />
              ))}
            </View>
            <Text style={st.label}>Budget per person</Text>
            <View style={st.seg}>
              {([1, 2, 3] as const).map((b) => (
                <Chip key={b} label={`Up to ${PRICE[b]}`} on={budget === b} onPress={() => setBudget(b)} />
              ))}
            </View>
            {hasLiveVenues ? (
              <>
                <Text style={st.label}>How far to look</Text>
                <View style={st.seg}>
                  {DISTANCES.map((d) => (
                    <Chip key={d} label={`${d} mi`} on={miles === d} onPress={() => setMiles(d)} />
                  ))}
                </View>
                <Text style={st.note}>
                  We ask for your location when you start, and search this far around you. Nothing is stored or shared.
                </Text>
              </>
            ) : null}
            {!isConfigured ? (
              <>
                <Text style={st.label}>{"Who's in"}</Text>
                <View style={st.seg}>
                  {FRIENDS.map((f) => {
                    const on = friends.includes(f.n);
                    return (
                      <Chip
                        key={f.n}
                        label={f.n}
                        on={on}
                        left={<Avatar name={f.n} size={24} />}
                        onPress={() => setFriends(on ? friends.filter((x) => x !== f.n) : [...friends, f.n])}
                      />
                    );
                  })}
                </View>
              </>
            ) : null}
            <Button label={busy ? (hasLiveVenues ? 'Finding places near you…' : 'Starting…') : isConfigured ? 'Create the plan' : 'Start swiping'} onPress={startPlan} disabled={busy || (!isConfigured && friends.length < 1)} />
            <Button ghost label="Back" onPress={() => setScreen('home')} disabled={busy} />
          </View>
        ) : null}

        {screen === 'join' ? (
          <View style={st.panel}>
            <Text style={st.h2}>Join a plan</Text>
            <Text style={st.label}>Plan code</Text>
            <TextInput
              value={codeInput}
              onChangeText={(t) => setCodeInput(t.toUpperCase())}
              placeholder="ABC123"
              placeholderTextColor={C.muted}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={6}
              accessibilityLabel="Plan code"
              style={[st.input, st.codeInput]}
            />
            <Button label={busy ? 'Joining…' : 'Join'} onPress={join} disabled={busy || codeInput.trim().length < 6} />
            <Button ghost label="Back" onPress={() => setScreen('home')} disabled={busy} />
          </View>
        ) : null}

        {screen === 'lobby' ? (
          <View style={{ gap: 16 }}>
            <View style={st.panel}>
              <Text style={st.h2}>Share this code</Text>
              <Text style={st.bigCode}>{code}</Text>
              <Button
                label={shared ? 'Invite sent' : 'Send invite link'}
                onPress={async () => {
                  const ok = await shareInvite(code, name.trim());
                  if (ok) setShared(true);
                }}
              />
              <Button
                ghost
                label={copied ? 'Copied' : 'Copy code instead'}
                onPress={async () => {
                  await Clipboard.setStringAsync(code);
                  setCopied(true);
                }}
              />
              <Text style={st.note}>The link opens straight into this plan. The code is the fallback if they'd rather type it.</Text>
            </View>
            <View style={st.panel}>
              <Text style={st.h2}>{`In so far (${state?.participants.length ?? 1})`}</Text>
              {state ? (
                state.participants.map((p) => (
                  <View key={p.id} style={st.wrow}>
                    <Avatar name={p.name} />
                    <Text style={st.rowName}>{p.name}{p.id === meId ? ' (you)' : ''}</Text>
                    <Text style={[st.status, p.finished && { color: C.accent, fontWeight: '800' }]}>{p.finished ? 'Done' : p.is_host ? 'Host' : 'Joined'}</Text>
                  </View>
                ))
              ) : (
                <ActivityIndicator color={C.accent} />
              )}
              <Button label="Start swiping" onPress={beginSwiping} />
              <Button ghost label="Leave" onPress={reset} />
            </View>
          </View>
        ) : null}

        {screen === 'swipe' && deck[idx] ? <SwipeDeck deck={deck} idx={idx} onDecide={decide} onUndo={undo} canUndo={idx > 0} /> : null}

        {screen === 'wait' ? (
          <View style={st.panel}>
            <Text style={st.h2}>Waiting on the group</Text>
            <Text style={st.muted}>Your votes are in. The pick appears when everyone finishes.</Text>
            {live && state
              ? state.participants.map((p) => (
                  <View key={p.id} style={st.wrow}>
                    <Avatar name={p.name} />
                    <Text style={st.rowName}>{p.name}{p.id === meId ? ' (you)' : ''}</Text>
                    <Text style={[st.status, p.finished && { color: C.accent, fontWeight: '800' }]}>{p.finished ? 'Done' : 'Swiping'}</Text>
                  </View>
                ))
              : friends.map((f, i) => <SoloWaitRow key={f} name={f} delay={soloWaits[i]} />)}
            {live && pushSupported() && pushNote === null ? (
              <Button
                ghost
                label="Tell me when they're done"
                onPress={async () => {
                  const { ok, state } = await enablePush();
                  setPushNote(
                    ok
                      ? "We'll buzz you when the group finishes."
                      : state === 'denied'
                        ? 'Notifications are off for this app. Turn them on in your phone settings.'
                        : state === 'unconfigured'
                          ? 'Not available yet: this needs a real build rather than Expo Go.'
                          : 'Notifications are not available on this device.',
                  );
                }}
              />
            ) : null}
            {pushNote ? <Text style={st.note}>{pushNote}</Text> : null}
            {live && iAmHost ? <Button ghost label="Reveal the pick now" onPress={() => planId && revealPlan(planId).catch(() => setError('Could not reveal yet.'))} /> : null}
          </View>
        ) : null}

        {screen === 'results' && results.rows.length ? <Results rows={results.rows} people={results.people} onReset={reset} /> : null}
      </ScrollView>
    </GestureHandlerRootView>
  );
}

const topPad = Platform.OS === 'android' ? (RNStatusBar.currentHeight ?? 24) + 8 : 56;

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { paddingTop: topPad, paddingHorizontal: 16, paddingBottom: 48, gap: 16, maxWidth: 520, width: '100%', alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { color: C.ink, fontSize: 22, fontWeight: '800', letterSpacing: -0.6 },
  topPill: { ...sunk, borderRadius: 13, paddingHorizontal: 13, paddingVertical: 8 },
  topPillText: { color: C.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.8 },
  link: { color: C.muted, fontSize: 14, textAlign: 'center', textDecorationLine: 'underline', paddingVertical: 6 },
  check: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: C.line },
  checkMark: { fontSize: 18, fontWeight: '800', width: 18, textAlign: 'center' },
  checkDetail: { color: C.muted, fontSize: 13, lineHeight: 18 },
  notice: { ...sunk, borderRadius: 18, padding: 15 },
  noticeText: { color: C.muted, fontSize: 14, lineHeight: 19 },
  error: { backgroundColor: 'rgba(255,138,128,0.1)', borderWidth: 1, borderColor: 'rgba(255,138,128,0.45)', borderRadius: 18, padding: 15, gap: 4 },
  errorText: { color: C.ink, fontSize: 15 },
  errorHint: { color: C.muted, fontSize: 12 },
  hero: { minHeight: 286, borderRadius: 30, overflow: 'hidden', padding: 22, justifyContent: 'flex-end', backgroundColor: C.surface, borderWidth: 1, borderColor: C.rim },
  heroTitle: { color: C.ink, fontSize: 40, fontWeight: '800', letterSpacing: -1.4, lineHeight: 42 },
  heroSub: { color: C.muted, marginTop: 8 },
  panel: { ...raised(8), borderRadius: 24, padding: 20, gap: 14 },
  settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  soundRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  
  label: { color: C.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase' },
  seg: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  note: { color: C.muted, fontSize: 13, lineHeight: 18 },
  muted: { color: C.muted, fontSize: 15 },
  h2: { color: C.ink, fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  input: { ...sunk, color: C.ink, borderRadius: 14, paddingHorizontal: 15, paddingVertical: 14, fontSize: 16 },
  codeInput: { fontSize: 28, fontWeight: '800', letterSpacing: 8, textAlign: 'center' },
  bigCode: { color: C.accent, fontSize: 44, fontWeight: '800', letterSpacing: 10, textAlign: 'center' },
  wrow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 6 },
  rowName: { color: C.ink, fontWeight: '700', flex: 1 },
  status: { color: C.muted, fontSize: 13, fontWeight: '500' },
  track: { ...sunk, height: 7, borderRadius: 7, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: C.accent },
});
