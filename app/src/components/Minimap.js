import React from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SEAT, SEAT_NAME, SEAT_GLYPH } from '../sim/engine';
import { space, radius } from '../theme';

const SEAT_SIZE = 40;
const GAP = 5;

function seatColors(t, state) {
  if (state === SEAT.FREE) return { bg: t.free, fg: t.onSeat };
  if (state === SEAT.TAKEN) return { bg: t.taken, fg: t.onSeat };
  if (state === SEAT.BAG) return { bg: t.bag, fg: t.onBag };
  return { bg: t.reserved, fg: t.onSeat };
}

export function Legend({ t }) {
  const items = [
    [SEAT.FREE, 'frei'],
    [SEAT.TAKEN, 'besetzt'],
    [SEAT.BAG, 'Gegenstand'],
    [SEAT.RESERVED, 'reserviert'],
  ];
  return (
    <View style={s.legend}>
      {items.map(([state, label]) => {
        const c = seatColors(t, state);
        return (
          <View key={label} style={s.legendItem}>
            <View style={[s.swatch, { backgroundColor: c.bg }]}>
              <Text style={[s.swatchText, { color: c.fg }]}>{SEAT_GLYPH[state]}</Text>
            </View>
            <Text style={[s.legendText, { color: t.muted }]}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

/**
 * Sitzplan eines Wagens. Der Gang sitzt nach der zweiten Spalte, dazwischen
 * steht die Reihennummer.
 */
export default function Minimap({ t, coach, entry, deck, onDeck, onSeatPress }) {
  if (!coach || coach.kind !== 'seating' || !entry) {
    return (
      <View style={[s.plan, { backgroundColor: t.surface }]}>
        <Text style={[s.emptyTitle, { color: t.ink }]}>
          {coach && coach.kind === 'restaurant' ? 'Speisewagen' : 'Kein Sitzplan'}
        </Text>
        <Text style={[s.emptyBody, { color: t.muted }]}>
          Keine nummerierten Sitzplätze, deshalb keine Belegung.
        </Text>
      </View>
    );
  }

  const seats = deck === 'lower' ? entry.lower : entry.upper;
  const [rows, cols] = deck === 'lower' ? entry.layout.lower : entry.layout.upper;

  const counts = seats.reduce(
    (acc, v) => {
      acc[v] += 1;
      return acc;
    },
    [0, 0, 0, 0],
  );

  return (
    <View style={[s.plan, { backgroundColor: t.surface }]}>
      <View style={s.head}>
        <Text style={[s.end, { color: t.muted }]}>← Einstieg</Text>
        <View style={[s.seg, { borderColor: t.line, backgroundColor: t.raised }]}>
          {[
            ['upper', 'Oberdeck'],
            ['lower', 'Unterdeck'],
          ].map(([key, label]) => {
            const on = deck === key;
            return (
              <Pressable
                key={key}
                onPress={() => onDeck(key)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[s.segBtn, on && { backgroundColor: t.ink }]}
              >
                <Text style={[s.segText, { color: on ? t.bg : t.muted }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[s.end, { color: t.muted }]}>Einstieg →</Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View>
          {Array.from({ length: rows }).map((_, r) => (
            <View key={r} style={s.row}>
              {Array.from({ length: cols }).map((__, p) => {
                const index = r * cols + p;
                const state = seats[index];
                const c = seatColors(t, state);
                const number = (r + 1) * 10 + (p + 1);
                const cell = (
                  <Pressable
                    key={`s${p}`}
                    onPress={() => onSeatPress && onSeatPress(index)}
                    accessibilityRole="button"
                    accessibilityLabel={`Sitz ${number}, ${SEAT_NAME[state]}`}
                    style={[s.seat, { backgroundColor: c.bg }]}
                  >
                    <Text style={[s.seatText, { color: c.fg }]}>{SEAT_GLYPH[state]}</Text>
                  </Pressable>
                );
                if (p === 2) {
                  return (
                    <React.Fragment key={`g${p}`}>
                      <View style={s.aisle}>
                        <Text style={[s.aisleText, { color: t.muted }]}>{r + 1}</Text>
                      </View>
                      {cell}
                    </React.Fragment>
                  );
                }
                return cell;
              })}
            </View>
          ))}
        </View>
      </ScrollView>

      <Text style={[s.foot, { color: t.muted }]}>
        {counts[SEAT.FREE]} frei · {counts[SEAT.BAG]} Gegenstand · {counts[SEAT.RESERVED]} reserviert ·{' '}
        {counts[SEAT.TAKEN]} besetzt
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  plan: { borderRadius: radius.lg, padding: space.md },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space.md,
    flexWrap: 'wrap',
    gap: space.sm,
  },
  end: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.7 },
  seg: { flexDirection: 'row', borderWidth: 1.5, borderRadius: radius.sm, overflow: 'hidden' },
  segBtn: { minHeight: 36, paddingHorizontal: space.md, justifyContent: 'center' },
  segText: { fontSize: 13, fontWeight: '700' },
  row: { flexDirection: 'row', marginBottom: GAP, justifyContent: 'center' },
  seat: {
    width: SEAT_SIZE,
    height: SEAT_SIZE,
    borderRadius: radius.sm,
    marginRight: GAP,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seatText: { fontSize: 12, fontWeight: '700' },
  aisle: { width: 26, height: SEAT_SIZE, marginRight: GAP, alignItems: 'center', justifyContent: 'center' },
  aisleText: { fontSize: 11, fontWeight: '600' },
  foot: { fontSize: 12.5, textAlign: 'center', marginTop: space.md },
  emptyTitle: { fontSize: 20, fontWeight: '700', textAlign: 'center', marginVertical: space.xl },
  emptyBody: { fontSize: 14, textAlign: 'center', marginBottom: space.xl },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg, marginBottom: space.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 20, height: 20, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  swatchText: { fontSize: 11, fontWeight: '700' },
  legendText: { fontSize: 13 },
});
