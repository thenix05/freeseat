import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { fetchFormation, formatMinutes, formatDuration } from '../api/transport';
import { FALLBACK_COACHES, FALLBACK_REGIONAL } from '../data/fallback';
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
import Minimap, { seatLabel, seatColors } from '../components/Minimap';
import { familyForTrip, isExactFamily, getPlan } from '../data/seatmaps';
import { SIM_URL } from '../config';
import { tripKey } from '../sim/live';
import { Skeleton, Notice } from '../components/States';
import { space, radius } from '../theme';

export default function TripScreen({ t, trip, live, sim, liveCam }) {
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
      if (!isLive && fam === 'traverso' && !/^(IC|EC|IR)/i.test(String(trip.product || ''))) list = FALLBACK_REGIONAL;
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

  const trainBase = useMemo(() => {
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

  // Kamera (PyBullet-Simulation): lokal auf dem Laptop (sim) oder ueber ntfy.sh auf allen Handys (liveCam).
  const tKey = tripKey(trip);
  const camServer = !!(sim && sim.cameraServer);
  const remote = !camServer && liveCam && liveCam.trip === tKey ? liveCam : null;
  const cam = camServer && sim.camera
    ? { planKey: sim.camera.planKey, deck: sim.camera.deck, seats: sim.camera.seats, res: sim.camera.res || {}, time: sim.camera.time, cameras: sim.camera.cameras }
    : remote
      ? { planKey: remote.k, deck: remote.d, seats: remote.s, res: remote.r || {}, cameras: remote.cams,
          time: new Date(remote.ts * 1000).toTimeString().slice(0, 8), coach: remote.coach, halt: remote.halt }
      : null;

  // Auf den Handys: den Wagen mit der Kamera automatisch zeigen
  useEffect(() => {
    if (!remote || userPicked) return;
    const c = coaches.find((x) => x.number != null && String(x.number) === String(remote.coach));
    if (c && c.id !== selectedId) {
      setSelectedId(c.id);
      setDeck(remote.d === 'lower' ? 'lower' : 'upper');
    }
  }, [remote && remote.coach, remote && remote.d, coaches, userPicked, selectedId]);

  const camView = useMemo(() => {
    if (!(camServer || remote) || !selectedId || !trainBase[selectedId]) return null;
    const plan = getPlan(trainBase[selectedId].layout && trainBase[selectedId].layout.planKey);
    if (!plan) return null;
    const d = deck === 'upper' && plan.upper ? 'upper' : 'lower';
    const coach = coaches.find((c) => c.id === selectedId);
    return { plan, deck: d, number: coach ? coach.number : null, label: coach && coach.number ? `Wagen ${coach.number}` : 'Wagen' };
  }, [camServer, remote, selectedId, deck, trainBase, coaches]);

  useEffect(() => {
    if (!camView || !camServer) return;
    const geo = camView.plan[camView.deck];
    const body = {
      planKey: camView.plan.key,
      deck: camView.deck,
      label: camView.label,
      coach: camView.number,
      name: camView.plan.name,
      tripKey: tKey,
      trip,
      w: geo.w,
      h: geo.h,
      seats: geo.seats.map((x) => ({ n: x.n, x: x.x, y: x.y, r: x.r, c: x.c })),
    };
    fetch(`${SIM_URL}/api/view`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camView && camServer ? `${camView.plan.key}|${camView.deck}|${camView.label}|${tKey}|${sim && sim.cameraBoot}` : '']);

  const camActive = !!(cam && camView && cam.planKey === camView.plan.key && cam.deck === camView.deck && cam.seats
    && (!remote || String(camView.number) === String(remote.coach)));
  const train = useMemo(() => {
    if (!camActive) return trainBase;
    const copy = { ...trainBase };
    const e = trainBase[selectedId];
    const arr = (camView.deck === 'lower' ? e.lower : e.upper).slice();
    camView.plan[camView.deck].seats.forEach((seat, i) => {
      const v = cam.seats[seat.n];
      if (v == null || i >= arr.length) return;
      arr[i] = v;   // 0 frei, 1 besetzt, 2 Gegenstand, 3 reserviert (Reservation kommt aus dem Reservationssystem)
    });
    copy[selectedId] = { ...e, upper: camView.deck === 'upper' ? arr : e.upper, lower: camView.deck === 'lower' ? arr : e.lower };
    return copy;
  }, [trainBase, camActive, cam, camView, selectedId]);

  const best = useMemo(() => recommend(train, coaches, 2), [train, coaches]);
  const totals = useMemo(() => countTrain(train), [train]);

  // Standardmaessig den empfohlenen Wagen zeigen, bis man selbst einen waehlt.
  useEffect(() => {
    if (!userPicked && best && best.coach.id !== selectedId && !(camServer && selectedId) && !remote) {
      setSelectedId(best.coach.id);
      setDeck(best.deck === 'single' ? 'lower' : best.deck);
    }
  }, [best, userPicked, selectedId, camServer, remote]);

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
          body="Fahrplan und Zugbildung stehen, nur die Belegung fehlt."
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
    const single = !entry.upper || entry.upper.length === 0;
    const deckName = deck === 'lower' ? 'Unterdeck' : 'Oberdeck';
    const res = camActive && cam.res ? cam.res[number] : null;
    return `Sitz ${number}${single ? '' : ` · ${deckName}`}: ${names[state] || 'unbekannt'}${res ? ` · reserviert ${res}` : ''}`;
  })();

  const bestPos = (() => {
    if (!best) return null;
    const seats = coaches.filter((c) => c.kind !== 'locomotive');
    const i = seats.findIndex((c) => c.id === best.coach.id);
    if (i < 0) return null;
    const n = seats.length;
    return { nr: i + 1, name: i < n / 3 ? 'Vorderster' : i < (2 * n) / 3 ? 'Mittlerer' : 'Hinterster' };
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

  const stopsCount = trip.stops ? Math.max(0, trip.stops.length - 2) : null;
  const loadPct = Math.round(load2nd.value * 100);

  const info = (
    <>
      {/* Kopf wie die Detailansicht einer Fahrplan-App */}
      <View style={s.headTop}>
        <View style={[s.lineBadge, { backgroundColor: t.ink }]}>
          <Text style={[s.lineBadgeText, { color: t.bg }]}>{trip.product}</Text>
        </View>
        {trip.direction ? <Text style={[s.headDir, { color: t.muted }]} numberOfLines={1}>Richtung {trip.direction}</Text> : null}
      </View>
      <View style={s.journey}>
        <View style={s.jRail} accessible={false}>
          <View style={[s.jDot, { borderColor: t.ink, backgroundColor: t.bg }]} />
          <View style={[s.jLine, { backgroundColor: t.ink }]} />
          <View style={[s.jDot, { borderColor: t.ink, backgroundColor: t.ink }]} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={s.jRow}>
            <Text style={[s.jTime, { color: t.ink }]}>
              {formatMinutes(trip.departure)}
              {trip.delay ? <Text style={{ color: t.taken, fontSize: 13 }}> +{trip.delay}</Text> : null}
            </Text>
            <Text style={[s.jStation, { color: t.ink }]} numberOfLines={1}>{trip.fromName || (trip.stops && trip.stops[0] && trip.stops[0].name) || ''}</Text>
            {trip.platform ? <Text style={[s.jPlat, { color: t.ink }]}>{`Gl.\u00A0${trip.platform}`}</Text> : null}
          </View>
          <Text style={[s.jMid, { color: t.muted }]}>
            {formatDuration(trip.duration)}
            {stopsCount != null ? ` · ${stopsCount} Zwischenhalt${stopsCount === 1 ? '' : 'e'}` : ''}
            {` · 2.\u00A0Kl. ${loadPct}\u00A0%${load2nd.real ? '' : ' (geschätzt)'}`}
          </Text>
          <View style={s.jRow}>
            <Text style={[s.jTime, { color: t.ink }]}>{formatMinutes(trip.arrival)}</Text>
            <Text style={[s.jStation, { color: t.ink }]} numberOfLines={1}>{trip.toName || (trip.stops && trip.stops[trip.stops.length - 1] && trip.stops[trip.stops.length - 1].name) || ''}</Text>
            {trip.arrPlatform ? <Text style={[s.jPlat, { color: t.muted }]}>{`Gl.\u00A0${trip.arrPlatform}`}</Text> : null}
          </View>
        </View>
      </View>

      {/* Empfehlung: ein Satz, wo man sich hinstellt */}
      <View style={[s.rec, { backgroundColor: t.raised, borderColor: t.line }]} accessibilityLiveRegion="polite">
        <View style={[s.sector, { backgroundColor: t.accent }]}>
          <Text style={[s.sectorKick, { color: t.onAccent }]}>{best && !best.coach.sector && bestPos ? 'Wagen' : 'Sektor'}</Text>
          <Text style={[s.sectorText, { color: t.onAccent }]}>
            {best && best.coach.sector ? best.coach.sector : bestPos ? String(bestPos.nr) : '–'}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[s.recKicker, { color: t.muted }]}>Unsere Empfehlung</Text>
          <Text style={[s.recTitle, { color: t.ink }]}>
            {best ? `${best.coach.number ? `Wagen ${best.coach.number}` : bestPos ? `${bestPos.name} Wagen` : 'Wagen'} · ${best.counts.free} Plätze frei` : 'Keine Angabe'}
          </Text>
          <Text style={[s.recSub, { color: t.muted }]}>
            {best
              ? `${best.coach.sector ? `${trip.platform ? `Auf Gleis ${trip.platform}` : 'Am Perron'} bei Sektor ${best.coach.sector} warten` : `${trip.platform ? `Auf Gleis ${trip.platform} ` : ''}${bestPos ? `in den ${bestPos.name.toLowerCase().replace(/r$/, 'n')} Wagen einsteigen` : 'Einsteigen'}`}${best.deck === 'single' ? '' : `, am meisten Platz ${best.deck === 'upper' ? 'oben' : 'unten'}`}.${best.counts.bag ? ` ${best.counts.bag} weitere Sitze nur mit Gepäck belegt.` : ''}`
              : ''}
          </Text>
        </View>
      </View>

      <View style={s.secHead}>
        <Text style={[s.h2, { color: t.ink }]}>Zugformation</Text>
        <Text style={[s.secMeta, { color: t.muted }]}>
          {formationLive ? `${coaches.length} Wagen · live` : 'Zugbildung nicht verfügbar, Beispiel'} · {totals.free} Plätze frei
        </Text>
      </View>
      <CoachStrip
        t={t}
        coaches={coaches}
        train={train}
        selectedId={selectedId}
        recommendedId={best ? best.coach.id : null}
        onSelect={pickCoach}
        platform={trip.platform}
      />
    </>
  );

  const plan = (
    <>
      <View style={[s.secHead, { marginTop: wide ? 0 : space.lg }]}>
        <Text style={[s.h2, { color: t.ink }]}>
          {selected ? (selected.number ? `Wagen ${selected.number}` : `Wagen ${coaches.filter((c) => c.kind !== 'locomotive').findIndex((c) => c.id === selected.id) + 1} von ${coaches.filter((c) => c.kind !== 'locomotive').length}`) : 'Sitzplan'}
        </Text>
        <Text style={[s.secMeta, { color: t.muted }]}>
          {selected ? `${selected.label}${selected.sector ? ` · Sektor ${selected.sector}` : ''}` : ''}
        </Text>
      </View>
      {summary.length ? (
        <View style={[s.sumRow, { borderColor: t.line }]}>
          {summary.map(([state, n, label], i) => {
            const c = seatColors(t, state);
            return (
              <View key={label} style={[s.sumItem, i > 0 && { borderLeftWidth: 1, borderLeftColor: t.line }]}>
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
      {camActive ? (
        <View style={[s.camNote, { borderColor: t.accent }]}>
          <View style={[s.camDot, { backgroundColor: t.free }]} />
          <Text style={[s.camNoteText, { color: t.ink }]}>
            Kamera live: {camView.label} wird von {cam.cameras || 'den'} Sicherheitskameras erfasst, Stand {cam.time || ''}{cam.halt ? `, Halt ${cam.halt}` : ''}. Eine KI erkennt im Zug Person oder Gegenstand, gesendet wird nur der Status. Reservationen mit Strecke: Sitz antippen. (Simulation in PyBullet)
          </Text>
        </View>
      ) : (
        <Text style={[s.simNoteText, { color: t.muted }]}>
          {camServer ? 'Kamera verbindet … ' : ''}Sitzbelegung simuliert: Sitzgenaue Daten gibt es heute nicht. Verteilt wird die echte Auslastung des Zuges.
        </Text>
      )}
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
  h2: { fontSize: 19, fontWeight: '700' },
  secHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm, marginTop: space.xl, marginBottom: space.sm },
  secMeta: { fontSize: 12.5, fontWeight: '600' },
  headTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  lineBadge: { borderRadius: 4, paddingHorizontal: 7, paddingVertical: 3 },
  lineBadgeText: { fontSize: 13.5, fontWeight: '800' },
  headDir: { flex: 1, fontSize: 14, fontWeight: '600' },
  journey: { flexDirection: 'row' },
  jRail: { width: 12, alignItems: 'center', marginRight: space.md, paddingTop: 10, paddingBottom: 10 },
  jDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2.5 },
  jLine: { width: 2.5, flex: 1 },
  jRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  jTime: { fontSize: 22, fontWeight: '800', width: 80, fontVariant: ['tabular-nums'] },
  jStation: { flex: 1, fontSize: 16.5, fontWeight: '600' },
  jPlat: { fontSize: 14, fontWeight: '700' },
  jMid: { fontSize: 13, fontWeight: '500', marginLeft: 80 + space.md, marginVertical: 8 },
  rec: { flexDirection: 'row', alignItems: 'center', gap: space.lg, borderRadius: radius.lg, borderWidth: 1, padding: space.md, marginTop: space.xl },
  sector: { width: 64, height: 64, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  sectorKick: { fontSize: 9.5, fontWeight: '800', marginBottom: -4 },
  sectorText: { fontSize: 34, fontWeight: '800' },
  recKicker: { fontSize: 12, fontWeight: '700' },
  recTitle: { fontSize: 19, fontWeight: '800', marginTop: 1 },
  recSub: { fontSize: 13.5, lineHeight: 19, marginTop: 3 },
  source: { fontSize: 11.5, lineHeight: 17, marginTop: space.lg },
  sumRow: { flexDirection: 'row', borderWidth: 1, borderRadius: radius.md, marginBottom: space.sm },
  sumItem: { flex: 1, paddingVertical: 8, paddingHorizontal: 10 },
  sumTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sumDot: { width: 16, height: 16, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  sumGlyph: { fontSize: 9, fontWeight: '800' },
  sumNum: { fontSize: 19, fontWeight: '800' },
  sumLabel: { fontSize: 11.5, fontWeight: '600', marginTop: 1 },
  simNoteText: { fontSize: 12, lineHeight: 17, marginBottom: space.md },
  camNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderWidth: 1.5, borderRadius: 10, padding: 10, marginBottom: space.md },
  camDot: { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
  camNoteText: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  wideWrap: { flex: 1, flexDirection: 'row', width: '100%', maxWidth: 1360, alignSelf: 'center' },
  wideLeft: { flex: 1 },
  wideRight: { flex: 1, borderLeftWidth: 1 },
});
