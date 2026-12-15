import React from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { countCoach } from '../sim/engine';
import { space, radius } from '../theme';

function Bar({ t, counts }) {
  const total = counts.total || 1;
  const seg = (n, color) =>
    n > 0 ? <View key={color} style={{ flex: n / total, backgroundColor: color }} /> : null;
  return (
    <View style={[s.bar, { backgroundColor: t.line }]}>
      {seg(counts.free, t.free)}
      {seg(counts.bag, t.bag)}
      {seg(counts.reserved, t.reserved)}
      {seg(counts.taken, t.taken)}
    </View>
  );
}

/** Waagerechtes Band aller Wagen. Antippen waehlt den Wagen fuer die Minimap. */
export default function CoachStrip({ t, coaches, train, selectedId, recommendedId, onSelect }) {
  const ref = React.useRef(null);
  const scrolled = React.useRef(null);
  // Zum empfohlenen Wagen scrollen, damit er ohne Wischen sichtbar ist.
  React.useEffect(() => {
    if (!recommendedId || scrolled.current === recommendedId || !ref.current) return;
    let x = 0;
    for (let i = 0; i < coaches.length; i += 1) {
      if (coaches[i].id === recommendedId) break;
      x += (coaches[i].kind === 'locomotive' ? 58 : 104) + 7;
    }
    scrolled.current = recommendedId;
    const id = setTimeout(() => ref.current && ref.current.scrollTo({ x: Math.max(0, x - 24), animated: false }), 50);
    return () => clearTimeout(id);
  }, [recommendedId, coaches]);
  return (
    <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
      {coaches.map((coach) => {
        if (coach.kind === 'locomotive') {
          return (
            <View key={coach.id} style={[s.loco, { backgroundColor: t.surface, borderColor: t.line }]}>
              <Text style={[s.locoText, { color: t.muted }]}>Triebkopf</Text>
            </View>
          );
        }
        const selected = coach.id === selectedId;
        const recommended = coach.id === recommendedId;
        const counts = countCoach(train, coach.id);
        const seating = coach.kind === 'seating';
        return (
          <Pressable
            key={coach.id}
            onPress={() => onSelect(coach.id)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={
              seating
                ? `Wagen ${coach.number || ''}, Sektor ${coach.sector || 'unbekannt'}, ${coach.label}, ${counts.free} Plätze frei`
                : `Wagen ${coach.number || ''}, ${coach.label}`
            }
            style={[
              s.card,
              { backgroundColor: t.raised, borderColor: selected ? t.ink : t.line },
              selected && { borderWidth: 2 },
            ]}
          >
            {recommended ? (
              <View style={[s.badge, { backgroundColor: t.accent }]}>
                <Text style={[s.badgeText, { color: t.onAccent }]}>Empfohlen</Text>
              </View>
            ) : null}
            <Text style={[s.nr, { color: t.ink }]}>{coach.number || '–'}</Text>
            <Text style={[s.meta, { color: t.muted }]} numberOfLines={1}>
              {coach.sector ? `Sektor ${coach.sector}` : 'Sektor –'}
            </Text>
            <Text style={[s.meta, { color: t.muted }]} numberOfLines={2}>
              {coach.label}
            </Text>
            {seating ? (
              <>
                <Text style={[s.free, { color: t.ink }]}>
                  {counts.free}
                  <Text style={[s.freeUnit, { color: t.muted }]}> frei</Text>
                </Text>
                <Bar t={t} counts={counts} />
              </>
            ) : (
              <Text style={[s.wr, { color: t.ink }]}>WR</Text>
            )}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  row: { paddingVertical: space.md, gap: 7 },
  card: { width: 104, borderWidth: 1.5, borderRadius: radius.md, padding: space.md, paddingTop: space.sm },
  loco: {
    width: 58,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locoText: { fontSize: 11, fontWeight: '600' },
  badge: {
    position: 'absolute',
    top: -9,
    left: space.sm,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 3,
    zIndex: 1,
  },
  badgeText: { fontSize: 10, fontWeight: '700' },
  nr: { fontSize: 21, fontWeight: '700', lineHeight: 24 },
  meta: { fontSize: 11.5, fontWeight: '600', lineHeight: 15 },
  free: { fontSize: 25, fontWeight: '700', marginTop: space.sm },
  freeUnit: { fontSize: 11.5, fontWeight: '500' },
  wr: { fontSize: 16, fontWeight: '700', marginTop: space.md },
  bar: { height: 5, borderRadius: 3, marginTop: space.sm, flexDirection: 'row', overflow: 'hidden' },
});
