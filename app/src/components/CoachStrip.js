import React from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { countCoach } from '../sim/engine';
import { space, radius } from '../theme';
import { Bike, Wheelchair, Pram, Cutlery, Tag } from './Icons';

const CAR = 62; // Breite eines Wagens
const GAP = 3; // Kupplung zwischen zwei Wagen
const UNIT_GAP = 12; // Abstand zwischen zwei Zugteilen ohne Durchgang

/** Reihenfolge wie am Perron: Sektor A links. */
export function platformOrder(coaches) {
  const withSector = coaches.filter((c) => c.sector);
  if (withSector.length < 2) return { list: coaches, reversed: false };
  const first = withSector[0].sector;
  const last = withSector[withSector.length - 1].sector;
  if (first > last) return { list: coaches.slice().reverse(), reversed: true };
  return { list: coaches, reversed: false };
}

function gapAfter(list, i) {
  const a = list[i];
  const b = list[i + 1];
  if (!b) return 0;
  const split = (a.noPassageBehind && b.noPassageAhead) || (a.noPassageAhead && b.noPassageBehind);
  return split ? UNIT_GAP : GAP;
}

function OfferIcons({ coach, color }) {
  const o = coach.offers || [];
  const items = [];
  if (o.some((x) => /bicycle/i.test(x))) items.push(<Bike key="b" size={14} color={color} />);
  if (o.indexOf('wheelchair') > -1) items.push(<Wheelchair key="w" size={12} color={color} />);
  if (o.indexOf('stroller') > -1 || coach.family) items.push(<Pram key="p" size={13} color={color} />);
  if (o.indexOf('business') > -1) items.push(<Tag key="z" text="Biz" color={color} size={8} />);
  return <View style={s.offers}>{items.slice(0, 3)}</View>;
}

/**
 * Zugformation wie der Wagenstandsanzeiger am Perron: Sektorleiste oben,
 * darunter die Wagen als Silhouetten. Antippen waehlt den Wagen fuer den Sitzplan.
 */
