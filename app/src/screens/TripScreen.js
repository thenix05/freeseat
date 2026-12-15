import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { fetchFormation, formatMinutes, formatDuration } from '../api/transport';
import { FALLBACK_COACHES } from '../data/fallback';
import {
  buildTrain,
  countTrain,
  recommend,
  applyOverrides,
  hashString,
  loadFromCapacity,
  SEAT,
  SEAT_GLYPH,
  countCoach,
} from '../sim/engine';
import CoachStrip from '../components/CoachStrip';
import Minimap, { Legend, seatLabel, seatColors } from '../components/Minimap';
import { familyForTrip, isExactFamily } from '../data/seatmaps';
import { Skeleton, Notice } from '../components/States';
import { space, radius } from '../theme';

function Fact({ t, label, value, big }) {
  return (
    <View style={s.fact}>
      <Text style={[s.factLabel, { color: t.muted }]}>{label}</Text>
      <Text style={[big ? s.factBig : s.factValue, { color: t.ink }]}>{value}</Text>
    </View>
  );
}

export default function TripScreen({ t, trip, live, sim }) {
  const [coaches, setCoaches] = useState(FALLBACK_COACHES);
  const [formationLive, setFormationLive] = useState(false);
  const [status, setStatus] = useState('loading');
  const [selectedId, setSelectedId] = useState(null);
  const [deck, setDeck] = useState('upper');
  const [localOverrides] = useState([]);
  const [seatInfo, setSeatInfo] = useState(null);
  const [userPicked, setUserPicked] = useState(false);
  const { width } = useWindowDimensions();
  const wide = width >= 1024;

  // Vorgaben der Steuereinheit haben Vorrang, sonst der echte Auslastungswert.
  const stopIndex = sim && sim.stopIndex != null ? sim.stopIndex : 0;
  const forcedState = sim && sim.appState ? sim.appState : null;

  const load2nd = useMemo(() => {
    if (sim && sim.load2nd != null) return { value: sim.load2nd, real: false };
    return loadFromCapacity(trip.capacity2nd, trip.departure);
  }, [sim, trip]);

  const load1st = useMemo(() => {
    if (sim && sim.load1st != null) return { value: sim.load1st, real: false };
    return loadFromCapacity(trip.capacity1st, trip.departure);
  }, [sim, trip]);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    setSeatInfo(null);
    setUserPicked(false);

    async function load() {
      let list = FALLBACK_COACHES;
      let isLive = false;
      if (live && trip.tripId) {
        try {
          const res = await fetchFormation({ tripId: trip.tripId, date: trip.tripDate || undefined, station: trip.fromName || undefined });
          list = res.coaches;
          isLive = true;
        } catch (e) {
          list = FALLBACK_COACHES;
        }
      }
      if (cancelled) return;
      const fam = familyForTrip(trip);
      const exact = isExactFamily(trip);
      list = list.map((c) => ({ ...c, planFamily: fam, planExact: exact }));
      setCoaches(list);
      setFormationLive(isLive);
      const firstSeating = list.find((c) => c.kind === 'seating' && c.travelClass === 2) || list[1];
      setSelectedId(firstSeating ? firstSeating.id : null);
      setStatus('loaded');
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [trip, live]);

  const train = useMemo(() => {
    const seed = hashString(`${trip.id}|${trip.tripId || ''}|${stopIndex}`);
    const base = buildTrain({
      coaches,
      seed,
      load2nd: load2nd.value,
      load1st: load1st.value,
    });
    const simOverrides = sim && sim.overrides ? sim.overrides : [];
    return applyOverrides(base, simOverrides.concat(localOverrides));
  }, [coaches, trip, stopIndex, load2nd, load1st, sim, localOverrides]);

  const best = useMemo(() => recommend(train, coaches, 2), [train, coaches]);
  const totals = useMemo(() => countTrain(train), [train]);

  // Standardmaessig den empfohlenen Wagen zeigen, bis man selbst einen waehlt.
  useEffect(() => {
    if (!userPicked && best && best.coach.id !== selectedId) {
      setSelectedId(best.coach.id);
      setDeck(best.deck);
    }
  }, [best, userPicked, selectedId]);

  const pickCoach = (id) => {
    setUserPicked(true);
    setSelectedId(id);
  };

  const view = forcedState || status;

  if (view === 'loading') {
    return (
      <ScrollView contentContainerStyle={{ padding: space.lg }}>
        <Skeleton t={t} lines={2} height={90} />
        <Skeleton t={t} lines={1} height={120} />
        <Skeleton t={t} lines={4} height={44} />
      </ScrollView>
    );
  }
  if (view === 'empty') {
    return (
      <View style={{ padding: space.lg }}>
        <Notice
          t={t}
          title="Noch keine Belegungsdaten"
          body="Die Belegung wird erst kurz vor der Abfahrt erhoben."
        />
      </View>
    );
  }
  if (view === 'error') {
    return (
      <View style={{ padding: space.lg }}>
        <Notice
          t={t}
          tone="error"
          title="Belegung nicht verfügbar"
          body="Fahrplan und Komposition stehen, nur die Belegung fehlt."
        />
      </View>
    );
  }

  const selected = coaches.find((c) => c.id === selectedId) || null;
  const entry = selectedId ? train[selectedId] : null;

  /** Sitz antippen zeigt nur seinen Zustand an, aendern kann man ihn nicht. */
  const showSeat = (index) => {
    if (!selectedId || !entry) return;
    setSeatInfo({ coachId: selectedId, deck, index });
  };
  const seatLine = (() => {
    if (!seatInfo || !entry || seatInfo.coachId !== selectedId || seatInfo.deck !== deck) return '';
    const state = (deck === 'lower' ? entry.lower : entry.upper)[seatInfo.index];
    const names = ['frei', 'besetzt', 'Gegenstand', 'reserviert'];
    const number = seatLabel(entry, deck, seatInfo.index);
    const deckName = deck === 'lower' ? 'Unterdeck' : 'Oberdeck';
    return `Sitz ${number} · ${deckName}: ${names[state] || 'unbekannt'}`;
  })();

  const sel = selectedId ? countCoach(train, selectedId) : null;
  const summary = sel
    ? [
        [SEAT.FREE, sel.free, 'frei'],
        [SEAT.TAKEN, sel.taken, 'besetzt'],
        [SEAT.BAG, sel.bag, 'Gegenstand'],
        [SEAT.RESERVED, sel.reserved, 'reserviert'],
      ]
    : [];

  const info = (
    <>
      <Text style={[s.h2, { color: t.ink }]}>Empfehlung</Text>
      <View style={[s.rec, { backgroundColor: t.ink }]}>
        <View style={[s.sector, { backgroundColor: t.accent }]}>
          <Text style={[s.sectorText, { color: t.onAccent }]}>
            {best && best.coach.sector ? best.coach.sector : '–'}
          </Text>
        </View>
        <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
          <Text style={[s.recKicker, { color: t.bg }]}>HIER EINSTEIGEN</Text>
          <Text style={[s.recTitle, { color: t.bg }]}>
            {best ? `Wagen ${best.coach.number || '–'}, Sektor ${best.coach.sector || '–'}` : 'Keine Angabe'}
          </Text>
          <Text style={[s.recSub, { color: t.bg }]}>
            {best
              ? `${best.coach.sector ? `${trip.platform ? `Auf Gleis ${trip.platform}` : 'Am Perron'} bei Sektor ${best.coach.sector} warten. ` : ''}${best.counts.free} Plätze frei${best.counts.bag ? `, ${best.counts.bag} nur mit Gepäck belegt` : ''}, vor allem im ${
                  best.deck === 'upper' ? 'Oberdeck' : 'Unterdeck'
                }.`
              : ''}
          </Text>
        </View>
      </View>

      <Text style={[s.h2, { color: t.ink, marginTop: space.xl }]}>Fahrt</Text>
      <View style={[s.card, { backgroundColor: t.surface }]}>
        <View style={s.facts}>
          <Fact t={t} label="Abfahrt" value={formatMinutes(trip.departure)} big />
          <Fact t={t} label="Ankunft" value={formatMinutes(trip.arrival)} big />
          <Fact t={t} label="Dauer" value={formatDuration(trip.duration)} />
          <Fact t={t} label="Zug" value={trip.product} />
          {trip.platform ? <Fact t={t} label="Gleis" value={trip.platform} /> : null}
          <Fact
            t={t}
            label="Auslastung 2. Kl."
            value={load2nd.real ? `${Math.round(load2nd.value * 100)} % (SBB)` : `${Math.round(load2nd.value * 100)} % (geschätzt)`}
          />
          <Fact
            t={t}
            label="Zugbildung"
            value={formationLive ? `${coaches.length} Wagen, live` : 'angenommen'}
          />
          <Fact t={t} label="Halte" value={`${trip.stops ? trip.stops.length : '–'}`} />
        </View>
      </View>

      <Text style={[s.h2, { color: t.ink, marginTop: space.xl }]}>Wagen</Text>
      <Text style={[s.sub, { color: t.muted }]}>{totals.free} Plätze frei im ganzen Zug · Wagen antippen für den Sitzplan</Text>
      <CoachStrip
        t={t}
        coaches={coaches}
        train={train}
        selectedId={selectedId}
        recommendedId={best ? best.coach.id : null}
        onSelect={pickCoach}
      />
    </>
  );

  const plan = (
    <>
      <Text style={[s.h2, { color: t.ink, marginTop: wide ? 0 : space.lg }]}>Sitzplan</Text>
      <Text style={[s.sub, { color: t.muted }]}>
        {selected ? `Wagen ${selected.number || '–'} · ${selected.label}` : ''}
      </Text>
      {summary.length ? (
        <View style={s.sumRow}>
          {summary.map(([state, n, label]) => {
            const c = seatColors(t, state);
            return (
              <View key={label} style={[s.sumBox, { backgroundColor: t.surface }]}>
                <View style={s.sumTop}>
                  <View style={[s.sumDot, { backgroundColor: c.bg }]}>
                    <Text style={[s.sumGlyph, { color: c.fg }]}>{SEAT_GLYPH[state]}</Text>
                  </View>
                  <Text style={[s.sumNum, { color: t.ink }]}>{n}</Text>
                </View>
                <Text style={[s.sumLabel, { color: t.muted }]}>{label}</Text>
              </View>
            );
          })}
        </View>
      ) : null}
      <Legend t={t} />
      <View style={[s.simNote, { borderColor: t.line }]}>
        <Text style={[s.simNoteText, { color: t.muted }]}>
          Sitzbelegung simuliert: Sitzgenaue Daten gibt es heute nicht. Verteilt wird die echte Auslastung des Zuges.
        </Text>
      </View>
      <Minimap
        t={t}
        coach={selected}
        entry={entry}
        deck={deck}
        onDeck={setDeck}
        onSeatPress={showSeat}
        selectedIndex={seatInfo && seatInfo.coachId === selectedId && seatInfo.deck === deck ? seatInfo.index : null}
      />

      {seatLine ? (
        <Text style={{ color: t.ink, fontSize: 15, fontWeight: '600', marginTop: space.md }}>{seatLine}</Text>
      ) : null}

      <Text style={[s.source, { color: t.muted }]}>
        {load2nd.real
          ? 'Der Auslastungsgrad stammt aus der Schnittstelle, die Verteilung auf einzelne Sitze wird daraus erzeugt: Die Zahl der besetzten Plätze stimmt, welcher Sitz besetzt ist nicht.'
          : 'Kein Auslastungswert verfügbar. Der Füllgrad ist aus der Tageszeit geschätzt und die Sitzverteilung erzeugt.'}
      </Text>
    </>
  );

  if (wide) {
    return (
      <View style={s.wideWrap}>
        <ScrollView style={s.wideLeft} contentContainerStyle={{ padding: space.xl, paddingBottom: space.xxl }}>
          {info}
        </ScrollView>
        <ScrollView style={[s.wideRight, { borderLeftColor: t.line }]} contentContainerStyle={{ padding: space.xl, paddingBottom: space.xxl }}>
          {plan}
        </ScrollView>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
      {info}
      {plan}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  h2: { fontSize: 20, fontWeight: '700', marginBottom: space.sm },
  sub: { fontSize: 12.5, fontWeight: '600', marginBottom: space.sm },
  card: { borderRadius: radius.lg, padding: space.lg },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  fact: { minWidth: 110, flexGrow: 1 },
  factLabel: { fontSize: 11.5, fontWeight: '600' },
  factValue: { fontSize: 15, fontWeight: '700', marginTop: 2 },
  factBig: { fontSize: 21, fontWeight: '700', marginTop: 2 },
  rec: { flexDirection: 'row', alignItems: 'center', gap: space.lg, borderRadius: radius.lg, padding: space.lg },
  sector: { width: 66, height: 66, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  sectorText: { fontSize: 36, fontWeight: '700' },
  recKicker: { fontSize: 11, fontWeight: '700', letterSpacing: 1.4, opacity: 0.75 },
  recTitle: { fontSize: 24, fontWeight: '700', marginTop: 2 },
  recSub: { fontSize: 14, opacity: 0.85, marginTop: 4 },
  source: { fontSize: 11.5, lineHeight: 17, marginTop: space.lg },
  sumRow: { flexDirection: 'row', gap: space.sm, marginBottom: space.md },
  sumBox: { flex: 1, borderRadius: radius.md, paddingVertical: space.sm, paddingHorizontal: space.sm },
  sumTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sumDot: { width: 18, height: 18, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  sumGlyph: { fontSize: 10, fontWeight: '700' },
  sumNum: { fontSize: 22, fontWeight: '700' },
  sumLabel: { fontSize: 11.5, fontWeight: '600', marginTop: 2 },
  simNote: { borderWidth: 1, borderRadius: radius.sm, paddingVertical: 6, paddingHorizontal: space.md, marginBottom: space.md },
  simNoteText: { fontSize: 12, lineHeight: 17 },
  wideWrap: { flex: 1, flexDirection: 'row', width: '100%', maxWidth: 1400, alignSelf: 'center' },
  wideLeft: { flex: 1 },
  wideRight: { flex: 1, borderLeftWidth: 1 },
});
