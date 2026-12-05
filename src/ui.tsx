import React, { useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { hueOf } from './data';

/**
 * Ember: soft dark surfaces lifted off a mid-dark ground, with one coral
 * gradient carrying every emphasis. The ground is #1A1C22 rather than black on
 * purpose — on true black the shadows have nothing to fall against and the
 * raised effect disappears.
 */
export const C = {
  bg: '#1A1C22',
  surface: '#22252C',
  sunk: '#1C1F25',
  ink: '#EDEFF4',
  muted: '#8A8F9E',
  // There used to be a third, fainter grey here (#70757F). It failed WCAG AA
  // against both the ground and the panels (3.68 and 3.32), and lightening it
  // far enough to pass landed within 0.014 luminance of `muted` -- the same
  // colour with extra steps. Two greys, both readable.
  line: 'rgba(255,255,255,0.07)',
  rim: 'rgba(255,255,255,0.055)',
  accent: '#FF7A5C',
  accent2: '#EE3F3A',
  accentInk: '#FFF3F0',
  yes: '#FF7A5C',
  no: '#8A8F9E',
  alert: '#FF8A80',
};

/**
 * React Native draws one shadow per view and Android only has `elevation`, so
 * true two-sided neumorphism isn't available. A dark drop shadow plus a faint
 * light rim gets most of the way there on both platforms.
 */
export const raised = (depth = 8): ViewStyle => ({
  backgroundColor: C.surface,
  borderWidth: 1,
  borderColor: C.rim,
  ...Platform.select({
    ios: {
      shadowColor: '#000000',
      shadowOffset: { width: depth * 0.6, height: depth },
      shadowOpacity: 0.5,
      shadowRadius: depth * 1.7,
    },
    android: { elevation: depth },
    default: { boxShadow: `${depth * 0.6}px ${depth}px ${depth * 2}px rgba(0,0,0,0.5)` } as ViewStyle,
  }),
});

/** The pressed-in look, for chips and small readouts. */
export const sunk: ViewStyle = {
  backgroundColor: C.sunk,
  borderTopWidth: 1,
  borderTopColor: 'rgba(0,0,0,0.45)',
  borderBottomWidth: 1,
  borderBottomColor: 'rgba(255,255,255,0.05)',
};

export function Raised({ children, style, depth = 8 }: { children?: React.ReactNode; style?: ViewStyle; depth?: number }) {
  return <View style={[raised(depth), style]}>{children}</View>;
}

/** Photo with generated gradient art underneath. If the photo fails to load, the art stays. */
export function Media({ hue, ini, photo, style }: { hue: number; ini: string; photo?: string; style?: ViewStyle }) {
  const [failed, setFailed] = useState(false);
  return (
    <View style={[{ overflow: 'hidden', backgroundColor: C.sunk }, style]}>
      <LinearGradient
        colors={[`hsl(${hue}, 86%, 58%)`, `hsl(${(hue + 46) % 360}, 80%, 40%)`, '#2A1218']}
        start={{ x: 0.22, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Text style={s.ghost}>{ini}</Text>
      {photo && !failed ? (
        <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setFailed(true)} />
      ) : null}
    </View>
  );
}

export function Avatar({ name, size = 30, dim }: { name: string; size?: number; dim?: boolean }) {
  const light = 26 + (hueOf(name) % 40);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.36,
        backgroundColor: `hsl(222, 9%, ${light}%)`,
        borderWidth: 1,
        borderColor: C.rim,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: dim ? 0.3 : 1,
      }}
    >
      <Text style={{ color: C.ink, fontWeight: '800', fontSize: size * 0.4 }}>{name[0]}</Text>
    </View>
  );
}

export function Pill({ children, glass }: { children: React.ReactNode; glass?: boolean }) {
  return (
    <View style={[s.pill, glass ? s.pillOnPhoto : sunk]}>
      <Text style={[s.pillText, glass && { color: '#FFFFFF' }]}>{children}</Text>
    </View>
  );
}

export function Chip({ label, on, onPress, left }: { label: string; on: boolean; onPress: () => void; left?: React.ReactNode }) {
  if (on) {
    return (
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: true }}>
        <LinearGradient colors={[C.accent, C.accent2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.chip}>
          {left}
          <Text style={[s.chipText, { color: C.accentInk, fontWeight: '700' }]}>{label}</Text>
        </LinearGradient>
      </Pressable>
    );
  }
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: false }} style={[s.chip, sunk]}>
      {left}
      <Text style={s.chipText}>{label}</Text>
    </Pressable>
  );
}

export function Button({ label, onPress, ghost, disabled }: { label: string; onPress: () => void; ghost?: boolean; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => [{ opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.985 : 1 }] }]}>
      {ghost ? (
        <View style={[s.btn, raised(6)]}>
          <Text style={[s.btnText, { color: C.ink }]}>{label}</Text>
        </View>
      ) : (
        <LinearGradient colors={[C.accent, C.accent2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.9 }} style={[s.btn, s.glow]}>
          <Text style={[s.btnText, { color: C.accentInk }]}>{label}</Text>
        </LinearGradient>
      )}
    </Pressable>
  );
}

export const s = StyleSheet.create({
  ghost: { position: 'absolute', right: -6, top: -22, fontSize: 170, fontWeight: '800', color: 'rgba(255,255,255,0.14)', letterSpacing: -8 },
  pill: { borderRadius: 12, paddingHorizontal: 13, paddingVertical: 7, alignSelf: 'flex-start' },
  pillOnPhoto: { backgroundColor: 'rgba(20,22,27,0.55)' },
  pillText: { color: '#C6CAD4', fontSize: 12, fontWeight: '600' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 15, paddingVertical: 11 },
  chipText: { color: C.muted, fontWeight: '600', fontSize: 15 },
  btn: { borderRadius: 22, paddingVertical: 18, alignItems: 'center' },
  btnText: { fontSize: 17, fontWeight: '700' },
  glow: {
    ...Platform.select({
      ios: { shadowColor: '#EE3F3A', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.6, shadowRadius: 20 },
      android: { elevation: 10 },
      default: { boxShadow: '0 13px 30px -9px rgba(238,63,58,0.72)' } as ViewStyle,
    }),
  },
});
