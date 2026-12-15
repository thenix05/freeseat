/**
 * Echte Wagenplaene aus der SBB-Sitzplatzreservation (sbb.ch), ausgelesen am 9.12.2026:
 *  - FV-Dosto (RABe 502)      IC 1 St. Gallen - Zuerich HB
 *  - Giruno (RABe 501)        IC 2 Arth-Goldau - Lugano
 *  - IC2000 + EW IV           IC 8 Zuerich HB - Brig
 *  - Traverso (SOB FLIRT)     IR 46 Zuerich HB - Arth-Goldau
 * Raster: x entlang des Wagens, y quer. Belegt ist nur die Anordnung;
 * welche Sitze besetzt sind, erzeugt die App.
 */
import FV from './fvdosto.json';
import MORE from './moreplans.json';

const FAMILY_LABEL = {
  fvdosto: 'FV-Dosto (RABe 502)',
  giruno: 'Giruno (RABe 501)',
  ic2000: 'IC2000 / EW IV',
  traverso: 'Traverso (SOB)',
};
const FAM_OF_TAG = { 'AG-LUG': 'giruno', IC8: 'ic2000', IR46: 'traverso' };

export const PLAN_SOURCE = 'Wagenplan: SBB-Sitzplatzreservation';

function hasDriver(deck) {
  return !!deck && deck.areas.some((a) => a.k === 'DRIVER_AREA');
}

/** Alle Wagentypen, gruppiert nach Zugfamilie. */
const FAMILIES = (() => {
  const out = { fvdosto: [], giruno: [], ic2000: [], traverso: [] };
  Object.keys(FV).forEach((k) => {
    const t = FV[k];
    out.fvdosto.push({ key: `fvdosto|${k}`, fam: 'fvdosto', short: k, raw: t });
  });
  Object.keys(MORE).forEach((k) => {
    const t = MORE[k];
    const fam = FAM_OF_TAG[t.fam];
    if (!fam) return;
    out[fam].push({ key: `${fam}|${t.name}`, fam, short: t.name.split(' - ')[0], raw: t });
  });
  Object.values(out).forEach((list) =>
    list.forEach((e) => {
      const r = e.raw;
      const name = `${e.short} ${r.name || ''}`;
      const decks = [r.lower, r.upper].filter(Boolean);
      const seats = decks.reduce((a, d) => a + d.places.filter((p) => p.t === 'seat').length, 0);
      const firstSeats = decks.reduce((a, d) => a + d.places.filter((p) => p.t === 'seat' && p.c === 1).length, 0);
      e.restaurant = /^WR|WRB/.test(e.short);
      e.family = /Fam/.test(name);
      e.driving = decks.some(hasDriver);
      e.firstClass = seats > 0 && firstSeats / seats > 0.5;
      e.bikes = decks.reduce((a, d) => a + d.places.filter((p) => p.t === 'bike').length, 0);
      e.seats = seats;
    }),
  );
  return out;
})();

const BY_KEY = {};
Object.values(FAMILIES).forEach((list) => list.forEach((e) => (BY_KEY[e.key] = e)));

