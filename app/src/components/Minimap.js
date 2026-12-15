import React from 'react';
import { View, Text, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { SEAT, SEAT_NAME, SEAT_GLYPH } from '../sim/engine';
import { getPlan, PLAN_SOURCE } from '../data/seatmaps';
import { space, radius } from '../theme';
import { Bike, Wheelchair, Pram, Cutlery, Luggage, Tag } from './Icons';

export function seatColors(t, state) {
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

/** Echte Sitznummer eines Sitzes im Belegungs-Array. */
export function seatLabel(entry, deck, index) {
  const plan = entry && entry.layout && entry.layout.planKey ? getPlan(entry.layout.planKey) : null;
  if (plan) {
    const d = deck === 'lower' || !plan.upper ? plan.lower : plan.upper;
    const seat = d.seats[index];
    if (seat) return seat.n;
  }
  return String(index + 1);
}

/** Alte Hilfsfunktion, bleibt fuer Aufrufer ohne Plan. */
export function seatNumber(index) {
  return index + 1;
}

function serviceIcon(k, color) {
  switch (k) {
    case 'BICYCLE_LOW': return <Bike size={15} color={color} />;
    case 'WHEELCHAIR': return <Wheelchair size={14} color={color} />;
    case 'MULTI_FUNCTION': return <Tag text="MZ" color={color} size={8} />;
    case 'SILENCE': return <Tag text="Ruhe" color={color} size={7.5} />;
    case 'BUSINESS': return <Tag text="Biz" color={color} size={8} />;
    case 'PRAM': return <Pram size={14} color={color} />;
    case 'BISTRO':
    case 'RESTAURANT': return <Cutlery size={13} color={color} />;
    default: return null;
  }
}

const inset = (u) => ({ margin: Math.max(1.5, u * 0.07) });

const BACKREST = {
  0: { borderTopWidth: 5 },
  180: { borderBottomWidth: 5 },
  90: { borderLeftWidth: 5 },
  270: { borderRightWidth: 5 },
};

/**
 * Wagenplan von oben, hochkant: oben ist das Wagenende mit x = 0.
 * Anordnung, Sitznummern, Tische, Tueren, Treppen, WC und Gepaeck stammen
 * aus dem Wagenplan der SBB-Sitzplatzreservation.
 */
export default function Minimap({ t, coach, entry, deck, onDeck, onSeatPress, selectedIndex }) {
  const { width } = useWindowDimensions();
  const plan = entry && entry.layout && entry.layout.planKey ? getPlan(entry.layout.planKey) : null;
  const single = !!plan && !plan.upper;
  React.useEffect(() => {
    if (single && deck !== 'lower' && onDeck) onDeck('lower');
  }, [single, deck, onDeck]);

  if (!coach || coach.kind !== 'seating' || !entry || !plan) {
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

  const useLower = single || deck === 'lower';
  const d = useLower ? plan.lower : plan.upper;
  const seats = useLower ? entry.lower : entry.upper;
  const u = Math.max(22, Math.min(32, Math.floor((Math.min(width, 520) - 84) / d.h)));
  const W = d.h * u;
  const H = d.w * u;

  // Raster (x entlang, y quer) -> Bildschirm (left = y, top = x)
  const box = (x, y, w, h) => ({ position: 'absolute', left: y * u, top: x * u, width: h * u, height: w * u });

  const counts = seats.reduce(
    (acc, v) => {
      acc[v] += 1;
      return acc;
    },
    [0, 0, 0, 0],
  );

  const areas = d.areas.map((a, i) => {
    const key = `a${i}`;
    switch (a.k) {
      case 'TABLE':
        return <View key={key} style={[box(a.x, a.y, a.w, a.h), inset(u), { backgroundColor: t.line, borderRadius: 3 }]} />;
      case 'TABLE_RESTAURANT':
        return <View key={key} style={[box(a.x, a.y, a.w, a.h), inset(u), { backgroundColor: t.line, borderRadius: 6 }]} />;
      case 'TOILET_AREA':
      case 'TOILET_WHEELCHAIR_AREA':
        return (
          <View key={key} style={[box(a.x, a.y, a.w, a.h), s.room, { borderColor: t.muted, backgroundColor: t.raised }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
              {a.k === 'TOILET_WHEELCHAIR_AREA' ? <Wheelchair size={11} color={t.muted} /> : null}
              <Text style={[s.roomText, { color: t.muted }]}>WC</Text>
            </View>
          </View>
        );
      case 'LUGGAGE_AREA':
        return (
          <View key={key} style={[box(a.x, a.y, a.w, a.h), s.room, { borderColor: t.line, backgroundColor: t.raised }]}>
            <Luggage size={14} color={t.muted} />
          </View>
        );
      case 'STAIR_AREA':
        return (
          <View key={key} style={[box(a.x, a.y, a.w, a.h), s.room, { borderColor: t.line, backgroundColor: t.surface }]}>
            <Text style={[s.roomText, { color: t.muted }]}>Treppe</Text>
          </View>
        );
      case 'PLAYGROUND_AREA':
        return (
          <View key={key} style={[box(a.x, a.y, a.w, a.h), s.room, { borderColor: t.accent, backgroundColor: t.raised }]}>
            <Text style={[s.roomText, { color: t.ink }]}>Spielplatz</Text>
          </View>
        );
      case 'DRIVER_AREA': {
        const atTop = a.x === 0;
        return (
          <View
            key={key}
            style={[
              box(a.x, a.y, a.w, a.h),
              s.room,
              { borderColor: t.muted, backgroundColor: t.surface },
              atTop
                ? { borderTopLeftRadius: W / 2, borderTopRightRadius: W / 2 }
                : { borderBottomLeftRadius: W / 2, borderBottomRightRadius: W / 2 },
            ]}
          >
            <Text style={[s.roomText, { color: t.muted }]}>Führerstand</Text>
          </View>
        );
      }
      case 'ENTRY_EXIT': {
        const left = a.y === 0;
        return (
          <View
            key={key}
            style={{
              position: 'absolute',
              top: a.x * u,
              height: a.w * u,
              width: 7,
              left: left ? -5 : undefined,
              right: left ? undefined : -5,
              backgroundColor: t.accent,
              borderRadius: 3,
            }}
          />
        );
      }
      case 'COMPARTMENT_PASSAGE':
      case 'COMPARTMENT_PASSAGE_HIGH':
      case 'COACH_PASSAGE':
        return (
          <React.Fragment key={key}>
            <View style={[s.wall, { top: a.x * u + u / 2 - 1, left: 0, width: 3.5 * u, backgroundColor: t.muted }]} />
            <View style={[s.wall, { top: a.x * u + u / 2 - 1, left: 6.5 * u, width: 3.5 * u, backgroundColor: t.muted }]} />
          </React.Fragment>
        );
      case 'COACH_WALL_NO_PASSAGE':
        return <View key={key} style={[s.wall, { top: a.x * u + u / 2 - 1, left: 0, width: W, backgroundColor: t.muted }]} />;
      case 'COMPARTMENT_WALL':
        return <View key={key} style={[s.wall, { top: a.x * u + u / 2 - 1, left: a.y * u, width: a.h * u, backgroundColor: t.muted }]} />;
      default:
        return null;
    }
  });

  const bikes = d.bikes.map((b, i) => (
    <View key={`b${i}`} style={[box(b.x, b.y, 2, 2), inset(u), s.bike, { borderColor: t.line, backgroundColor: t.raised }]}>
      <Bike size={15} color={t.muted} />
    </View>
  ));

  const services = d.services
    .filter((sv) => serviceIcon(sv.k, t.muted))
    .map((sv, i) => (
      <View key={`s${i}`} style={[box(sv.x, sv.y, 2, 2), s.service]} pointerEvents="none">
        {serviceIcon(sv.k, t.muted)}
      </View>
    ));

  const seatViews = d.seats.map((p, i) => {
    const state = seats[i];
    const c = seatColors(t, state);
    const on = selectedIndex === i;
    return (
      <Pressable
        key={`p${p.n}`}
        onPress={() => onSeatPress && onSeatPress(i)}
        accessibilityRole="button"
        accessibilityLabel={`Sitz ${p.n}, ${SEAT_NAME[state]}`}
        style={[
          box(p.x, p.y, 2, 2),
          inset(u),
          s.seat,
          { backgroundColor: c.bg, borderColor: on ? t.ink : 'rgba(0,0,0,0.32)' },
          BACKREST[p.r] || null,
          on && { borderWidth: 2.5 },
        ]}
      >
        <Text style={[s.seatNo, { color: c.fg, fontSize: u < 26 ? 10 : 12 }]}>{p.n}</Text>
        {state !== SEAT.FREE ? (
          <Text style={[s.seatGlyph, { color: c.fg }]} accessible={false}>{SEAT_GLYPH[state]}</Text>
        ) : null}
      </Pressable>
    );
  });

  return (
    <View style={[s.plan, { backgroundColor: t.surface }]}>
      <View style={s.head}>
        {single ? (
          <Text style={[s.end, { color: t.muted }]}>Einstöckig</Text>
        ) : (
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
        )}
        <Text style={[s.end, { color: t.muted }]}>Ansicht von oben</Text>
      </View>

      <View style={{ alignItems: 'center' }}>
        <View style={[s.body, { width: W + 16, borderColor: t.muted, backgroundColor: t.bg }]}>
          <View style={{ width: W, height: H }}>
            {areas}
            {bikes}
            {seatViews}
            {services}
          </View>
        </View>
      </View>

      <Text style={[s.source, { color: t.muted }]}>
        {PLAN_SOURCE} · {plan.famLabel} · Typ {plan.name}{coach.planExact === false ? ' · ähnlicher Zugtyp' : ''}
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
  end: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  seg: { flexDirection: 'row', borderWidth: 1.5, borderRadius: radius.sm, overflow: 'hidden' },
  segBtn: { minHeight: 36, paddingHorizontal: space.md, justifyContent: 'center' },
  segText: { fontSize: 13, fontWeight: '700' },
  body: { borderWidth: 2, borderRadius: 18, paddingHorizontal: 8, paddingVertical: 10 },
  seat: { borderRadius: 6, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  seatNo: { fontWeight: '800' },
  seatGlyph: { position: 'absolute', top: 1, right: 3, fontSize: 8, fontWeight: '800', opacity: 0.9 },
  room: { borderWidth: 1, borderRadius: 6, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  roomText: { fontSize: 10, fontWeight: '700', textAlign: 'center' },
  roomIcon: { fontSize: 13 },
  bike: { borderWidth: 1, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  service: { alignItems: 'center', justifyContent: 'center' },
  serviceText: { fontSize: 13, fontWeight: '800' },
  wall: { position: 'absolute', height: 2, borderRadius: 1 },
  foot: { fontSize: 12.5, textAlign: 'center', marginTop: space.md },
  source: { fontSize: 10.5, textAlign: 'center', marginTop: 4 },
  emptyTitle: { fontSize: 20, fontWeight: '700', textAlign: 'center', marginVertical: space.xl },
  emptyBody: { fontSize: 14, textAlign: 'center', marginBottom: space.xl },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg, marginBottom: space.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 20, height: 20, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  swatchText: { fontSize: 11, fontWeight: '700' },
  legendText: { fontSize: 13 },
});
