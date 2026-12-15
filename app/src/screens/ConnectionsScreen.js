import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, TextInput, StyleSheet, Platform } from 'react-native';
import { fetchConnections, formatMinutes, formatDuration, searchStations, nearestStation } from '../api/transport';
import * as Location from 'expo-location';
import { fallbackConnections, STATIONS } from '../data/fallback';
import { Skeleton, Notice } from '../components/States';
import { space, radius, TAP } from '../theme';
import { Occupancy, Locate } from '../components/Icons';
import { DEFAULT_FROM, DEFAULT_TO } from '../config';

function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function nowTime() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function capacityWord(c) {
  return c === 3 ? 'stark besetzt' : c === 2 ? 'mittel besetzt' : c === 1 ? 'wenig besetzt' : null;
}
const NO_OUTLINE = Platform.OS === 'web' ? { outlineStyle: 'none' } : null;
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MON = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];
function parseISO(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
}
function toISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** Lesbares Datum: Heute, Morgen, sonst «Mi, 16. Dez.». */
export function dateLabel(iso) {
  const d = parseISO(iso);
  const today = parseISO(todayISO());
  const diff = Math.round((d - today) / 86400000);
  if (diff === 0) return 'Heute';
  if (diff === 1) return 'Morgen';
  if (diff === -1) return 'Gestern';
  return `${WD[d.getDay()]}, ${d.getDate()}. ${MON[d.getMonth()]}`;
}
function shiftDate(iso, days) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + days);
  return toISO(d);
}

/**
 * Station suchen: Eingabe mit Vorschlaegen aus der Schnittstelle, offline aus der festen Liste.
 * Sieht aus wie ein Feld in einer Fahrplan-App: kleines Label, grosser Name, keine eigene Box.
 */
