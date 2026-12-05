import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { play } from './sound';
import { KIND_LABEL, PRICE, PRICE_WORD, Venue } from './data';
import { C, Media, Pill, raised, sunk } from './ui';
import { photoUrl } from './places';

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

/** How far, or how fast, a drag has to go before the card leaves. */
const DISTANCE = 100;
const VELOCITY = 750;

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
      <Media hue={v.hue} ini={v.ini} photo={photoUrl(v)} style={st.photo} />
      <LinearGradient
        colors={['rgba(26,28,34,0.3)', 'rgba(26,28,34,0)', 'rgba(26,28,34,0.55)', C.surface]}
        locations={[0, 0.22, 0.48, 0.63]}
        style={st.photo}
      />
      <View style={st.topRow}>
        <Pill glass>{KIND_LABEL[v.kind]}</Pill>
        <Pill glass>{`${i + 1} / ${n}`}</Pill>
      </View>
      <View style={st.info}>
        <Text style={st.name}>{v.name}</Text>
        <Text style={st.line}>{v.line}</Text>
        <View style={{ flexDirection: 'row', gap: 9 }}>
          <Pill>{PRICE[v.price]}</Pill>
          <Pill>{`${v.dist} mi`}</Pill>
        </View>
      </View>
    </View>
  );
}

