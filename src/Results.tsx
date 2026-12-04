import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Dimensions, Easing, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { KIND_LABEL, PRICE, PRICE_WORD, Venue } from './data';
import { photoUrl } from './places';
import { Avatar, Button, C, Chip, Glass, Media, Pill } from './ui';

import type { Row } from './tally';
export type { Row };

const TIMES = ['6:30 PM', '7:00 PM', '7:30 PM', '8:00 PM', '8:30 PM', '9:00 PM'];
const COLORS = ['#FFFFFF', 'rgba(255,255,255,0.72)', '#C9CCD4', '#8E93A0', '#FFFFFF'];

function Confetti() {
  const { width, height } = Dimensions.get('window');
  const parts = useMemo(
    () =>
      Array.from({ length: 70 }, (_, i) => ({
        p: new Animated.Value(0),
        dx: (Math.random() - 0.5) * width * 1.1,
        up: 140 + Math.random() * 260,
        size: 6 + Math.random() * 7,
        rot: Math.random() * 720 - 360,
        color: COLORS[i % COLORS.length],
      })),
    [width],
  );
  useEffect(() => {
    Animated.stagger(
      8,
      parts.map((q) => Animated.timing(q.p, { toValue: 1, duration: 1700, easing: Easing.out(Easing.quad), useNativeDriver: true })),
    ).start();
  }, [parts]);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 20 }]}>
      {parts.map((q, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            left: width / 2,
            top: height * 0.34,
            width: q.size,
            height: q.size * 0.6,
            backgroundColor: q.color,
            opacity: q.p.interpolate({ inputRange: [0, 0.75, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateX: q.p.interpolate({ inputRange: [0, 1], outputRange: [0, q.dx] }) },
              { translateY: q.p.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, -q.up, height * 0.5] }) },
              { rotate: q.p.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${q.rot}deg`] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

export function Results({ rows, people, onReset }: { rows: Row[]; people: string[]; onReset: () => void }) {
  const n = people.length;
  const win = rows[0];
  const [time, setTime] = useState('7:30 PM');
  const [sent, setSent] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [total, setTotal] = useState('');
  const [tip, setTip] = useState(false);
  const [confettiKey, setConfettiKey] = useState(0);
  const [calmMotion, setCalmMotion] = useState(false);
  const pop = useRef(new Animated.Value(0.88)).current;

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setCalmMotion).catch(() => {});
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setConfettiKey(1);
    Animated.spring(pop, { toValue: 1, friction: 5, useNativeDriver: true }).start();
  }, [pop]);

  useEffect(() => {
    if (win) AccessibilityInfo.announceForAccessibility(`The group picked ${win.v.name}, with ${win.yes} of ${n} in.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (win.yes === 0) {
    return (
      <View style={st.panel}>
        <Text style={st.h2}>No overlap tonight</Text>
        <Text style={st.muted}>Nobody said yes to anything. Try another vibe or a higher budget.</Text>
        <Button label="Try again" onPress={onReset} />
      </View>
    );
  }

  const v = win.v;
  const pct = Math.round((win.yes / n) * 100);
  const bill = (parseFloat(total) || 0) * (tip ? 1.18 : 1);
  const message = `Tonight: ${v.name} at ${time}. ${win.yes} of ${n} voted yes. ${v.line}. Reply "in" if you're coming.`;

  const lock = () => {
    setSent(message);
    setCopied(false);
    setConfettiKey((k) => k + 1);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  return (
    <View style={{ gap: 16 }}>
      {confettiKey > 0 && !calmMotion ? <Confetti key={confettiKey} /> : null}
      <Animated.View
        style={[st.win, { transform: [{ scale: pop }] }]}
        accessible
        accessibilityRole="summary"
        accessibilityLabel={`Tonight's pick: ${v.name}. ${v.line}. ${win.yes} of ${n} people are in. ${PRICE_WORD[v.price]}, ${v.dist} miles away.`}
      >
        <Media hue={v.hue} ini={v.ini} photo={photoUrl(v)} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={['rgba(7,7,10,0.12)', 'rgba(7,7,10,0.94)']} locations={[0.18, 1]} style={StyleSheet.absoluteFill} />
        <Glass style={st.badge} intensity={20}>
          <View style={st.matchRing}>
            <Text style={st.matchText}>{pct}%</Text>
          </View>
          <Text style={{ color: C.ink, fontWeight: '700' }}>{win.yes === n ? 'Everyone is in' : `${win.yes} of ${n} are in`}</Text>
        </Glass>
        <Text style={st.winName}>{v.name}</Text>
        <Text style={{ color: 'rgba(255,255,255,0.76)', marginTop: 6 }}>{v.line}</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Pill glass>{PRICE[v.price]}</Pill>
          <Pill glass>{`${v.dist} mi away`}</Pill>
          <Pill glass>{KIND_LABEL[v.kind]}</Pill>
        </View>
      </Animated.View>

      <View style={st.panel}>
        <Text style={st.h2}>Lock it in</Text>
        <Text style={st.label}>Meet at</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {TIMES.map((t) => (
            <Chip key={t} label={t} on={t === time} onPress={() => setTime(t)} />
          ))}
        </View>
        <Button label="Send plan to group" onPress={lock} />
        {sent ? (
          <View style={{ gap: 10 }}>
            <Text style={st.msg}>{sent}</Text>
            <Button
              ghost
              label={copied ? 'Copied' : 'Copy message'}
              onPress={async () => {
                await Clipboard.setStringAsync(sent);
                setCopied(true);
              }}
            />
            <Text style={st.note}>Prototype: this copies the invite. Texting friends comes with the real backend.</Text>
          </View>
        ) : null}
      </View>

      <View style={st.panel}>
        <Text style={st.h2}>Split the bill</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TextInput
            value={total}
            onChangeText={setTotal}
            placeholder="Total, e.g. 148.50"
            placeholderTextColor={C.muted}
            keyboardType="decimal-pad"
            accessibilityLabel="Bill total in dollars"
            style={st.input}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Switch value={tip} onValueChange={setTip} trackColor={{ true: 'rgba(255,255,255,0.85)', false: C.line }} thumbColor={tip ? C.bg : C.muted} />
            <Text style={st.muted}>18% tip</Text>
          </View>
        </View>
        <Text style={st.per}>{`$${(bill / n).toFixed(2)} each`}</Text>
        <Text style={st.note}>{`Split evenly across ${n} people.`}</Text>
      </View>

      <View style={st.panel}>
        <Text style={st.h2}>How everyone voted</Text>
        {rows.map((r) => (
          <View
            key={r.v.id}
            style={{ gap: 6 }}
            accessible
            accessibilityLabel={`${r.v.name}, ${PRICE_WORD[r.v.price]}. ${r.yes} of ${n} said yes.`}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Media hue={r.v.hue} ini={r.v.ini} photo={photoUrl(r.v)} style={{ width: 44, height: 44, borderRadius: 12 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.ink, fontWeight: '700' }}>{`${r.v.name}  ${PRICE[r.v.price]}`}</Text>
                <View style={st.bar}>
                  <View style={[st.barFill, { width: `${(r.yes / n) * 100}%` }]} />
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 2 }}>
                {people.map((p, i) => (
                  <Avatar key={p} name={p} size={20} dim={!r.votes[i]} />
                ))}
              </View>
            </View>
          </View>
        ))}
      </View>

      <Button ghost label="Plan another night" onPress={onReset} />
    </View>
  );
}

const st = StyleSheet.create({
  win: { minHeight: 340, borderRadius: 30, overflow: 'hidden', padding: 22, justifyContent: 'flex-end', backgroundColor: C.solid, borderWidth: 1, borderColor: C.line },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-start', marginBottom: 12, padding: 6, paddingRight: 15, borderRadius: 999 },
  matchRing: { width: 46, height: 46, borderRadius: 23, borderWidth: 4, borderColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  matchText: { color: C.ink, fontSize: 12, fontWeight: '800' },
  winName: { color: C.ink, fontSize: 40, fontWeight: '800', letterSpacing: -1.2, lineHeight: 42 },
  panel: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 24, padding: 20, gap: 14 },
  h2: { color: C.ink, fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  muted: { color: C.muted, fontSize: 15 },
  label: { color: C.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase' },
  note: { color: C.muted, fontSize: 13 },
  msg: { color: C.ink, backgroundColor: C.bg2, borderWidth: 1, borderStyle: 'dashed', borderColor: C.line, borderRadius: 14, padding: 14, fontSize: 14 },
  input: { flex: 1, color: C.ink, backgroundColor: C.bg2, borderWidth: 1.5, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16 },
  per: { color: C.ink, fontSize: 32, fontWeight: '800', letterSpacing: -0.8 },
  bar: { height: 6, borderRadius: 6, backgroundColor: C.line, overflow: 'hidden', marginTop: 6 },
  barFill: { height: '100%', backgroundColor: C.ink },
});