function StationPicker({ t, label, value, exclude, onChange, right }) {
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [hits, setHits] = useState([]);
  const [noHit, setNoHit] = useState(false);
  const picked = React.useRef(false);
  const textRef = React.useRef(value);
  textRef.current = text;

  useEffect(() => { setText(value); }, [value]);

  useEffect(() => {
    if (!open) return undefined;
    const q = text.trim();
    if (q.length < 2) { setHits([]); setNoHit(false); return undefined; }
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const list = await searchStations(q);
        if (alive) {
          const filtered = list.filter((n) => n !== exclude);
          setHits(filtered);
          setNoHit(filtered.length === 0);
        }
      } catch (e) {
        const low = q.toLowerCase();
        if (alive) setHits(STATIONS.map((st) => st.name).filter((n) => n !== exclude && n.toLowerCase().includes(low)));
      }
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [text, open, exclude]);

  return (
    <View>
      <View style={s.stationRow}>
        <View style={{ flex: 1 }}>
          <Text style={[s.stationLabel, { color: t.muted }]}>{label}</Text>
          <TextInput
            value={text}
            onChangeText={(v) => { setText(v); setOpen(true); }}
            onFocus={() => { picked.current = false; setOpen(true); }}
            onBlur={() => setTimeout(() => {
              setOpen(false);
              if (picked.current) return;
              const typed = textRef.current.trim();
              if (typed && typed !== value) onChange(typed);
              else setText(value);
            }, 400)}
            onSubmitEditing={() => { picked.current = true; const typed = text.trim(); if (typed) onChange(typed); setOpen(false); }}
            returnKeyType="search"
            placeholder="Station eingeben"
            placeholderTextColor={t.muted}
            autoCorrect={false}
            selectTextOnFocus
            accessibilityLabel={`${label}: ${value}`}
            style={[s.stationInput, NO_OUTLINE, { color: t.ink }]}
          />
        </View>
        {right}
      </View>
      {open && hits.length ? (
        <View style={[s.dropdown, { backgroundColor: t.raised, borderColor: t.line }]}>
          <ScrollView style={{ maxHeight: 240 }} keyboardShouldPersistTaps="handled">
            {hits.map((name, i) => (
              <Pressable
                key={name}
                onPressIn={() => { picked.current = true; }}
                onPress={() => { picked.current = true; onChange(name); setText(name); setOpen(false); }}
                accessibilityRole="button"
                style={[s.option, i > 0 && { borderTopWidth: 1, borderTopColor: t.line }]}
              >
                <Text style={{ color: t.ink, fontSize: 15.5 }}>{name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
      {open && noHit ? (
        <View style={[s.dropdown, { backgroundColor: t.raised, borderColor: t.line, padding: 12 }]}>
          <Text style={{ color: t.muted, fontSize: 14 }}>
            Kein Bahnhof gefunden. FreeSeat zeigt nur Züge – wähle den nächsten Bahnhof (z. B. Uzwil statt Niederuzwil).
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** Eine Verbindung als Fahrplanzeile: Linie, Zeiten mit Reiseverlauf, Dauer, Gleis, Belegung. */
function TripRow({ t, trip, onPress, first }) {
  const cap = capacityWord(trip.capacity2nd);
  const changes = trip.transfers ? `${trip.transfers} Umstieg${trip.transfers > 1 ? 'e' : ''}` : 'Direkt';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${trip.product}, ab ${formatMinutes(trip.departure)}${trip.delay ? `, ${trip.delay} Minuten später` : ''}, an ${formatMinutes(trip.arrival)}, ${formatDuration(trip.duration)}${trip.platform ? `, Gleis ${trip.platform}` : ''}. ${cap ? `2. Klasse ${cap}.` : ''} Fahrt öffnen.`}
      style={({ pressed }) => [s.row, !first && { borderTopWidth: 1, borderTopColor: t.line }, pressed && { backgroundColor: t.surface }]}
    >
      <View style={s.rowTop}>
        <View style={[s.lineBadge, { backgroundColor: t.ink }]}>
          <Text style={[s.lineBadgeText, { color: t.bg }]}>{trip.product}</Text>
        </View>
        {trip.direction ? (
          <Text style={[s.dir, { color: t.muted }]} numberOfLines={1}>Richtung {trip.direction}</Text>
        ) : <View style={{ flex: 1 }} />}
        {trip.platform ? <Text style={[s.platform, { color: t.ink }]}>{`Gl.\u00A0${trip.platform}`}</Text> : null}
      </View>

      <View style={s.times}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <Text style={[s.time, { color: t.ink }]}>{formatMinutes(trip.departure)}</Text>
          {trip.delay ? <Text style={[s.delay, { color: t.taken }]}>+{trip.delay}</Text> : null}
        </View>
        <View style={s.track} accessible={false}>
          <View style={[s.trackDot, { borderColor: t.ink, backgroundColor: t.bg }]} />
          <View style={[s.trackLine, { backgroundColor: t.ink }]} />
          <View style={[s.trackDot, { borderColor: t.ink, backgroundColor: t.ink }]} />
        </View>
        <Text style={[s.time, { color: t.ink }]}>{formatMinutes(trip.arrival)}</Text>
      </View>

      <View style={s.rowBottom}>
        <Text style={[s.meta, { color: t.muted }]}>{formatDuration(trip.duration)} · {changes}</Text>
        <View style={s.occ}>
          <Text style={[s.occClass, { color: t.muted }]}>1.</Text>
          <Occupancy level={trip.capacity1st} color={t.ink} muted={t.line} />
          <Text style={[s.occClass, { color: t.muted, marginLeft: 8 }]}>2.</Text>
          <Occupancy level={trip.capacity2nd} color={t.ink} muted={t.line} />
        </View>
      </View>
    </Pressable>
  );
}

export default function ConnectionsScreen({ t, onOpenTrip, onSourceChange, liveCam }) {
  const [from, setFrom] = useState(DEFAULT_FROM);
  const [to, setTo] = useState(DEFAULT_TO);
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState(nowTime());
  const [status, setStatus] = useState('loading');
  const [trips, setTrips] = useState([]);
  const [live, setLive] = useState(false);
  const [reason, setReason] = useState('');

  const timeValid = /^\d{2}:\d{2}$/.test(time);

  const [locating, setLocating] = useState(false);
  const touched = React.useRef(false);

  const search = useCallback(async (override) => {
    const f = (override && override.from) || from;
    const tt = (override && override.to) || to;
    const d = (override && override.date) || date;
    const tm = (override && override.time) || time;
    setStatus('loading');
    try {
      const list = await fetchConnections({ from: f, to: tt, date: d, time: tm, limit: 6 });
      setTrips(list);
      setLive(true);
      setReason('');
      setStatus(list.length ? 'loaded' : 'empty');
      onSourceChange(true);
    } catch (e) {
      const why = /abort/i.test(e.message)
        ? 'Zeitüberschreitung bei der Abfrage'
        : 'Die Schnittstelle ist nicht erreichbar';
      const list = fallbackConnections({ from: f, to: tt, time: tm, limit: 6 });
      setTrips(list);
      setLive(false);
      setReason(why);
      setStatus(list.length ? 'loaded' : 'empty');
      onSourceChange(false);
    }
  }, [from, to, date, time, onSourceChange]);

  /** Abfahrtsort = naechste Station zum aktuellen Standort. */
  const locateMe = useCallback(async (manual) => {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') throw new Error('Kein Standortzugriff');
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const name = await nearestStation(pos.coords.latitude, pos.coords.longitude);
      if (!name) throw new Error('Keine Station gefunden');
      if (manual !== true && touched.current) return;
      const nextTo = name === to ? (name === DEFAULT_TO ? DEFAULT_FROM : DEFAULT_TO) : to;
      setFrom(name);
      setTo(nextTo);
      await search({ from: name, to: nextTo });
    } catch (e) {
      if (manual === true || !touched.current) await search();
    } finally {
      setLocating(false);
    }
  }, [to, search]);

  useEffect(() => {
    locateMe();
    // nur beim ersten Aufbau
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const swap = () => {
    touched.current = true;
    setFrom(to);
    setTo(from);
    search({ from: to, to: from });
  };
  const changeDay = (n) => {
    const next = shiftDate(date, n);
    setDate(next);
    search({ date: next });
  };
  const setNow = () => {
    const d = todayISO();
    const tm = nowTime();
    setDate(d);
    setTime(tm);
    search({ date: d, time: tm });
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
      {liveCam && liveCam.tripObj ? (
        <Pressable
          onPress={() => onOpenTrip(liveCam.tripObj, true)}
          accessibilityRole="button"
          accessibilityLabel="Live-Demo öffnen: Zug mit Kamera"
          style={({ pressed }) => [s.liveCard, { backgroundColor: pressed ? t.surface : t.raised, borderColor: t.accent }]}
        >
          <View style={[s.liveDot, { backgroundColor: '#E5484D' }]} />
          <View style={{ flex: 1 }}>
            <Text style={[s.liveKick, { color: t.muted }]}>LIVE-DEMO · Kamera im Zug</Text>
            <Text style={[s.liveTitle, { color: t.ink }]}>
              {liveCam.tripObj.product} {formatMinutes(liveCam.tripObj.departure)} {liveCam.tripObj.fromName || ''} → {liveCam.tripObj.toName || ''}
            </Text>
            <Text style={[s.liveSub, { color: t.muted }]}>
              {liveCam.label || 'Wagen'} wird live von Kameras erfasst. Antippen zum Öffnen.
            </Text>
          </View>
          <Text style={[s.liveArrow, { color: t.ink }]}>›</Text>
        </Pressable>
      ) : null}
      <View style={[s.searchCard, { backgroundColor: t.raised, borderColor: t.line }]}>
        <View style={s.stations}>
          <View style={s.rail} accessible={false}>
            <View style={[s.railDot, { borderColor: t.ink }]} />
            <View style={[s.railLine, { backgroundColor: t.line }]} />
            <View style={[s.railDot, { borderColor: t.ink, backgroundColor: t.ink }]} />
          </View>
          <View style={{ flex: 1 }}>
            <StationPicker
              t={t}
              label="Von"
              value={from}
              exclude={to}
              onChange={(v) => { touched.current = true; setFrom(v); search({ from: v, to }); }}
              right={(
                <Pressable
                  onPress={() => locateMe(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Abfahrt ab meinem Standort"
                  hitSlop={8}
                  style={s.iconBtn}
                >
                  <Locate size={18} color={locating ? t.accent : t.muted} />
                </Pressable>
              )}
            />
            <View style={[s.hair, { backgroundColor: t.line }]} />
            <StationPicker
              t={t}
              label="Nach"
              value={to}
              exclude={from}
              onChange={(v) => { touched.current = true; setTo(v); search({ from, to: v }); }}
            />
          </View>
          <Pressable
            onPress={swap}
            accessibilityRole="button"
            accessibilityLabel="Von und Nach tauschen"
            style={[s.swap, { borderColor: t.line, backgroundColor: t.raised }]}
          >
            <Text style={[s.swapText, { color: t.ink }]}>⇅</Text>
          </Pressable>
        </View>

        <View style={[s.hairFull, { backgroundColor: t.line }]} />

        <View style={s.whenRow}>
          <View style={[s.chip, { borderColor: t.line }]}>
            <Pressable onPress={() => changeDay(-1)} accessibilityRole="button" accessibilityLabel="Einen Tag früher" hitSlop={6} style={s.chipArrow}>
              <Text style={[s.chipArrowText, { color: t.muted }]}>‹</Text>
            </Pressable>
            <Text style={[s.chipText, { color: t.ink }]} accessibilityLabel={`Datum ${dateLabel(date)}`}>{dateLabel(date)}</Text>
            <Pressable onPress={() => changeDay(1)} accessibilityRole="button" accessibilityLabel="Einen Tag später" hitSlop={6} style={s.chipArrow}>
              <Text style={[s.chipArrowText, { color: t.muted }]}>›</Text>
            </Pressable>
          </View>
          <View style={[s.chip, { borderColor: timeValid ? t.line : t.taken, paddingLeft: 12 }]}>
            <Text style={[s.chipLabel, { color: t.muted }]}>ab</Text>
            <TextInput
              value={time}
              onChangeText={setTime}
              onSubmitEditing={() => timeValid && search()}
              placeholder="HH:MM"
              placeholderTextColor={t.muted}
              maxLength={5}
              accessibilityLabel="Abfahrt ab, Format Stunde Doppelpunkt Minute"
              style={[s.timeInput, NO_OUTLINE, { color: t.ink }]}
            />
          </View>
          <Pressable onPress={setNow} accessibilityRole="button" style={[s.chip, { borderColor: t.line, paddingHorizontal: 12 }]}>
            <Text style={[s.chipText, { color: t.ink }]}>Jetzt</Text>
          </Pressable>
        </View>
        {!timeValid ? <Text style={[s.error, { color: t.taken }]}>Zeit bitte als HH:MM angeben.</Text> : null}

        <Pressable
          onPress={() => search()}
          disabled={!timeValid}
          accessibilityRole="button"
          accessibilityState={{ disabled: !timeValid }}
          style={[s.primary, { backgroundColor: t.ink, opacity: timeValid ? 1 : 0.45 }]}
        >
          <Text style={[s.primaryText, { color: t.bg }]}>Verbindungen suchen</Text>
        </Pressable>
      </View>

      <View style={s.listHead}>
        <Text style={[s.listDay, { color: t.ink }]}>{dateLabel(date)}</Text>
        <Text style={[s.listHint, { color: t.muted }]}>Belegung pro Klasse</Text>
      </View>

      {status === 'loading' ? <Skeleton t={t} lines={4} height={96} /> : null}

      {status === 'empty' ? (
        <Notice
          t={t}
          title="Keine Abfahrt gefunden"
          body="Nach dieser Uhrzeit fährt auf dieser Strecke nichts mehr. Versuche es mit einer früheren Zeit."
          actionLabel="Auf 06:00 setzen"
          onAction={() => {
            setTime('06:00');
            search({ time: '06:00' });
          }}
        />
      ) : null}

      {status === 'loaded' ? (
        <View style={[s.list, { borderColor: t.line, backgroundColor: t.raised }]}>
          {trips.map((trip, i) => (
            <TripRow key={trip.id} t={t} trip={trip} first={i === 0} onPress={() => onOpenTrip(trip, live)} />
          ))}
        </View>
      ) : null}

      <Text style={[s.source, { color: t.muted }]}>
        {live
          ? 'Fahrplan, Gleis und Belegungsprognose live von transport.opendata.ch (Quelle: opentransportdata.swiss). Die Belegung einzelner Sitze gibt es in keiner offenen Schnittstelle; FreeSeat erzeugt sie aus der Prognose.'
          : status === 'loading'
            ? ''
            : `Offline: ${reason || 'keine Verbindung zur Schnittstelle'}. Fahrplan und Belegung sind nachgebildet.`}
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  searchCard: { borderRadius: radius.lg, borderWidth: 1, paddingVertical: space.sm, paddingHorizontal: space.lg },
  stations: { flexDirection: 'row', alignItems: 'center' },
  rail: { width: 14, alignItems: 'center', marginRight: space.md, paddingVertical: 22 },
  railDot: { width: 11, height: 11, borderRadius: 6, borderWidth: 2 },
  railLine: { width: 2, height: 40, marginVertical: 3 },
  stationRow: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
  stationLabel: { fontSize: 12, fontWeight: '600', marginTop: 6 },
  stationInput: { fontSize: 17, fontWeight: '600', paddingVertical: 4, paddingHorizontal: 0 },
  iconBtn: { width: TAP, height: TAP, alignItems: 'center', justifyContent: 'center' },
  hair: { height: 1 },
  hairFull: { height: 1, marginTop: space.xs },
  swap: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginLeft: space.sm },
  swapText: { fontSize: 20, fontWeight: '700', lineHeight: 22 },
  dropdown: { borderWidth: 1, borderRadius: radius.sm, marginBottom: space.sm, overflow: 'hidden' },
  option: { minHeight: TAP, paddingHorizontal: space.md, justifyContent: 'center' },
  whenRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.md },
  chip: { flexDirection: 'row', alignItems: 'center', minHeight: 40, borderWidth: 1, borderRadius: 20 },
  chipArrow: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
  chipArrowText: { fontSize: 20, fontWeight: '600', lineHeight: 22 },
  chipText: { fontSize: 14.5, fontWeight: '700', minWidth: 46, textAlign: 'center' },
  chipLabel: { fontSize: 13, fontWeight: '600', marginRight: 4 },
  timeInput: { width: 58, fontSize: 14.5, fontWeight: '700', paddingVertical: 8 },
  error: { fontSize: 12.5, fontWeight: '600', marginTop: space.xs },
  primary: { minHeight: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', marginTop: space.md, marginBottom: space.sm },
  primaryText: { fontSize: 15.5, fontWeight: '700' },
  listHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: space.xl, marginBottom: space.sm },
  listDay: { fontSize: 17, fontWeight: '700' },
  listHint: { fontSize: 12, fontWeight: '600' },
  list: { borderWidth: 1, borderRadius: radius.lg, overflow: 'hidden' },
  row: { paddingHorizontal: space.lg, paddingVertical: space.md },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  lineBadge: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  lineBadgeText: { fontSize: 12.5, fontWeight: '800' },
  dir: { flex: 1, fontSize: 13, fontWeight: '500' },
  platform: { fontSize: 13, fontWeight: '700' },
  times: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  time: { fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  delay: { fontSize: 12.5, fontWeight: '800', marginLeft: 3 },
  track: { flex: 1, flexDirection: 'row', alignItems: 'center', marginHorizontal: space.md },
  trackDot: { width: 9, height: 9, borderRadius: 5, borderWidth: 2 },
  trackLine: { flex: 1, height: 2 },
  rowBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  meta: { fontSize: 13, fontWeight: '500' },
  occ: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  occClass: { fontSize: 12, fontWeight: '700' },
  source: { fontSize: 11.5, lineHeight: 17, marginTop: space.lg },
  liveCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 2, borderRadius: 14, padding: 14, marginBottom: space.md },
  liveDot: { width: 10, height: 10, borderRadius: 5 },
  liveKick: { fontSize: 11.5, fontWeight: '700', letterSpacing: 0.6 },
  liveTitle: { fontSize: 16, fontWeight: '800', marginTop: 2 },
  liveSub: { fontSize: 13, marginTop: 2 },
  liveArrow: { fontSize: 26, fontWeight: '500' },
});
