import React, { useMemo, useRef } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { KIND_LABEL, PRICE, Venue } from './data';
import { photoUrl } from './places';
import { C, Media, Pill } from './ui';

type Props = {
  deck: Venue[];
  idx: number;
  onDecide: (yes: boolean) => void;
};

function CardFace({ v, n, i }: { v: Venue; n: number; i: number }) {
  return (
    <View style={StyleSheet.absoluteFill}>
      <Media hue={v.hue} ini={v.ini} photo={photoUrl(v)} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['rgba(9,13,28,0.4)', 'rgba(9,13,28,0)', 'rgba(9,13,28,0)', 'rgba(9,13,28,0.92)']} locations={[0, 0.25, 0.5, 1]} style={StyleSheet.absoluteFill} />
      <View style={st.topRow}>
        <Pill glass>{KIND_LABEL[v.kind]}</Pill>
        <Pill glass>{`${i + 1} / ${n}`}</Pill>
      </View>
      <View style={st.info}>
        <Text style={st.name}>{v.name}</Text>
        <Text style={st.line}>{v.line}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pill>{PRICE[v.price]}</Pill>
          <Pill>{`${v.dist} mi away`}</Pill>
        </View>
      </View>
    </View>
  );
}

export function SwipeDeck({ deck, idx, onDecide }: Props) {
  const { width } = useWindowDimensions();
  const pos = useRef(new Animated.ValueXY()).current;
  const decided = useRef(false);
  const cb = useRef(onDecide);
  cb.current = onDecide;

  const fly = (yes: boolean) => {
    if (decided.current) return;
    decided.current = true;
    Haptics.impactAsync(yes ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    Animated.timing(pos, { toValue: { x: (yes ? 1 : -1) * width * 1.4, y: -40 }, duration: 260, useNativeDriver: false }).start(() => cb.current(yes));
  };
  const flyRef = useRef(fly);
  flyRef.current = fly;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 4,
        onPanResponderMove: Animated.event([null, { dx: pos.x, dy: pos.y }], { useNativeDriver: false }),
        onPanResponderRelease: (_, g) => {
          if (g.dx > 110 || g.vx > 0.8) flyRef.current(true);
          else if (g.dx < -110 || g.vx < -0.8) flyRef.current(false);
          else Animated.spring(pos, { toValue: { x: 0, y: 0 }, friction: 5, useNativeDriver: false }).start();
        },
      }),
    [pos],
  );

  const v = deck[idx];
  const next = deck[idx + 1];
  const rotate = pos.x.interpolate({ inputRange: [-220, 0, 220], outputRange: ['-12deg', '0deg', '12deg'] });
  const yesOp = pos.x.interpolate({ inputRange: [0, 80], outputRange: [0, 1], extrapolate: 'clamp' });
  const noOp = pos.x.interpolate({ inputRange: [-80, 0], outputRange: [1, 0], extrapolate: 'clamp' });
  const behindScale = pos.x.interpolate({ inputRange: [-160, 0, 160], outputRange: [1, 0.94, 1], extrapolate: 'clamp' });

  return (
    <View style={{ gap: 18 }}>
      <View style={st.dots}>
        {deck.map((_, i) => (
          <View key={i} style={[st.dot, i <= idx && { backgroundColor: C.accent }]} />
        ))}
      </View>
      <View style={st.deck}>
        {next ? (
          <Animated.View style={[st.card, { transform: [{ scale: behindScale }, { translateY: 14 }], opacity: 0.8 }]}>
            <CardFace v={next} n={deck.length} i={idx + 1} />
          </Animated.View>
        ) : null}
        <Animated.View style={[st.card, { transform: [{ translateX: pos.x }, { translateY: pos.y }, { rotate }] }]} {...pan.panHandlers}>
          <CardFace v={v} n={deck.length} i={idx} />
          <Animated.Text style={[st.stamp, { left: 20, color: C.yes, borderColor: C.yes, opacity: yesOp, transform: [{ rotate: '-12deg' }] }]}>IN</Animated.Text>
          <Animated.Text style={[st.stamp, { right: 20, color: C.no, borderColor: C.no, opacity: noOp, transform: [{ rotate: '12deg' }] }]}>PASS</Animated.Text>
        </Animated.View>
      </View>
      <View style={st.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel="Pass" onPress={() => fly(false)} style={[st.round, { borderColor: C.no, width: 58, height: 58, borderRadius: 29 }]}>
          <Text style={{ color: C.no, fontSize: 26, fontWeight: '700' }}>✕</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="I'm in" onPress={() => fly(true)} style={[st.round, { borderColor: C.yes, shadowColor: C.yes, shadowOpacity: 0.5, shadowRadius: 14, elevation: 8 }]}>
          <Text style={{ color: C.yes, fontSize: 30, fontWeight: '700' }}>✓</Text>
        </Pressable>
      </View>
      <Text style={st.hint}>Swipe right if you're in, left to pass.</Text>
    </View>
  );
}

const st = StyleSheet.create({
  deck: { height: 520 },
  card: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 30, overflow: 'hidden', backgroundColor: C.card },
  topRow: { position: 'absolute', top: 16, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  info: { position: 'absolute', left: 12, right: 12, bottom: 12, padding: 16, gap: 8, borderRadius: 22, backgroundColor: 'rgba(16,22,43,0.66)', borderWidth: 1, borderColor: C.line },
  name: { color: C.ink, fontSize: 30, fontWeight: '800', letterSpacing: -0.8 },
  line: { color: '#D6DDF5', fontSize: 15 },
  stamp: { position: 'absolute', top: 70, fontSize: 32, fontWeight: '800', letterSpacing: 2, borderWidth: 4, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 2, overflow: 'hidden' },
  actions: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 24 },
  round: { width: 70, height: 70, borderRadius: 35, borderWidth: 2, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 6, justifyContent: 'center' },
  dot: { width: 22, height: 4, borderRadius: 4, backgroundColor: C.line },
  hint: { color: C.muted, textAlign: 'center', fontSize: 13 },
});
