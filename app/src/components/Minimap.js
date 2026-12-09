import React from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SEAT, SEAT_NAME, SEAT_GLYPH } from '../sim/engine';
import { space, radius } from '../theme';

const SEAT_SIZE = 44;
const GAP = 4;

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

/** Sitznummer im Stil der SBB: Reihe * 10 + Platz (Platz 1 und 4 am Fenster). */
export function seatNumber(index, cols) {
  const r = Math.floor(index / cols);
  const p = index % cols;
  return (r + 1) * 10 + (p + 1);
}

const OFFER_LABEL = {
  bicycle: '🚲 Velo',
  stroller: '👶 Kinderwagen',
  wheelchair: '♿ Rollstuhl',
};

function Door({ t, side }) {
  return (
    <View style={[s.door, side === 'left' ? { left: -4 } : { right: -4 }, { backgroundColor: t.accent }]} />
  );
}

function Fixture({ t, label, flex = 1, tone }) {
  return (
    <View style={[s.fixture, { flex, backgroundColor: tone || t.raised, borderColor: t.line }]}>
      <Text style={[s.fixtureText, { color: t.muted }]} numberOfLines={2}>{label}</Text>
    </View>
  );
}

/** Ein Wagenende: Tueren, Treppe, Gepaeck, WC oder Mehrzweckzone, je nach Deck. */
function CoachEnd({ t, deck, position, coach }) {
  const offers = (coach.offers || []).filter((o) => OFFER_LABEL[o]);
  if (deck === 'upper') {
    return (
      <View style={s.endRow}>
        <Fixture t={t} label="Gepäck" />
        <Fixture t={t} label={position === 'top' ? 'Treppe ↓' : 'Treppe ↓'} flex={1.3} />
        <Fixture t={t} label="Gepäck" />
      </View>
    );
  }
  if (position === 'top') {
    return (
      <View>
        <View style={[s.endRow, { position: 'relative' }]}>
          <Door t={t} side="left" />
          <Fixture t={t} label="Einstieg · Treppe ↑" flex={3} />
          <Door t={t} side="right" />
        </View>
        {offers.length || coach.family ? (
          <View style={s.endRow}>
            <Fixture
              t={t}
              flex={3}
              label={[coach.family ? '🧸 Familienbereich' : null].concat(offers.map((o) => OFFER_LABEL[o])).filter(Boolean).join(' · ')}
            />
          </View>
        ) : null}
      </View>
    );
  }
  return (
    <View style={[s.endRow, { position: 'relative' }]}>
      <Door t={t} side="left" />
      <Fixture t={t} label="WC" />
      <Fixture t={t} label="Einstieg · Treppe ↑" flex={2} />
      <Door t={t} side="right" />
    </View>
  );
}

/**
 * Wagenplan von oben, so wie man ihn aus Reservationssystemen kennt:
 * Vis-a-vis-Gruppen mit Tisch am Fenster, Gang in der Mitte, Tueren, Treppen,
 * Gepaeckablagen und WC. Die Anordnung ist nachgezeichnet, die offene
 * Schnittstelle liefert keine echten Sitzplaene.
 */
