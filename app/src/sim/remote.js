/**
 * Verbindung zur Simulations-Steuereinheit (Projekt ../sim).
 *
 * Die App enthaelt bewusst KEINE Bedienelemente fuer die Simulation. Sie fragt
 * nur, ob eine Steuereinheit laeuft, und uebernimmt deren Vorgaben:
 *   loadFactor2nd / loadFactor1st  Auslastung erzwingen
 *   stopIndex                      an welchem Halt der Zug steht
 *   appState                       loaded | loading | empty | error
 *   overrides                      einzelne Sitze setzen
 *
 * Laeuft keine Steuereinheit, merkt die App davon nichts und arbeitet mit den
 * echten API-Daten weiter. Das ist der Normalfall.
 */

import { SIM_URL, SIM_POLL_MS } from '../config';

let timer = null;

async function readState() {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const abort = setTimeout(() => controller && controller.abort(), 2000);
  try {
    const res = await fetch(`${SIM_URL}/api/state`, {
      signal: controller ? controller.signal : undefined,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(abort);
  }
}

/**
 * Startet das Abfragen. Ruft `onChange(state | null)` bei jeder Aenderung auf.
 * null bedeutet: keine Steuereinheit erreichbar.
 */
export function startSimWatch(onChange) {
  let lastVersion = null;
  let wasConnected = false;

  const tick = async () => {
    try {
      const state = await readState();
      if (state.version !== lastVersion) {
        lastVersion = state.version;
        wasConnected = true;
        onChange(state);
      }
    } catch (e) {
      if (wasConnected) {
        wasConnected = false;
        lastVersion = null;
        onChange(null);
      }
    }
  };

  tick();
  timer = setInterval(tick, SIM_POLL_MS);
  return () => {
    if (timer) clearInterval(timer);
    timer = null;
  };
}
