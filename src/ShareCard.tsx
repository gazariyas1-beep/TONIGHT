import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { KIND_LABEL, PRICE, Venue } from './data';
import { C, Media } from './ui';
import { photoUrl } from './places';

/**
 * The result as a picture, sized for a story. Rendered off screen and captured,
 * so it never has to fit the phone's layout — which is why the type can be this
 * large and the padding this generous.
 */
export const CARD_W = 1080;
export const CARD_H = 1920;

export function ShareCard({ venue, yes, of, time }: { venue: Venue; yes: number; of: number; time: string }) {
  const everyone = yes === of;
  return (
    <View style={st.card}>
      <Media hue={venue.hue} ini={venue.ini} photo={photoUrl(venue, 1400)} style={st.photo} />
      <LinearGradient
        colors={['rgba(26,28,34,0.35)', 'rgba(26,28,34,0)', 'rgba(26,28,34,0.8)', C.bg]}
        locations={[0, 0.25, 0.52, 0.66]}
        style={st.photo}
      />

      <View style={st.body}>
        <View style={st.badge}>
          <Text style={st.badgeText}>{everyone ? 'EVERYONE IS IN' : `${yes} OF ${of} ARE IN`}</Text>
        </View>

        <Text style={st.kicker}>Tonight we're going to</Text>
        <Text style={st.name}>{venue.name}</Text>
        <Text style={st.line}>{venue.line}</Text>

        <View style={st.facts}>
          <Text style={st.fact}>{time}</Text>
          <Text style={st.dot}>·</Text>
          <Text style={st.fact}>{PRICE[venue.price]}</Text>
          <Text style={st.dot}>·</Text>
          <Text style={st.fact}>{`${venue.dist} mi`}</Text>
          <Text style={st.dot}>·</Text>
          <Text style={st.fact}>{KIND_LABEL[venue.kind]}</Text>
        </View>

        <View style={st.rule} />

        <View style={st.footer}>
          <View style={st.mark}>
            <View style={st.markBack} />
            <LinearGradient colors={[C.accent, C.accent2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={st.markFront} />
          </View>
          <Text style={st.wordmark}>
            Tonight's <Text style={{ color: C.muted }}>Plan</Text>
          </Text>
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  card: { width: CARD_W, height: CARD_H, backgroundColor: C.bg, overflow: 'hidden' },
  photo: { position: 'absolute', left: 0, right: 0, top: 0, height: '62%' },
  body: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 96, paddingBottom: 120 },
  badge: { alignSelf: 'flex-start', borderRadius: 48, paddingHorizontal: 40, paddingVertical: 20, backgroundColor: 'rgba(255,122,92,0.16)', borderWidth: 3, borderColor: C.accent, marginBottom: 46 },
  badgeText: { color: C.accent, fontSize: 36, fontWeight: '800', letterSpacing: 4 },
  kicker: { color: C.muted, fontSize: 42, fontWeight: '600', marginBottom: 14 },
  name: { color: C.ink, fontSize: 124, fontWeight: '800', letterSpacing: -4, lineHeight: 126 },
  line: { color: C.muted, fontSize: 40, marginTop: 24, lineHeight: 52 },
  facts: { flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 40 },
  fact: { color: C.ink, fontSize: 38, fontWeight: '700' },
  dot: { color: C.muted, fontSize: 38 },
  rule: { height: 2, backgroundColor: 'rgba(255,255,255,0.1)', marginTop: 64 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 28, marginTop: 44 },
  mark: { width: 92, height: 92 },
  markBack: { position: 'absolute', left: 0, top: 14, width: 56, height: 74, borderRadius: 16, backgroundColor: '#6B7080', transform: [{ rotate: '-18deg' }] },
  markFront: { position: 'absolute', right: 2, top: 4, width: 62, height: 84, borderRadius: 18, transform: [{ rotate: '8deg' }] },
  wordmark: { color: C.ink, fontSize: 46, fontWeight: '800', letterSpacing: -1.4 },
});
