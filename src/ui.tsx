import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { hueOf } from './data';

export const C = {
  bg: '#090D1C',
  bg2: '#10162B',
  card: '#141B33',
  ink: '#F3F6FF',
  muted: '#98A4C4',
  line: 'rgba(255,255,255,0.12)',
  accent: '#FF5470',
  accent2: '#FFB547',
  yes: '#2EE6D6',
  no: '#FF7A8F',
};

/** Photo with generated gradient art underneath. If the photo fails to load, the art stays. */
export function Media({ hue, ini, photo, style }: { hue: number; ini: string; photo?: string; style?: ViewStyle }) {
  const [failed, setFailed] = useState(false);
  return (
    <View style={[{ overflow: 'hidden', backgroundColor: '#0A0E1F' }, style]}>
      <LinearGradient
        colors={[`hsl(${hue}, 92%, 52%)`, `hsl(${(hue + 55) % 360}, 90%, 40%)`, '#0A0E1F']}
        start={{ x: 0, y: 0 }}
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
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: `hsl(${hueOf(name)}, 60%, 45%)`,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: dim ? 0.22 : 1,
      }}
    >
      <Text style={{ color: '#fff', fontWeight: '800', fontSize: size * 0.4 }}>{name[0]}</Text>
    </View>
  );
}

export function Pill({ children, glass }: { children: React.ReactNode; glass?: boolean }) {
  return (
    <View style={[s.pill, glass && { backgroundColor: 'rgba(16,22,43,0.6)' }]}>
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
      style={[s.chip, on && { borderColor: C.accent, backgroundColor: 'rgba(255,84,112,0.16)' }]}
    >
      {left}
      <Text style={[s.chipText, on && { color: C.ink }]}>{label}</Text>
    </Pressable>
  );
}

export function Button({ label, onPress, ghost, disabled }: { label: string; onPress: () => void; ghost?: boolean; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => [{ opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
      {ghost ? (
        <View style={[s.btn, { borderWidth: 1.5, borderColor: C.line }]}>
          <Text style={[s.btnText, { color: C.ink }]}>{label}</Text>
        </View>
      ) : (
        <LinearGradient colors={[C.accent, C.accent2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.btn}>
          <Text style={[s.btnText, { color: '#1B0A10' }]}>{label}</Text>
        </LinearGradient>
      )}
    </Pressable>
  );
}

export const s = StyleSheet.create({
  ghost: { position: 'absolute', right: -6, top: -22, fontSize: 170, fontWeight: '800', color: 'rgba(255,255,255,0.14)', letterSpacing: -8 },
  pill: { borderWidth: 1, borderColor: C.line, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, alignSelf: 'flex-start' },
  pillText: { color: '#D6DDF5', fontSize: 13, fontWeight: '600' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1.5, borderColor: C.line, backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 999, paddingHorizontal: 15, paddingVertical: 9 },
  chipText: { color: C.muted, fontWeight: '600', fontSize: 15 },
  btn: { borderRadius: 16, paddingVertical: 16, alignItems: 'center' },
  btnText: { fontSize: 17, fontWeight: '700' },
});
