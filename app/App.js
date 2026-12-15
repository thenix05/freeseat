import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  Pressable,
  StatusBar,
  BackHandler,
  useColorScheme,
  SafeAreaView,
  Platform,
  StyleSheet,
} from 'react-native';
import ConnectionsScreen from './src/screens/ConnectionsScreen';
import TripScreen from './src/screens/TripScreen';
import { startSimWatch } from './src/sim/remote';
import { light, dark, space, TAP } from './src/theme';

/**
 * Zwei Ansichten, kein Tab-Leiste: Liste der Verbindungen, und die Fahrt.
 * Zurueck fuehrt ueber den Pfeil oben links und die Zuruecktaste von Android.
 */
export default function App() {
  const scheme = useColorScheme();
  const t = scheme === 'dark' ? dark : light;

  const [screen, setScreen] = useState('list');
  const [trip, setTrip] = useState(null);
  const [tripLive, setTripLive] = useState(false);
  const [sourceLive, setSourceLive] = useState(null);
  const [sim, setSim] = useState(null);

  // Steuereinheit beobachten. Laeuft keine, bleibt sim null und die App merkt nichts.
  useEffect(() => {
    // Auf der veroeffentlichten Webseite gibt es keine Steuereinheit; nur mit ?sim=1 suchen.
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const { hostname, search } = window.location;
      if (hostname !== 'localhost' && !/[?&]sim=1/.test(search)) return undefined;
    }
    return startSimWatch(setSim);
  }, []);

  const goBack = useCallback(() => {
    if (screen === 'trip') {
      setScreen('list');
      return true;
    }
    return false;
  }, [screen]);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => sub.remove();
  }, [goBack]);

  const openTrip = (next, live) => {
    setTrip(next);
    setTripLive(live);
    setScreen('trip');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <StatusBar barStyle={scheme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={t.bg} />

      <View style={[s.header, { borderBottomColor: t.line }]}>
        {screen === 'trip' ? (
          <Pressable
            onPress={goBack}
            accessibilityRole="button"
            accessibilityLabel="Zurück zu den Verbindungen"
            style={s.back}
          >
            <Text style={[s.backArrow, { color: t.ink }]}>‹</Text>
            <Text style={[s.backText, { color: t.ink }]}>Verbindungen</Text>
          </Pressable>
        ) : (
          <Text style={[s.brand, { color: t.ink }]}>
            Free<Text style={{ color: t.accent }}>Seat</Text>
          </Text>
        )}

        <View style={s.spacer} />

        {sim || sourceLive !== null ? (
          <View style={s.badge}>
            <View
              style={[s.dot, { backgroundColor: sim ? t.accent : sourceLive ? t.free : t.bag }]}
              accessible={false}
            />
            <Text style={[s.badgeText, { color: t.muted }]}>
              {sim ? (sim.cameraServer ? 'Kamera verbunden' : 'Steuerung') : sourceLive ? 'Fahrplan live' : 'Offline'}
            </Text>
          </View>
        ) : null}
      </View>

      {screen === 'list' ? (
        <ConnectionsScreen t={t} onOpenTrip={openTrip} onSourceChange={setSourceLive} />
      ) : (
        <TripScreen t={t} trip={trip} live={tripLive} sim={sim} />
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: space.lg,
    borderBottomWidth: 1,
  },
  brand: { fontSize: 21, fontWeight: '800', letterSpacing: -0.3 },
  back: { flexDirection: 'row', alignItems: 'center', minHeight: TAP, gap: space.sm },
  backArrow: { fontSize: 28, fontWeight: '500', lineHeight: 30, marginTop: -3 },
  backText: { fontSize: 15, fontWeight: '700' },
  spacer: { flex: 1 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  badgeText: { fontSize: 12.5, fontWeight: '600' },
});