export default function Minimap({ t, coach, entry, deck, onDeck, onSeatPress, selectedIndex }) {
  if (!coach || coach.kind !== 'seating' || !entry) {
    return (
      <View style={[s.plan, { backgroundColor: t.surface }]}>
        <Text style={[s.emptyTitle, { color: t.ink }]}>
          {coach && coach.kind === 'restaurant' ? 'Speisewagen' : coach && coach.kind === 'baggage' ? 'Gepäckwagen' : 'Kein Sitzplan'}
        </Text>
        <Text style={[s.emptyBody, { color: t.muted }]}>
          Keine nummerierten Sitzplätze, deshalb keine Belegung.
        </Text>
      </View>
    );
  }

  const seats = deck === 'lower' ? entry.lower : entry.upper;
  const [rows, cols] = deck === 'lower' ? entry.layout.lower : entry.layout.upper;
  const leftCols = cols === 3 ? 1 : 2;

  const counts = seats.reduce(
    (acc, v) => {
      acc[v] += 1;
      return acc;
    },
    [0, 0, 0, 0],
  );

  const renderSeat = (index, facing) => {
    const state = seats[index];
    const c = seatColors(t, state);
    const number = seatNumber(index, cols);
    const on = selectedIndex === index;
    return (
      <Pressable
        key={`s${index}`}
        onPress={() => onSeatPress && onSeatPress(index)}
        accessibilityRole="button"
        accessibilityLabel={`Sitz ${number}, ${SEAT_NAME[state]}`}
        style={[
          s.seat,
          { backgroundColor: c.bg },
          facing === 'down' ? s.backTop : s.backBottom,
          { borderColor: on ? t.ink : 'rgba(0,0,0,0.28)' },
          on && s.seatOn,
        ]}
      >
        <Text style={[s.seatNo, { color: c.fg }]}>{number}</Text>
        <Text style={[s.seatGlyph, { color: c.fg }]}>{SEAT_GLYPH[state]}</Text>
      </Pressable>
    );
  };

  const renderRow = (r, facing) => {
    const left = [];
    const right = [];
    for (let p = 0; p < cols; p += 1) {
      const cell = renderSeat(r * cols + p, facing);
      if (p < leftCols) left.push(cell);
      else right.push(cell);
    }
    return (
      <View key={`r${r}`} style={s.seatRow}>
        <View style={s.side}>{left}</View>
        <View style={s.aisle}>
          <Text style={[s.aisleText, { color: t.muted }]}>{r + 1}</Text>
        </View>
        <View style={s.side}>{right}</View>
      </View>
    );
  };

  // Je zwei Reihen bilden eine Vis-a-vis-Gruppe mit Tisch am Fenster.
  const bays = [];
  for (let r = 0; r < rows; r += 2) {
    bays.push(
      <View key={`b${r}`} style={[s.bay, { borderColor: t.line }]}>
        {renderRow(r, 'down')}
        {r + 1 < rows ? (
          <View style={s.tableRow}>
            <View style={s.side}>
              <View style={[s.table, { backgroundColor: t.line, width: leftCols * (SEAT_SIZE + GAP) - GAP }]} />
            </View>
            <View style={s.aisle} />
            <View style={s.side}>
              <View style={[s.table, { backgroundColor: t.line, width: (cols - leftCols) * (SEAT_SIZE + GAP) - GAP }]} />
            </View>
          </View>
        ) : null}
        {r + 1 < rows ? renderRow(r + 1, 'up') : null}
      </View>,
    );
  }

  return (
    <View style={[s.plan, { backgroundColor: t.surface }]}>
      <View style={s.head}>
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
        <Text style={[s.end, { color: t.muted }]}>
          {coach.number ? `Wagen ${coach.number}` : ''}{coach.sector ? ` · Sektor ${coach.sector}` : ''}
        </Text>
      </View>

      <View style={{ alignItems: 'center' }}>
        <Text style={[s.dir, { color: t.muted }]}>▲ Richtung Zugspitze</Text>
        <View style={[s.body, { borderColor: t.muted, backgroundColor: t.bg }]}>
          <View style={[s.window, s.windowLeft, { backgroundColor: t.line }]} />
          <View style={[s.window, s.windowRight, { backgroundColor: t.line }]} />
          <CoachEnd t={t} deck={deck} position="top" coach={coach} />
          {bays}
          <CoachEnd t={t} deck={deck} position="bottom" coach={coach} />
        </View>
      </View>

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
  dir: { fontSize: 11, fontWeight: '700', marginBottom: 6, letterSpacing: 0.4 },
  body: {
    borderWidth: 2.5,
    borderRadius: 26,
    paddingHorizontal: 12,
    paddingVertical: 10,
    position: 'relative',
  },
  window: { position: 'absolute', top: 70, bottom: 70, width: 3, borderRadius: 2 },
  windowLeft: { left: 3 },
  windowRight: { right: 3 },
  endRow: { flexDirection: 'row', gap: 6, marginVertical: 6 },
  fixture: {
    minHeight: 34,
    borderWidth: 1,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  fixtureText: { fontSize: 10.5, fontWeight: '700', textAlign: 'center' },
  door: { position: 'absolute', top: 6, bottom: 6, width: 6, borderRadius: 3, zIndex: 2 },
  bay: { borderTopWidth: 1, paddingVertical: 5 },
  seatRow: { flexDirection: 'row', alignItems: 'center' },
  tableRow: { flexDirection: 'row', alignItems: 'center', height: 12 },
  table: { height: 8, borderRadius: 3 },
  side: { flexDirection: 'row', gap: GAP },
  seat: {
    width: SEAT_SIZE,
    height: SEAT_SIZE,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 0,
  },
  backTop: { borderTopWidth: 6 },
  backBottom: { borderBottomWidth: 6 },
  seatOn: { transform: [{ scale: 1.08 }] },
  seatNo: { fontSize: 11, fontWeight: '800' },
  seatGlyph: { fontSize: 10, fontWeight: '700', marginTop: -1 },
  aisle: { width: 30, alignItems: 'center', justifyContent: 'center' },
  aisleText: { fontSize: 10, fontWeight: '600' },
  foot: { fontSize: 12.5, textAlign: 'center', marginTop: space.md },
  emptyTitle: { fontSize: 20, fontWeight: '700', textAlign: 'center', marginVertical: space.xl },
  emptyBody: { fontSize: 14, textAlign: 'center', marginBottom: space.xl },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg, marginBottom: space.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 20, height: 20, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  swatchText: { fontSize: 11, fontWeight: '700' },
  legendText: { fontSize: 13 },
});