export default function CoachStrip({ t, coaches, train, selectedId, recommendedId, onSelect, platform }) {
  const ref = React.useRef(null);
  const scrolled = React.useRef(null);
  const { list, reversed } = platformOrder(coaches);

  const widthOf = (c) => (c.kind === 'locomotive' ? 46 : CAR);
  const xs = [];
  let x = 0;
  list.forEach((c, i) => {
    xs.push(x);
    x += widthOf(c) + gapAfter(list, i);
  });
  const total = x;

  // Zum empfohlenen Wagen scrollen, sobald der Inhalt ausgelegt ist.
  const recIndex = list.findIndex((c) => c.id === recommendedId);
  const recX = recIndex >= 0 ? xs[recIndex] : 0;
  const scrollToRec = React.useCallback(() => {
    if (recIndex < 0 || !ref.current || scrolled.current === recommendedId) return;
    scrolled.current = recommendedId;
    ref.current.scrollTo({ x: Math.max(0, recX - 110), animated: false });
  }, [recIndex, recX, recommendedId]);
  React.useEffect(() => {
    const id = setTimeout(scrollToRec, 250);
    return () => clearTimeout(id);
  }, [scrollToRec]);

  // Sektoren: zusammenhaengende Wagen mit gleichem Buchstaben
  const sectors = [];
  list.forEach((c, i) => {
    const key = c.sector || '';
    const last = sectors[sectors.length - 1];
    const right = xs[i] + widthOf(c);
    if (last && last.key === key) last.right = right;
    else sectors.push({ key, left: xs[i], right });
  });

  const front = reversed ? 'right' : 'left';
  const hasSectors = coaches.some((c) => c.sector);

  return (
    <View>
      <View style={s.headRow}>
        <Text style={[s.headText, { color: t.muted }]}>
          {platform ? `Gleis ${platform}` : ''}{hasSectors ? `${platform ? ' · ' : ''}Sektoren wie am Perron` : ''}
        </Text>
        <Text style={[s.headText, { color: t.muted }]}>
          {front === 'left' ? '‹ Fahrtrichtung' : 'Fahrtrichtung ›'}
        </Text>
      </View>
      <ScrollView ref={ref} onContentSizeChange={scrollToRec} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingVertical: space.sm, paddingRight: space.lg }}>
        <View style={{ width: total }}>
          {/* Sektorleiste */}
          {hasSectors ? (
          <View style={[s.sectorBar, { width: total }]}>
            {sectors.map((sec, i) => (
              <View
                key={`${sec.key}${i}`}
                style={[s.sectorCell, { left: sec.left, width: sec.right - sec.left, borderColor: t.muted }]}
              >
                <View style={[s.sectorSign, { backgroundColor: t.ink }]}>
                  <Text style={[s.sectorText, { color: t.bg }]}>{sec.key || '–'}</Text>
                </View>
              </View>
            ))}
          </View>
          ) : null}

          {/* Wagen */}
          <View style={[s.cars, { width: total }]}>
            {list.map((coach, i) => {
              const left = xs[i];
              const w = widthOf(coach);
              const prevSplit = i === 0 || gapAfter(list, i - 1) === UNIT_GAP;
              const nextSplit = i === list.length - 1 || gapAfter(list, i) === UNIT_GAP;
              const shape = {
                borderTopLeftRadius: prevSplit ? 20 : 4,
                borderBottomLeftRadius: prevSplit ? 7 : 4,
                borderTopRightRadius: nextSplit ? 20 : 4,
                borderBottomRightRadius: nextSplit ? 7 : 4,
              };
              if (coach.kind === 'locomotive') {
                return (
                  <View key={coach.id} style={[s.car, shape, { left, width: w, backgroundColor: t.ink, borderColor: t.ink }]} accessibilityLabel="Triebfahrzeug" />
                );
              }
              const selected = coach.id === selectedId;
              const recommended = coach.id === recommendedId;
              const counts = countCoach(train, coach.id);
              const seating = coach.kind === 'seating';
              const first = coach.travelClass === 1;
              const fg = selected ? t.bg : t.ink;
              return (
                <View key={coach.id} style={[s.carCol, { left, width: w }]}>
                  <Pressable
                    onPress={() => onSelect(coach.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={
                      seating
                        ? `Wagen ${coach.number || ''}, ${coach.label}, Sektor ${coach.sector || 'unbekannt'}, ${counts.free} Plätze frei${recommended ? ', empfohlen' : ''}`
                        : `Wagen ${coach.number || ''}, ${coach.label}`
                    }
                    style={[
                      s.carBody,
                      shape,
                      {
                        backgroundColor: selected ? t.ink : t.raised,
                        borderColor: recommended ? t.accent : selected ? t.ink : t.muted,
                        borderWidth: recommended ? 2.5 : 1.5,
                      },
                    ]}
                  >
                    {first ? <View style={[s.firstBand, { backgroundColor: t.accent }]} accessible={false} /> : null}
                    <Text style={[s.cls, { color: selected ? t.bg : t.muted }]}>{first ? '1' : coach.kind === 'restaurant' ? '' : '2'}</Text>
                    {coach.kind === 'restaurant' ? (
                      <Cutlery size={15} color={fg} />
                    ) : (
                      <Text style={[s.nr, { color: fg }]}>{coach.number || ''}</Text>
                    )}
                    <View style={[s.windows, { borderColor: selected ? 'rgba(255,255,255,0.35)' : t.line }]} accessible={false} />
                  </Pressable>
                  <OfferIcons coach={coach} color={t.muted} />
                  {seating ? (
                    <Text style={[s.free, { color: counts.free ? t.ink : t.muted }]}>
                      {counts.free}
                      <Text style={[s.freeUnit, { color: t.muted }]}> frei</Text>
                    </Text>
                  ) : (
                    <Text style={[s.freeUnit, { color: t.muted, marginTop: 2 }]}>{coach.kind === 'restaurant' ? 'Speisew.' : ''}</Text>
                  )}
                  {recommended ? (
                    <View style={[s.recPill, { backgroundColor: t.accent }]}>
                      <Text style={[s.recText, { color: t.onAccent }]}>Empfohlen</Text>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  headRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.xs },
  headText: { fontSize: 12, fontWeight: '600' },
  sectorBar: { height: 24, marginBottom: 8 },
  sectorCell: { position: 'absolute', top: 0, height: 24, borderLeftWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, alignItems: 'center', justifyContent: 'center' },
  sectorSign: { minWidth: 20, height: 20, borderRadius: 4, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  sectorText: { fontSize: 12.5, fontWeight: '800' },
  cars: { height: 108 },
  car: { position: 'absolute', top: 0, height: 44, borderWidth: 1.5 },
  carCol: { position: 'absolute', top: 0, alignItems: 'center' },
  carBody: { width: '100%', height: 44, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  firstBand: { position: 'absolute', top: 0, left: 0, right: 0, height: 4 },
  cls: { position: 'absolute', top: 5, left: 6, fontSize: 10, fontWeight: '800' },
  nr: { fontSize: 17, fontWeight: '800', marginTop: 2 },
  windows: { position: 'absolute', left: 8, right: 8, bottom: 5, height: 0, borderTopWidth: 2, borderStyle: 'dashed' },
  offers: { flexDirection: 'row', gap: 4, height: 16, alignItems: 'center', marginTop: 5 },
  free: { fontSize: 15, fontWeight: '800', marginTop: 2 },
  freeUnit: { fontSize: 10.5, fontWeight: '600' },
  recPill: { marginTop: 3, borderRadius: 3, paddingHorizontal: 4, paddingVertical: 1 },
  recText: { fontSize: 9.5, fontWeight: '800' },
});
