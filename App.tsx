import React, { useEffect, useRef, useState } from 'react';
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
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Location from 'expo-location';
import { FRIENDS, HERO, Kind, PRICE, VENUES, Venue, friendLikes } from './src/data';
import { Avatar, Button, C, Chip, Media } from './src/ui';
import { SwipeDeck, describeCard } from './src/Swipe';
import { Results } from './src/Results';
import { Row, rank, rankFromPlan, uniqueNames } from './src/tally';
import { PlanState, castVote, createPlan, isConfigured, joinPlan, markFinished, removeVote, revealPlan, watchPlan } from './src/backend';
import { fetchNearbyVenues, hasPlacesKey } from './src/places';
import { Check, runSetupCheck } from './src/selftest';
import { clearPlan, loadSession, saveSession } from './src/session';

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
 * Builds the night's deck. Uses real places near you when a Google key is set,
 * and falls back to the sample list with a reason whenever that can't happen.
 */
async function resolveDeck(mood: Mood, budget: number): Promise<{ deck: Venue[]; note: string | null }> {
  if (!hasPlacesKey) return { deck: pickDeck(mood, budget), note: null };
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      return { deck: pickDeck(mood, budget), note: 'Location is off, so these are sample spots. Turn it on to see places near you.' };
    }
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const deck = await fetchNearbyVenues(mood, budget, { lat: pos.coords.latitude, lng: pos.coords.longitude });
    return { deck, note: null };
  } catch (e) {
    const why = e instanceof Error ? e.message : 'Could not load nearby places.';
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
      <Text style={[st.status, done && { color: C.ink, fontWeight: '800' }]}>{done ? 'Done' : 'Swiping'}</Text>
    </View>
  );
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [name, setName] = useState('');
  const [mood, setMood] = useState<Mood>('any');
  const [budget, setBudget] = useState<1 | 2 | 3>(2);
  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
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
      const { deck: chosen, note } = await resolveDeck(mood, budget);
      setStatusNote(note);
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

  return (
    <View style={st.root}>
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
              <LinearGradient colors={['rgba(7,7,10,0)', 'rgba(7,7,10,0.92)']} locations={[0.3, 1]} style={StyleSheet.absoluteFill} />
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
              <Pressable onPress={checkSetup} accessibilityRole="button" hitSlop={8}>
                <Text style={st.link}>Check setup</Text>
              </Pressable>
              {!isConfigured ? (
                <Text style={st.note}>
                  Solo mode: no server keys yet, so friends are simulated. Add your Supabase keys to .env to swipe together for real.
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}

        {screen === 'check' ? (
          <View style={st.panel}>
            <Text style={st.h2}>Setup check</Text>
            {!checks ? (
              <View style={{ gap: 12, paddingVertical: 8 }}>
                <ActivityIndicator color={C.ink} />
                <Text style={st.muted}>Testing the database, the plan functions, live updates and the venue search. Nothing is created.</Text>
              </View>
            ) : (
              checks.map((c) => (
                <View key={c.name} style={st.check}>
                  <Text style={[st.checkMark, { color: c.state === 'ok' ? C.ink : c.state === 'fail' ? C.alert : C.dim }]}>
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
            <Button label={busy ? (hasPlacesKey ? 'Finding places near you…' : 'Starting…') : isConfigured ? 'Create the plan' : 'Start swiping'} onPress={startPlan} disabled={busy || (!isConfigured && friends.length < 1)} />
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
                ghost
                label={copied ? 'Copied' : 'Copy code'}
                onPress={async () => {
                  await Clipboard.setStringAsync(code);
                  setCopied(true);
                }}
              />
              <Text style={st.note}>Friends open the app, tap "Join with a code", and type this in.</Text>
            </View>
            <View style={st.panel}>
              <Text style={st.h2}>{`In so far (${state?.participants.length ?? 1})`}</Text>
              {state ? (
                state.participants.map((p) => (
                  <View key={p.id} style={st.wrow}>
                    <Avatar name={p.name} />
                    <Text style={st.rowName}>{p.name}{p.id === meId ? ' (you)' : ''}</Text>
                    <Text style={[st.status, p.finished && { color: C.ink, fontWeight: '800' }]}>{p.finished ? 'Done' : p.is_host ? 'Host' : 'Joined'}</Text>
                  </View>
                ))
              ) : (
                <ActivityIndicator color={C.ink} />
              )}
              <Button label="Start swiping" onPress={beginSwiping} />
              <Button ghost label="Leave" onPress={reset} />
            </View>
          </View>
        ) : null}

        {screen === 'swipe' && deck[idx] ? <SwipeDeck key={idx} deck={deck} idx={idx} onDecide={decide} onUndo={undo} canUndo={idx > 0} /> : null}

        {screen === 'wait' ? (
          <View style={st.panel}>
            <Text style={st.h2}>Waiting on the group</Text>
            <Text style={st.muted}>Your votes are in. The pick appears when everyone finishes.</Text>
            {live && state
              ? state.participants.map((p) => (
                  <View key={p.id} style={st.wrow}>
                    <Avatar name={p.name} />
                    <Text style={st.rowName}>{p.name}{p.id === meId ? ' (you)' : ''}</Text>
                    <Text style={[st.status, p.finished && { color: C.ink, fontWeight: '800' }]}>{p.finished ? 'Done' : 'Swiping'}</Text>
                  </View>
                ))
              : friends.map((f, i) => <SoloWaitRow key={f} name={f} delay={soloWaits[i]} />)}
            {live && iAmHost ? <Button ghost label="Reveal the pick now" onPress={() => planId && revealPlan(planId).catch(() => setError('Could not reveal yet.'))} /> : null}
          </View>
        ) : null}

        {screen === 'results' && results.rows.length ? <Results rows={results.rows} people={results.people} onReset={reset} /> : null}
      </ScrollView>
    </View>
  );
}

const topPad = Platform.OS === 'android' ? (RNStatusBar.currentHeight ?? 24) + 8 : 56;

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { paddingTop: topPad, paddingHorizontal: 16, paddingBottom: 48, gap: 16, maxWidth: 520, width: '100%', alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { color: C.ink, fontSize: 22, fontWeight: '800', letterSpacing: -0.6 },
  topPill: { borderWidth: 1, borderColor: C.line, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  topPillText: { color: C.muted, fontSize: 13, fontWeight: '600', letterSpacing: 0.5 },
  link: { color: C.muted, fontSize: 14, textAlign: 'center', textDecorationLine: 'underline', paddingVertical: 6 },
  check: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line },
  checkMark: { fontSize: 18, fontWeight: '800', width: 18, textAlign: 'center' },
  checkDetail: { color: C.muted, fontSize: 13, lineHeight: 18 },
  notice: { backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: C.edge, borderRadius: 16, padding: 14 },
  noticeText: { color: 'rgba(255,255,255,0.78)', fontSize: 14, lineHeight: 19 },
  error: { backgroundColor: 'rgba(255,122,122,0.12)', borderWidth: 1, borderColor: 'rgba(255,122,122,0.5)', borderRadius: 16, padding: 14, gap: 4 },
  errorText: { color: C.ink, fontSize: 15 },
  errorHint: { color: C.muted, fontSize: 12 },
  hero: { minHeight: 286, borderRadius: 28, overflow: 'hidden', padding: 22, justifyContent: 'flex-end', backgroundColor: C.solid, borderWidth: 1, borderColor: C.line },
  heroTitle: { color: C.ink, fontSize: 40, fontWeight: '800', letterSpacing: -1.4, lineHeight: 42 },
  heroSub: { color: 'rgba(255,255,255,0.72)', marginTop: 8 },
  panel: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 24, padding: 20, gap: 14 },
  
  label: { color: C.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase' },
  seg: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  note: { color: C.muted, fontSize: 13, lineHeight: 18 },
  muted: { color: C.muted, fontSize: 15 },
  h2: { color: C.ink, fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  input: { color: C.ink, backgroundColor: C.bg2, borderWidth: 1.5, borderColor: C.line, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 13, fontSize: 16 },
  codeInput: { fontSize: 28, fontWeight: '800', letterSpacing: 8, textAlign: 'center' },
  bigCode: { color: C.ink, fontSize: 44, fontWeight: '800', letterSpacing: 10, textAlign: 'center' },
  wrow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 6 },
  rowName: { color: C.ink, fontWeight: '700', flex: 1 },
  status: { color: C.muted, fontSize: 13, fontWeight: '500' },
  track: { height: 6, borderRadius: 6, backgroundColor: C.line, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: C.ink },
});
