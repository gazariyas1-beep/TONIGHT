import React, { useMemo, useRef } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { KIND_LABEL, PRICE, PRICE_WORD, Venue } from './data';
import { photoUrl } from './places';
import { C, Glass, Media, Pill } from './ui';

type Props = {
  deck: Venue[];
  idx: number;
  onDecide: (yes: boolean) => void;
  onUndo?: () => void;
  canUndo?: boolean;
};

/** What a screen reader reads out for a card. */
export function describeCard(v: Venue, i: number, n: number): string {
  return `Card ${i + 1} of ${n}. ${v.name}. ${v.line}. ${PRICE_WORD[v.price]}, ${v.dist} miles away. ${KIND_LABEL[v.kind]}.`;
}

function CardFace({ v, n, i, top }: { v: Venue; n: number; i: number; top?: boolean }) {
  return (
    <View
      style={StyleSheet.absoluteFill}
      accessible={!!top}
      accessibilityRole={top ? 'summary' : undefined}
      accessibilityLabel={top ? describeCard(v, i, n) : undefined}
      accessibilityHint={top ? 'Swipe right if you want to go, left to pass. The buttons below do the same.' : undefined}
      importantForAccessibility={top ? 'yes' : 'no-hide-descendants'}
    >
      <Media hue={v.hue} ini={v.ini} photo={photoUrl(v)} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['rgba(7,7,10,0.42)', 'rgba(7,7,10,0)', 'rgba(7,7,10,0)', 'rgba(7,7,10,0.9)']} locations={[0, 0.24, 0.46, 1]} style={StyleSheet.absoluteFill} />
      <View style={st.topRow}>
        <Pill glass>{KIND_LABEL[v.kind]}</Pill>
        <Pill glass>{`${i + 1} / ${n}`}</Pill>
      </View>
      <Glass style={st.info}>
        <Text style={st.name}>{v.name}</Text>
        <Text style={st.line}>{v.line}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pill>{PRICE[v.price]}</Pill>
          <Pill>{`${v.dist} mi away`}</Pill>
        </View>
      </Glass>
    </View>
  );
}

export function SwipeDeck({ deck, idx, onDecide, onUndo, canUndo }: Props) {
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
      <View style={st.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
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
          <CardFace v={v} n={deck.length} i={idx} top />
          <Animated.Text accessibilityElementsHidden importantForAccessibility="no" style={[st.stamp, { left: 20, color: C.yes, borderColor: C.yes, opacity: yesOp, transform: [{ rotate: '-12deg' }] }]}>IN</Animated.Text>
          <Animated.Text accessibilityElementsHidden importantForAccessibility="no" style={[st.stamp, { right: 20, color: C.no, borderColor: C.no, opacity: noOp, transform: [{ rotate: '12deg' }] }]}>PASS</Animated.Text>
        </Animated.View>
      </View>
      <View style={st.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Undo last swipe"
          accessibilityState={{ disabled: !canUndo }}
          disabled={!canUndo}
          onPress={onUndo}
          style={[st.round, st.undo, !canUndo && { opacity: 0.3 }]}
        >
          <Text style={{ color: C.muted, fontSize: 22, fontWeight: '700' }}>↶</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Pass on ${v.name}`}
          onPress={() => fly(false)}
          style={[st.round, { borderColor: C.no, width: 62, height: 62, borderRadius: 31 }]}
        >
          <Text style={{ color: C.no, fontSize: 26, fontWeight: '700' }}>✕</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Count me in for ${v.name}`}
          onPress={() => fly(true)}
          style={[st.round, st.yesBtn]}
        >
          <Text style={{ color: C.bg, fontSize: 30, fontWeight: '800' }}>✓</Text>
        </Pressable>
      </View>
      <Text style={st.hint}>Swipe right if you're in, left to pass.</Text>
    </View>
  );
}

const st = StyleSheet.create({
  deck: { height: 520 },
  card: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 30, overflow: 'hidden', backgroundColor: C.solid, borderWidth: 1, borderColor: C.line },
  topRow: { position: 'absolute', top: 16, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  info: { position: 'absolute', left: 12, right: 12, bottom: 12, padding: 16, gap: 8, borderRadius: 22 },
  name: { color: C.ink, fontSize: 30, fontWeight: '800', letterSpacing: -0.8 },
  line: { color: 'rgba(255,255,255,0.76)', fontSize: 15 },
  stamp: { position: 'absolute', top: 70, fontSize: 32, fontWeight: '800', letterSpacing: 2, borderWidth: 3, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 2, overflow: 'hidden' },
  actions: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 20 },
  undo: { width: 50, height: 50, borderRadius: 25, borderColor: C.line },
  round: { width: 70, height: 70, borderRadius: 35, borderWidth: 1.5, borderColor: C.edge, backgroundColor: 'rgba(255,255,255,0.05)', alignItems: 'center', justifyContent: 'center' },
  yesBtn: { backgroundColor: C.ink, borderColor: C.ink, shadowColor: '#FFFFFF', shadowOpacity: 0.4, shadowRadius: 18, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
  dots: { flexDirection: 'row', gap: 6, justifyContent: 'center' },
  dot: { width: 22, height: 3, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.18)' },
  hint: { color: C.muted, textAlign: 'center', fontSize: 13 },
});
