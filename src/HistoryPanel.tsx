/**
 * "Your nights" on the home screen.
 *
 * Shows the last few plans you were part of and offers to run one again with
 * the same vibe and budget. It does not reuse the old venue list: you are
 * probably somewhere else, places close, and a deck from three weeks ago is
 * worse than a fresh one. Same settings, new search.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PastNight, describeWhen, loadPastNights } from './pastNights';
import { isConfigured } from './backend';
import { C, raised } from './ui';

const MOOD_WORD: Record<string, string> = {
  any: 'Anything',
  eat: 'Food',
  drink: 'Drinks',
  do: 'Something to do',
};

export function HistoryPanel({
  reloadKey,
  hidePlanId,
  onRerun,
}: {
  /** Changing this re-reads the list — bump it when a night finishes. */
  reloadKey?: number;
  /** The plan in progress, which belongs on the screen you are already on. */
  hidePlanId?: string | null;
  onRerun: (mood: string, budget: number) => void;
}) {
  const [nights, setNights] = useState<PastNight[]>([]);

  const load = useCallback(async () => {
    const all = await loadPastNights(8);
    setNights(all.filter((n) => n.planId !== hidePlanId).slice(0, 5));
  }, [hidePlanId]);

  useEffect(() => {
    let alive = true;
    load().catch(() => {
      if (alive) setNights([]);
    });
    return () => {
      alive = false;
    };
  }, [load, reloadKey]);

  // Nothing to show is not worth a panel saying so.
  if (!isConfigured || nights.length === 0) return null;

  return (
    <View style={st.panel}>
      <Text style={st.title}>Your nights</Text>
      {nights.map((n) => (
        <Pressable
          key={n.planId}
          onPress={() => onRerun(n.mood, n.budget)}
          accessibilityRole="button"
          accessibilityLabel={
            `${describeWhen(n.when)}, ${n.people} ${n.people === 1 ? 'person' : 'people'}. ` +
            `${n.winner ? `Picked ${n.winner.name}.` : 'No pick.'} Run it again.`
          }
          style={({ pressed }) => [st.row, pressed && st.pressed]}
        >
          <View style={st.rowText}>
            <Text style={st.when}>{describeWhen(n.when)}</Text>
            <Text style={st.what} numberOfLines={1}>
              {n.winner
                ? `${n.winner.name} · ${n.winner.yes} of ${n.people} in`
                : `${MOOD_WORD[n.mood] ?? n.mood} · no pick`}
            </Text>
          </View>
          <Text style={st.again}>Run it again</Text>
        </Pressable>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  panel: { ...raised(8), borderRadius: 24, padding: 20, gap: 12 },
  title: { color: C.ink, fontSize: 15, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: C.sunk,
  },
  pressed: { opacity: 0.65 },
  rowText: { flex: 1, gap: 2 },
  when: { color: C.ink, fontSize: 14, fontWeight: '600' },
  what: { color: C.muted, fontSize: 12 },
  again: { color: C.accent, fontSize: 13, fontWeight: '700' },
});
