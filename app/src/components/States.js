import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { space, radius, TAP } from '../theme';

/** Ladezustand: Platzhalterbloecke statt Spinner. */
export function Skeleton({ t, lines = 3, height = 74 }) {
  return (
    <View accessibilityLabel="Daten werden geladen">
      {Array.from({ length: lines }).map((_, i) => (
        <View
          key={i}
          style={{
            height,
            borderRadius: radius.md,
            backgroundColor: t.skeleton,
            marginBottom: space.sm,
          }}
        />
      ))}
    </View>
  );
}

/** Leerzustand und Fehlerzustand teilen sich dieselbe Form. */
export function Notice({ t, title, body, actionLabel, onAction, tone = 'neutral' }) {
  return (
    <View style={[s.box, { backgroundColor: t.surface }]}>
      <Text style={[s.title, { color: tone === 'error' ? t.taken : t.ink }]}>{title}</Text>
      <Text style={[s.body, { color: t.muted }]}>{body}</Text>
      {actionLabel ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          style={[s.btn, { backgroundColor: t.ink }]}
        >
          <Text style={[s.btnText, { color: t.bg }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  box: { borderRadius: radius.lg, padding: space.xl, alignItems: 'center' },
  title: { fontSize: 19, fontWeight: '700', marginBottom: space.xs, textAlign: 'center' },
  body: { fontSize: 14.5, textAlign: 'center', marginBottom: space.lg, maxWidth: 420 },
  btn: {
    minHeight: TAP,
    paddingHorizontal: space.xl,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { fontSize: 14.5, fontWeight: '700' },
});
