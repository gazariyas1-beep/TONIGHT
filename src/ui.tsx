import React, { useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { hueOf } from './data';

/**
 * Black and white glass: a near-black ground, frosted white panels, and a solid
 * white primary action. Colour is left to the venue photographs, which carry the
 * cards. Alert is the one functional colour — an error that looks like everything
 * else is an error nobody reads.
 */
export const C = {
  bg: '#07070A',
  bg2: '#101014',
  card: 'rgba(255,255,255,0.055)',
  solid: '#15151A',
  ink: '#F5F6F8',
  muted: 'rgba(255,255,255,0.56)',
  dim: 'rgba(255,255,255,0.4)',
  line: 'rgba(255,255,255,0.12)',
  edge: 'rgba(255,255,255,0.2)',
  accent: '#FFFFFF',
  accent2: '#FFFFFF',
  yes: '#FFFFFF',
  no: 'rgba(255,255,255,0.55)',
  alert: '#FF7A7A',
};

/** Frosted panel. Blur only pays off over a photo, so flat areas take a plain fill. */
export function Glass({ children, style, intensity = 26 }: { children?: React.ReactNode; style?: ViewStyle; intensity?: number }) {
  if (Platform.OS === 'web') {
    return <View style={[s.glassFlat, { backgroundColor: 'rgba(14,14,18,0.52)' }, style]}>{children}</View>;
  }
  return (
    <BlurView intensity={intensity} tint="dark" style={[s.glassFlat, style]}>
      {children}
    </BlurView>
  );
}

/** Photo with generated gradient art underneath. If the photo fails to load, the art stays. */
export function Media({ hue, ini, photo, style }: { hue: number; ini: string; photo?: string; style?: ViewStyle }) {
  const [failed, setFailed] = useState(false);
  return (
    <View style={[{ overflow: 'hidden', backgroundColor: '#0C0C10' }, style]}>
      <LinearGradient
        colors={[`hsl(${hue}, 88%, 56%)`, `hsl(${(hue + 50) % 360}, 84%, 38%)`, '#140A10']}
        start={{ x: 0.2, y: 0 }}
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
  // Monochrome chrome, so people are told apart by lightness rather than hue.
  const light = 28 + (hueOf(name) % 48);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: `hsl(220, 6%, ${light}%)`,
        borderWidth: 1,
        borderColor: C.line,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: dim ? 0.25 : 1,
      }}
    >
      <Text style={{ color: C.ink, fontWeight: '800', fontSize: size * 0.4 }}>{name[0]}</Text>
    </View>
  );
}

export function Pill({ children, glass }: { children: React.ReactNode; glass?: boolean }) {
  if (glass) {
    return (
      <Glass style={s.pillGlass} intensity={18}>
        <Text style={s.pillText}>{children}</Text>
      </Glass>
    );
  }
  return (
    <View style={s.pill}>
      <Text style={s.pillText}>{children}</Text>
    </View>
  );
}

export function Chip({ label, on, onPress, left }: { label: string; on: boolean; onPress: () => void; left?: React.ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[s.chip, on && { borderColor: C.ink, backgroundColor: C.ink }]}
    >
      {left}
      <Text style={[s.chipText, on && { color: C.bg, fontWeight: '700' }]}>{label}</Text>
    </Pressable>
  );
}

export function Button({ label, onPress, ghost, disabled }: { label: string; onPress: () => void; ghost?: boolean; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => [{ opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
      <View style={[s.btn, ghost ? s.btnGhost : s.btnSolid]}>
        <Text style={[s.btnText, { color: ghost ? C.ink : C.bg }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

export const s = StyleSheet.create({
  glassFlat: { overflow: 'hidden', borderWidth: 1, borderColor: C.edge, borderRadius: 22 },
  ghost: { position: 'absolute', right: -6, top: -22, fontSize: 170, fontWeight: '800', color: 'rgba(255,255,255,0.16)', letterSpacing: -8 },
  pill: { borderWidth: 1, borderColor: C.line, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, alignSelf: 'flex-start' },
  pillGlass: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, alignSelf: 'flex-start', borderColor: C.edge },
  pillText: { color: 'rgba(255,255,255,0.82)', fontSize: 13, fontWeight: '600' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1.5, borderColor: C.line, backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 999, paddingHorizontal: 15, paddingVertical: 9 },
  chipText: { color: C.muted, fontWeight: '600', fontSize: 15 },
  btn: { borderRadius: 16, paddingVertical: 16, alignItems: 'center' },
  btnSolid: { backgroundColor: C.ink },
  btnGhost: { backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1.5, borderColor: C.edge },
  btnText: { fontSize: 17, fontWeight: '700' },
});
