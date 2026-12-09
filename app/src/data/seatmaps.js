/**
 * Echte Wagenplaene des FV-Dosto (RABe 502), abgelesen aus dem Wagenplan der
 * SBB-Sitzplatzreservation (sbb.ch, IC 1 St. Gallen - Zuerich HB, 10.12.2026).
 * Raster: x entlang des Wagens, y quer (0 = eine Fensterseite, 10 = andere).
 * Belegt ist hier nur die Anordnung; welche Sitze besetzt sind, erzeugt die App.
 */
import PLANS from './fvdosto.json';

export const PLAN_SOURCE = 'Wagenplan: SBB-Sitzplatzreservation, FV-Dosto (RABe 502)';

/** Wagentyp fuer einen Wagen der Formation bestimmen. */
export function planKeyForCoach(coach, coaches) {
  if (!coach || coach.kind === 'locomotive' || coach.kind === 'baggage') return null;
  if (coach.kind === 'restaurant') return 'WRB6(502)';
  if (coach.family) return 'Bt2(502)Fam';
  const num = parseInt(coach.number, 10);
  const n = Number.isFinite(num) ? ((num - 1) % 10) + 1 : null;
  const hasRestaurant = (coaches || []).some((c) => c.kind === 'restaurant');
  if (coach.travelClass === 1) {
    if (n === 1) return hasRestaurant ? 'ADt1(502)' : 'At1(502)';
    if (n === 3) return 'A7(502)';
    return 'A8(502)';
  }
  if (n === 4) return 'B6(502)';
  if (n === 5) return 'B5(502)';
  if (n === 7) return 'B3(502)';
  if (n === 8) return 'Bt2(502) -8/4';
  return 'B4(502)';
}

const cache = {};

/** Plan mit sortierten Sitzlisten je Deck. Index i im Belegungs-Array = seats[i]. */
export function getPlan(key) {
  if (!key || !PLANS[key]) return null;
  if (cache[key]) return cache[key];
  const raw = PLANS[key];
  const deck = (d) => {
    const seats = d.places.filter((p) => p.t === 'seat').sort((a, b) => parseInt(a.n, 10) - parseInt(b.n, 10));
    const bikes = d.places.filter((p) => p.t === 'bike');
    return { w: d.w, h: d.h, seats, bikes, areas: d.areas, services: d.services };
  };
  cache[key] = { key, name: raw.name, lower: deck(raw.lower), upper: deck(raw.upper) };
  return cache[key];
}