/** Zugfamilie aus Linie und Betreiber ableiten (die offene Schnittstelle nennt den Fahrzeugtyp nicht). */
export function familyForTrip(trip) {
  const product = String((trip && trip.product) || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const operator = String((trip && trip.operator) || '').toUpperCase();
  const m = product.match(/^([A-Z]+)\s?(\d+)?/);
  const cat = m ? m[1] : '';
  const line = m && m[2] ? parseInt(m[2], 10) : null;
  const isSBB = operator === '' || /^SBB/.test(operator);
  if (operator.indexOf('SOB') > -1 || (cat === 'IR' && line === 46) || product === 'VAE') return 'traverso';
  if (cat === 'EC') return 'giruno';
  if (cat === 'IC' && (line === 2 || line === 21)) return 'giruno';
  if (cat === 'IR' && (line === 26)) return 'giruno';
  if (cat === 'IC' && (line === 1 || line === 5 || line === 51)) return 'fvdosto';
  if (cat === 'IC' && (line === 3 || line === 6 || line === 61 || line === 8)) return 'ic2000';
  if (cat === 'IR' && (line === 13 || line === 16 || line === 17 || line === 27 || line === 35 || line === 37 || line === 57 || line === 65 || line === 95)) return 'fvdosto';
  if ((cat === 'IR' || cat === 'IC') && isSBB) return 'ic2000';
  // Regional- und S-Bahn-Verkehr: Die meisten Zuege sind einstoeckig (FLIRT, GTW, Tango, Schmalspur).
  // Doppelstoeckig fahren vor allem die SBB-S-Bahn im Raum Zuerich (HVZ/DTZ) und die BLS-S1 (MUTZ).
  const lat = trip && Number(trip.fromLat), lon = trip && Number(trip.fromLon);
  const inZuerich = Number.isFinite(lat) && Number.isFinite(lon) && lat > 47.15 && lat < 47.72 && lon > 8.35 && lon < 8.98;
  if (isSBB && (cat === 'S' || cat === 'SN') && inZuerich) return 'ic2000';
  if (isSBB && cat === 'RE' && inZuerich) return 'ic2000';
  if (operator.indexOf('BLS') > -1 && cat === 'S' && line === 1) return 'ic2000';
  return 'traverso';
}

export function familyLabel(fam) {
  return FAMILY_LABEL[fam] || fam;
}

/** Ist der Plan fuer diesen Zug echt (reservierbare Linie) oder nur der eines aehnlichen Zugs? */
export function isExactFamily(trip) {
  const product = String((trip && trip.product) || '').toUpperCase();
  return /^(IC|EC)\s?\d*/.test(product) || /^IR\s?46/.test(product);
}

function pick(list, n) {
  if (!list.length) return null;
  const i = Number.isFinite(n) ? Math.abs(n) % list.length : 0;
  return list[i];
}

/** FV-Dosto: Reihenfolge der Wagen ist fest, darum nach Wagennummer. */
function fvKey(coach, coaches) {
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

/** Wagentyp fuer einen Wagen der Formation bestimmen. */
export function planKeyForCoach(coach, coaches) {
  if (!coach || coach.kind === 'locomotive' || coach.kind === 'baggage') return null;
  const fam = coach.planFamily || 'fvdosto';
  if (fam === 'fvdosto') return `fvdosto|${fvKey(coach, coaches)}`;

  const list = FAMILIES[fam] || [];
  const num = parseInt(coach.number, 10);
  const n = Number.isFinite(num) ? num : coach.position || 0;
  if (coach.kind === 'restaurant') {
    const r = list.find((e) => e.restaurant);
    if (r) return r.key;
  }
  if (coach.family) {
    const f = list.find((e) => e.family);
    if (f) return f.key;
  }
  const first = coach.travelClass === 1;
  const pool = list.filter((e) => !e.restaurant && !e.family && e.firstClass === first);
  if (coach.atEnd) {
    const d = pool.find((e) => e.driving);
    if (d) return d.key;
  }
  const wantsBike = (coach.offers || []).indexOf('bicycle') > -1;
  const inner = pool.filter((e) => !e.driving);
  const withBike = inner.filter((e) => e.bikes > 0);
  const chosen = (wantsBike && pick(withBike, n)) || pick(inner, n) || pick(pool, n) || pick(list, n);
  return chosen ? chosen.key : null;
}

const cache = {};

/** Plan mit sortierten Sitzlisten je Deck. Index i im Belegungs-Array = seats[i]. */
export function getPlan(key) {
  if (!key || !BY_KEY[key]) return null;
  if (cache[key]) return cache[key];
  const e = BY_KEY[key];
  const deck = (d) => {
    if (!d) return null;
    const seats = d.places.filter((p) => p.t === 'seat').sort((a, b) => parseInt(a.n, 10) - parseInt(b.n, 10));
    const bikes = d.places.filter((p) => p.t === 'bike');
    return { w: d.w, h: d.h, seats, bikes, areas: d.areas, services: d.services };
  };
  const empty = { w: 0, h: 10, seats: [], bikes: [], areas: [], services: [] };
  cache[key] = {
    key,
    fam: e.fam,
    famLabel: familyLabel(e.fam),
    name: e.short,
    lower: deck(e.raw.lower) || empty,
    upper: deck(e.raw.upper) || null,
  };
  return cache[key];
}
