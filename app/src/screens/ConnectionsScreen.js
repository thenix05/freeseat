import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, TextInput, StyleSheet } from 'react-native';
import { fetchConnections, formatMinutes, formatDuration, searchStations, nearestStation } from '../api/transport';
import * as Location from 'expo-location';
import { fallbackConnections, STATIONS } from '../data/fallback';
import { Skeleton, Notice } from '../components/States';
import { space, radius, TAP } from '../theme';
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
  return c === 3 ? 'hoch' : c === 2 ? 'mittel' : c === 1 ? 'gering' : null;
}

/** Station suchen: Eingabe mit Vorschlaegen aus der Schnittstelle, offline aus der festen Liste. */
function StationPicker({ t, label, value, exclude, onChange }) {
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
    <View style={{ flex: 1, minWidth: 150 }}>
      <Text style={[s.label, { color: t.muted }]}>{label}</Text>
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
        accessibilityLabel={`${label}: ${value}`}
        style={[s.field, { backgroundColor: t.raised, borderColor: t.line, color: t.ink }]}
      />
      {open && hits.length ? (
        <View style={[s.dropdown, { backgroundColor: t.raised, borderColor: t.line }]}>
          <ScrollView style={{ maxHeight: 220 }} keyboardShouldPersistTaps="handled">
            {hits.map((name) => (
              <Pressable
                key={name}
                onPressIn={() => { picked.current = true; }}
                onPress={() => { picked.current = true; onChange(name); setText(name); setOpen(false); }}
                accessibilityRole="button"
                style={s.option}
              >
                <Text style={{ color: t.ink, fontSize: 15 }}>{name}</Text>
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

export default function ConnectionsScreen({ t, onOpenTrip, onSourceChange }) {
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
    setStatus('loading');
    try {
      const list = await fetchConnections({ from: f, to: tt, date, time, limit: 6 });
      setTrips(list);
      setLive(true);
      setReason('');
      setStatus(list.length ? 'loaded' : 'empty');
      onSourceChange(true);
    } catch (e) {
      const why = /abort/i.test(e.message)
        ? 'Zeitüberschreitung bei der Abfrage'
        : 'Die Schnittstelle ist nicht erreichbar';
      const list = fallbackConnections({ from: f, to: tt, time, limit: 6 });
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

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
      <Text style={[s.h2, { color: t.ink }]}>Verbindung suchen</Text>

      <View style={[s.card, { backgroundColor: t.surface }]}>
        <View style={s.fields}>
          <StationPicker t={t} label="Von" value={from} exclude={to} onChange={(v) => { touched.current = true; setFrom(v); search({ from: v, to }); }} />
          <StationPicker t={t} label="Bis" value={to} exclude={from} onChange={(v) => { touched.current = true; setTo(v); search({ from, to: v }); }} />
        </View>
        <Pressable
          onPress={() => locateMe(true)}
          accessibilityRole="button"
          style={[s.locate, { borderColor: t.line }]}
        >
          <Text style={{ color: t.ink, fontSize: 14, fontWeight: '600' }}>
            {locating ? 'Standort wird gesucht …' : 'Abfahrt ab meinem Standort'}
          </Text>
        </Pressable>
        <View style={[s.fields, { marginTop: space.md }]}>
          <View style={{ flex: 1, minWidth: 150 }}>
            <Text style={[s.label, { color: t.muted }]}>Datum</Text>
            <TextInput
              value={date}
              onChangeText={setDate}
              placeholder="JJJJ-MM-TT"
              placeholderTextColor={t.muted}
              accessibilityLabel="Datum, Format Jahr Monat Tag"
              style={[s.field, { backgroundColor: t.raised, borderColor: t.line, color: t.ink }]}
            />
          </View>
          <View style={{ flex: 1, minWidth: 150 }}>
            <Text style={[s.label, { color: t.muted }]}>Abfahrt ab</Text>
            <TextInput
              value={time}
              onChangeText={setTime}
              placeholder="HH:MM"
              placeholderTextColor={t.muted}
              accessibilityLabel="Abfahrt ab, Format Stunde Doppelpunkt Minute"
              style={[
                s.field,
                { backgroundColor: t.raised, color: t.ink, borderColor: timeValid ? t.line : t.taken },
              ]}
            />
            {!timeValid ? (
              <Text style={[s.error, { color: t.taken }]}>Bitte als HH:MM angeben.</Text>
            ) : null}
          </View>
        </View>

        <Pressable
          onPress={() => search()}
          disabled={!timeValid}
          accessibilityRole="button"
          accessibilityState={{ disabled: !timeValid }}
          style={[s.primary, { backgroundColor: t.ink, opacity: timeValid ? 1 : 0.45 }]}
        >
          <Text style={[s.primaryText, { color: t.bg }]}>Suchen</Text>
        </Pressable>
      </View>

      <Text style={[s.h2, { color: t.ink, marginTop: space.xl }]}>Abfahrten</Text>

      {status === 'loading' ? <Skeleton t={t} lines={4} /> : null}

      {status === 'empty' ? (
        <Notice
          t={t}
          title="Keine Abfahrt gefunden"
          body="Nach dieser Uhrzeit fährt auf dieser Strecke nichts mehr. Versuche es mit einer früheren Zeit."
          actionLabel="Auf 06:00 setzen"
          onAction={() => {
            setTime('06:00');
            setTimeout(() => search(), 0);
          }}
        />
      ) : null}

      {status === 'loaded'
        ? trips.map((trip) => {
            const cap = capacityWord(trip.capacity2nd);
            return (
              <Pressable
                key={trip.id}
                onPress={() => onOpenTrip(trip, live)}
                accessibilityRole="button"
                accessibilityLabel={`Abfahrt ${formatMinutes(trip.departure)}, Ankunft ${formatMinutes(
                  trip.arrival,
                )}, ${trip.product}. Fahrt öffnen.`}
                style={[s.trip, { backgroundColor: t.raised, borderColor: t.line }]}
              >
                <View>
                  <Text style={[s.when, { color: t.ink }]}>{formatMinutes(trip.departure)}</Text>
                  <Text style={[s.whenSub, { color: t.muted }]}>{formatMinutes(trip.arrival)}</Text>
                </View>
                <View style={{ flex: 1, marginLeft: space.md }}>
                  <Text style={[s.line, { color: t.muted }]} numberOfLines={2}>
                    {trip.product} · {formatDuration(trip.duration)}
                    {trip.platform ? ` · Gl. ${trip.platform}` : ''}
                  </Text>
                  <Text style={[s.cap, { color: t.ink }]}>
                    {cap ? `Auslastung ${cap}` : 'Auslastung unbekannt'}
                  </Text>
                </View>
                <Text style={[s.chev, { color: t.muted }]}>›</Text>
              </Pressable>
            );
          })
        : null}

      <Text style={[s.source, { color: t.muted }]}>
        {live
          ? 'Fahrplan, Gleis und Auslastung live von transport.opendata.ch, Quelle opentransportdata.swiss. Die Belegung einzelner Sitze gibt es in keiner offenen Schnittstelle und wird erzeugt.'
          : `Nachgebildete Daten. ${reason}. Fahrplan und Belegung entstehen im Gerät.`}
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  h2: { fontSize: 20, fontWeight: '700', marginBottom: space.md },
  card: { borderRadius: radius.lg, padding: space.lg },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  label: { fontSize: 12.5, fontWeight: '700', marginBottom: space.xs },
  field: {
    minHeight: TAP,
    borderWidth: 1.5,
    borderRadius: radius.sm,
    paddingHorizontal: space.md,
    justifyContent: 'center',
    fontSize: 15.5,
  },
  dropdown: { borderWidth: 1.5, borderRadius: radius.sm, marginTop: space.xs, overflow: 'hidden' },
  locate: { minHeight: TAP, borderWidth: 1.5, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  option: { minHeight: TAP, paddingHorizontal: space.md, justifyContent: 'center' },
  error: { fontSize: 12.5, fontWeight: '600', marginTop: space.xs },
  primary: {
    minHeight: TAP,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.md,
  },
  primaryText: { fontSize: 14.5, fontWeight: '700' },
  trip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: radius.md,
    padding: space.md,
    marginBottom: space.sm,
  },
  when: { fontSize: 25, fontWeight: '700' },
  whenSub: { fontSize: 12, marginTop: 2 },
  line: { fontSize: 13, fontWeight: '600' },
  cap: { fontSize: 14.5, fontWeight: '600', marginTop: 2 },
  chev: { fontSize: 22, marginLeft: space.sm },
  source: { fontSize: 11.5, lineHeight: 17, marginTop: space.lg },
});