export function SwipeDeck({ deck, idx, onDecide, onUndo, canUndo }: Props) {
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const v = deck[idx];
  const next = deck[idx + 1];

  // The deck is never remounted between cards, so the shared values are reset
  // here instead. Remounting would restart the gesture handler mid-flick.
  useEffect(() => {
    x.value = 0;
    y.value = 0;
  }, [idx, x, y]);

  const buzz = (yes: boolean) => {
    Haptics.impactAsync(yes ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    play(yes ? 'yes' : 'no');
  };

  /**
   * Throws the card off screen and reports the vote once it's gone. Written as
   * a worklet so the gesture can call it without a hop to the JS thread.
   */
  const launch = (yes: boolean) => {
    'worklet';
    const to = (yes ? 1 : -1) * (width + 260);
    y.value = withTiming(-70, { duration: 240 });
    x.value = withTiming(to, { duration: 240 }, (done) => {
      'worklet';
      if (done) runOnJS(onDecide)(yes);
    });
  };

  const settle = () => {
    'worklet';
    x.value = withSpring(0, { damping: 17, stiffness: 190, mass: 0.5 });
    y.value = withSpring(0, { damping: 17, stiffness: 190, mass: 0.5 });
  };

  const pan = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .onUpdate((e) => {
      x.value = e.translationX;
      y.value = e.translationY * 0.28;
    })
    .onEnd((e) => {
      const far = Math.abs(x.value) > DISTANCE;
      const fast = Math.abs(e.velocityX) > VELOCITY;
      if (far || fast) {
        const yes = far ? x.value > 0 : e.velocityX > 0;
        runOnJS(buzz)(yes);
        launch(yes);
      } else {
        settle();
      }
    });

  const tap = (yes: boolean) => {
    buzz(yes);
    launch(yes);
  };

  const card = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: y.value },
      { rotate: `${interpolate(x.value, [-width, 0, width], [-15, 0, 15], Extrapolation.CLAMP)}deg` },
    ],
  }));

  const yesStamp = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [10, 95], [0, 1], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(x.value, [10, 95], [0.85, 1], Extrapolation.CLAMP) }],
  }));

  const noStamp = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [-95, -10], [1, 0], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(x.value, [-95, -10], [1, 0.85], Extrapolation.CLAMP) }],
  }));

  // The card underneath rises as the top one is dragged away.
  const behind = useAnimatedStyle(() => {
    const k = interpolate(Math.abs(x.value), [0, 170], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: 0.55 + 0.45 * k,
      transform: [{ scale: 0.93 + 0.07 * k }, { translateY: 16 - 16 * k }],
    };
  });

  return (
    <View style={{ gap: 18 }}>
      <View style={st.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {deck.map((_, i) => (
          <View key={i} style={st.dotTrack}>
            {i <= idx ? <LinearGradient colors={[C.accent, C.accent2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={st.dotFill} /> : null}
          </View>
        ))}
      </View>

      <View style={st.deck}>
        {next ? (
          <Animated.View style={[st.card, behind]}>
            <CardFace v={next} n={deck.length} i={idx + 1} />
          </Animated.View>
        ) : null}

        <GestureDetector gesture={pan}>
          <Animated.View style={[st.card, card]}>
            <CardFace v={v} n={deck.length} i={idx} top />
            <Animated.View style={[st.stamp, st.stampYes, yesStamp]} accessibilityElementsHidden importantForAccessibility="no">
              <Text style={[st.stampText, { color: C.accent }]}>IN</Text>
            </Animated.View>
            <Animated.View style={[st.stamp, st.stampNo, noStamp]} accessibilityElementsHidden importantForAccessibility="no">
              <Text style={[st.stampText, { color: C.muted }]}>PASS</Text>
            </Animated.View>
          </Animated.View>
        </GestureDetector>
      </View>

      <View style={st.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Undo last swipe"
          accessibilityState={{ disabled: !canUndo }}
          disabled={!canUndo}
          onPress={onUndo}
          style={({ pressed }) => [st.round, raised(6), st.undo, !canUndo && { opacity: 0.32 }, pressed && { transform: [{ scale: 0.94 }] }]}
        >
          <Text style={{ color: C.muted, fontSize: 20, fontWeight: '700' }}>↶</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Pass on ${v.name}`}
          onPress={() => tap(false)}
          style={({ pressed }) => [st.round, raised(7), st.pass, pressed && { transform: [{ scale: 0.94 }] }]}
        >
          <Text style={{ color: C.muted, fontSize: 24, fontWeight: '700' }}>✕</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Count me in for ${v.name}`}
          onPress={() => tap(true)}
          style={({ pressed }) => [pressed && { transform: [{ scale: 0.94 }] }]}
        >
          <LinearGradient colors={[C.accent, C.accent2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[st.round, st.yes]}>
            <Text style={{ color: C.accentInk, fontSize: 28, fontWeight: '800' }}>✓</Text>
          </LinearGradient>
        </Pressable>
      </View>

      <Text style={st.hint}>Swipe right if you're in, left to pass.</Text>
    </View>
  );
}

const st = StyleSheet.create({
  deck: { height: 516 },
  card: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 30, overflow: 'hidden', backgroundColor: C.surface, borderWidth: 1, borderColor: C.rim },
  photo: { position: 'absolute', left: 0, right: 0, top: 0, height: '64%' },
  topRow: { position: 'absolute', top: 16, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  info: { position: 'absolute', left: 20, right: 20, bottom: 20, gap: 9 },
  name: { color: C.ink, fontSize: 29, fontWeight: '800', letterSpacing: -0.9 },
  line: { color: C.muted, fontSize: 14 },
  stamp: { position: 'absolute', top: 74, borderWidth: 3, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 3 },
  stampYes: { left: 22, borderColor: C.accent, transform: [{ rotate: '-11deg' }] },
  stampNo: { right: 22, borderColor: C.muted, transform: [{ rotate: '11deg' }] },
  stampText: { fontSize: 30, fontWeight: '800', letterSpacing: 2 },
  actions: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 22 },
  round: { alignItems: 'center', justifyContent: 'center' },
  undo: { width: 50, height: 50, borderRadius: 17 },
  pass: { width: 62, height: 62, borderRadius: 21 },
  yes: {
    width: 72,
    height: 72,
    borderRadius: 25,
    ...Platform.select({
      ios: { shadowColor: C.accent2, shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.7, shadowRadius: 18 },
      android: { elevation: 10 },
      default: { boxShadow: '0 14px 30px -8px rgba(238,63,58,0.8)' },
    }),
  },
  dots: { flexDirection: 'row', gap: 6 },
  dotTrack: { flex: 1, height: 4, borderRadius: 4, backgroundColor: C.sunk, overflow: 'hidden' },
  dotFill: { flex: 1 },
  hint: { color: C.muted, textAlign: 'center', fontSize: 13 },
});
