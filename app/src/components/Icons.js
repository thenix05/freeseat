import React from 'react';
import { View, Text } from 'react-native';

/**
 * Kleine Piktogramme aus einfachen Formen. Keine Emojis, keine zusaetzliche
 * Bibliothek: sieht auf iPhone, Android und im Browser gleich aus.
 */

export function Person({ size = 12, color, filled = true }) {
  const head = size * 0.38;
  const bodyW = size * 0.72;
  const bodyH = size * 0.5;
  const fill = filled ? color : 'transparent';
  return (
    <View style={{ width: size * 0.8, height: size, alignItems: 'center' }} accessible={false}>
      <View style={{ width: head, height: head, borderRadius: head / 2, backgroundColor: fill, borderWidth: 1.2, borderColor: color }} />
      <View
        style={{
          marginTop: size * 0.06,
          width: bodyW,
          height: bodyH,
          borderTopLeftRadius: bodyW / 2,
          borderTopRightRadius: bodyW / 2,
          backgroundColor: fill,
          borderWidth: 1.2,
          borderColor: color,
        }}
      />
    </View>
  );
}

/** Belegung wie in Fahrplan-Apps: drei Personen, 1 bis 3 gefuellt. */
export function Occupancy({ level, color, muted, size = 11 }) {
  return (
    <View style={{ flexDirection: 'row', gap: 1 }} accessible={false}>
      {[1, 2, 3].map((i) => (
        <Person key={i} size={size} color={level && i <= level ? color : muted} filled={!!level && i <= level} />
      ))}
    </View>
  );
}

export function Bike({ size = 16, color }) {
  const w = size * 0.42;
  return (
    <View style={{ width: size, height: size * 0.7, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }} accessible={false}>
      <View style={{ width: w, height: w, borderRadius: w / 2, borderWidth: 1.5, borderColor: color }} />
      <View style={{ position: 'absolute', left: w / 2, right: w / 2, bottom: w / 2, height: 1.5, backgroundColor: color }} />
      <View style={{ position: 'absolute', left: size / 2 - 1, bottom: w / 2, width: 1.5, height: size * 0.34, backgroundColor: color, transform: [{ rotate: '-20deg' }] }} />
      <View style={{ width: w, height: w, borderRadius: w / 2, borderWidth: 1.5, borderColor: color }} />
    </View>
  );
}

export function Wheelchair({ size = 16, color }) {
  const wheel = size * 0.62;
  return (
    <View style={{ width: size, height: size }} accessible={false}>
      <View style={{ position: 'absolute', left: size * 0.32, top: 0, width: size * 0.2, height: size * 0.2, borderRadius: size * 0.1, backgroundColor: color }} />
      <View style={{ position: 'absolute', left: size * 0.38, top: size * 0.24, width: 1.6, height: size * 0.4, backgroundColor: color }} />
      <View style={{ position: 'absolute', left: size * 0.38, top: size * 0.5, width: size * 0.42, height: 1.6, backgroundColor: color }} />
      <View style={{ position: 'absolute', left: 0, bottom: 0, width: wheel, height: wheel, borderRadius: wheel / 2, borderWidth: 1.5, borderColor: color }} />
    </View>
  );
}

export function Luggage({ size = 14, color }) {
  return (
    <View style={{ width: size * 0.8, height: size, alignItems: 'center' }} accessible={false}>
      <View style={{ width: size * 0.36, height: size * 0.22, borderWidth: 1.5, borderBottomWidth: 0, borderColor: color, borderTopLeftRadius: 2, borderTopRightRadius: 2 }} />
      <View style={{ width: size * 0.8, height: size * 0.72, borderWidth: 1.5, borderColor: color, borderRadius: 2.5 }} />
    </View>
  );
}

export function Pram({ size = 16, color }) {
  const r = size * 0.26;
  return (
    <View style={{ width: size, height: size * 0.85 }} accessible={false}>
      <View style={{ position: 'absolute', left: 0, top: 0, width: size * 0.8, height: size * 0.5, borderWidth: 1.5, borderColor: color, borderBottomLeftRadius: size * 0.4, borderBottomRightRadius: size * 0.4, borderTopLeftRadius: size * 0.4 }} />
      <View style={{ position: 'absolute', left: size * 0.08, bottom: 0, width: r, height: r, borderRadius: r / 2, borderWidth: 1.5, borderColor: color }} />
      <View style={{ position: 'absolute', left: size * 0.5, bottom: 0, width: r, height: r, borderRadius: r / 2, borderWidth: 1.5, borderColor: color }} />
    </View>
  );
}

export function Cutlery({ size = 14, color }) {
  return (
    <View style={{ width: size * 0.7, height: size, flexDirection: 'row', justifyContent: 'space-between' }} accessible={false}>
      <View style={{ alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', gap: 1 }}>
          {[0, 1, 2].map((i) => <View key={i} style={{ width: 1.2, height: size * 0.32, backgroundColor: color }} />)}
        </View>
        <View style={{ width: 1.8, height: size * 0.68, backgroundColor: color }} />
      </View>
      <View style={{ width: size * 0.22, height: size, backgroundColor: color, borderTopLeftRadius: size * 0.2, borderTopRightRadius: 1 }} />
    </View>
  );
}

/** Ortungssymbol: Ring mit Punkt und vier Strichen. */
export function Locate({ size = 18, color }) {
  const ring = size * 0.6;
  const off = (size - ring) / 2;
  return (
    <View style={{ width: size, height: size }} accessible={false}>
      <View style={{ position: 'absolute', left: off, top: off, width: ring, height: ring, borderRadius: ring / 2, borderWidth: 1.8, borderColor: color }} />
      <View style={{ position: 'absolute', left: size / 2 - 2, top: size / 2 - 2, width: 4, height: 4, borderRadius: 2, backgroundColor: color }} />
      <View style={{ position: 'absolute', left: size / 2 - 0.9, top: 0, width: 1.8, height: off + 1, backgroundColor: color }} />
      <View style={{ position: 'absolute', left: size / 2 - 0.9, bottom: 0, width: 1.8, height: off + 1, backgroundColor: color }} />
      <View style={{ position: 'absolute', top: size / 2 - 0.9, left: 0, height: 1.8, width: off + 1, backgroundColor: color }} />
      <View style={{ position: 'absolute', top: size / 2 - 0.9, right: 0, height: 1.8, width: off + 1, backgroundColor: color }} />
    </View>
  );
}

/** Kurzes Textsymbol, z. B. fuer Ruhezone oder Business. */
export function Tag({ text, color, size = 9 }) {
  return (
    <View style={{ borderWidth: 1, borderColor: color, borderRadius: 3, paddingHorizontal: 2 }} accessible={false}>
      <Text style={{ color, fontSize: size, fontWeight: '800' }}>{text}</Text>
    </View>
  );
}
