/**
 * First-run walkthrough: three screens, then never again.
 *
 * Three is the budget. Anything longer and people swipe past it to get to the
 * thing they downloaded, which is worse than not having one.
 *
 * Each pane is a real swipeable page rather than a fade, because the gesture
 * is the app's whole interaction and this is a free place to teach it.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Button, C, raised } from './ui';

type Pane = { art: string; title: string; body: string };

const PANES: Pane[] = [
  {
    art: '🍕',
    title: 'Tonight, decided.',
    body: 'Nobody wants to pick. Everybody has an opinion. This settles it in about two minutes.',
  },
  {
    art: '👉',
    title: 'Everyone swipes',
    body: 'Send one six-character code. Your friends join on their own phones — no account, no install argument.',
  },
  {
    art: '✨',
    title: 'One pick comes out',
    body: "The place the most people said yes to wins. Tap it for directions and go.",
  },
];

export function Intro({ onDone }: { onDone: () => void }) {
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [calmMotion, setCalmMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setCalmMotion).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setCalmMotion);
    return () => sub.remove();
  }, []);

  // Announce each pane, otherwise a screen reader sees the page change and
  // says nothing at all.
  useEffect(() => {
    const p = PANES[page];
    if (p) AccessibilityInfo.announceForAccessibility(`${p.title}. ${p.body}`);
  }, [page]);

  const goTo = (next: number) => {
    const clamped = Math.max(0, Math.min(PANES.length - 1, next));
    setPage(clamped);
    scroller.current?.scrollTo({ x: clamped * width, animated: !calmMotion });
  };

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    // width can be 0 for a frame on some layouts; dividing by it gives NaN.
    if (width <= 0) return;
    setPage(Math.round(e.nativeEvent.contentOffset.x / width));
  };

  const last = page === PANES.length - 1;

  return (
    <View style={st.wrap}>
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd}
        style={st.pager}
      >
        {PANES.map((p) => (
          <View key={p.title} style={[st.pane, { width }]}>
            <View style={st.art}>
              <Text style={st.artText}>{p.art}</Text>
            </View>
            <Text style={st.title}>{p.title}</Text>
            <Text style={st.body}>{p.body}</Text>
          </View>
        ))}
      </ScrollView>

      <View
        style={st.dots}
        accessibilityRole="progressbar"
        accessibilityLabel={`Step ${page + 1} of ${PANES.length}`}
      >
        {PANES.map((p, i) => (
          <View key={p.title} style={[st.dot, i === page && st.dotOn]} />
        ))}
      </View>

      <View style={st.actions}>
        <Button label={last ? "Let's go" : 'Next'} onPress={() => (last ? onDone() : goTo(page + 1))} />
        {/* Always skippable. Someone who already knows what this is should not
            have to tap through three screens to use it. */}
        <Pressable onPress={onDone} accessibilityRole="button" hitSlop={10}>
          <Text style={st.skip}>{last ? ' ' : 'Skip'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center', gap: 28, paddingVertical: 32 },
  pager: { flexGrow: 0 },
  pane: { alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 32 },
  art: { ...raised(10), width: 132, height: 132, borderRadius: 40, alignItems: 'center', justifyContent: 'center' },
  artText: { fontSize: 62 },
  title: { color: C.ink, fontSize: 27, fontWeight: '800', textAlign: 'center', letterSpacing: -0.5 },
  body: { color: C.muted, fontSize: 15, lineHeight: 23, textAlign: 'center', maxWidth: 330 },
  dots: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: C.line },
  dotOn: { backgroundColor: C.accent, width: 22 },
  actions: { paddingHorizontal: 24, gap: 12 },
  skip: { color: C.muted, fontSize: 14, fontWeight: '600', textAlign: 'center', paddingVertical: 6 },
});
