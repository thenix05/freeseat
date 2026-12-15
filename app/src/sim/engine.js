import { getPlan, planKeyForCoach } from '../data/seatmaps';
/**
 * Belegungsmodell.
 *
 * Die Schichten, von echt zu erzeugt:
 *   1. Verbindung, Zeiten, Gleis      -> echt, aus /v1/connections
 *   2. Auslastungsstufe je Klasse     -> echt, capacity1st / capacity2nd (1 gering, 2 mittel, 3 hoch)
 *   3. Wagen, Sektor, Klasse          -> echt, aus /v1/formation
 *   4. Sitzplaetze je Wagen           -> angenommen, aus Wagentyp und Klasse abgeleitet
 *   5. Zustand jedes einzelnen Sitzes -> erzeugt
 *
 * Schicht 5 ist nicht frei erfunden: Die Zahl der besetzten Sitze wird auf den
 * echten Auslastungsgrad aus Schicht 2 gezwungen. Nur die Frage, WELCHE Sitze
 * besetzt sind, beantwortet der Generator. Alles ist ueber den Seed
 * reproduzierbar: dieselbe Fahrt sieht auf jedem Geraet gleich aus.
 */

export const SEAT = { FREE: 0, TAKEN: 1, BAG: 2, RESERVED: 3 };
export const SEAT_NAME = ['frei', 'besetzt', 'Gegenstand', 'reserviert'];
export const SEAT_GLYPH = ['○', '●', '◆', 'R'];

/** Auslastungsstufe der API -> Anteil besetzter Sitze. */
export const LOAD_BY_CAPACITY = { 1: 0.35, 2: 0.65, 3: 0.88 };

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < String(str).length; i += 1) {
    h ^= String(str).charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Kleiner deterministischer Zufallsgenerator (mulberry32). */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Sitzraster aus einem Wagen der Formation ableiten.
 * Die API nennt Typ und Klasse, aber keine Sitzzahl - das hier ist eine Annahme.
 */
function windowFlags(layout, deck) {
  const plan = layout.planKey ? getPlan(layout.planKey) : null;
  if (!plan) return null;
  if (!plan[deck]) return null;
  return plan[deck].seats.map((p) => p.p.indexOf('W') > -1);
}

export function layoutForCoach(coach, coaches) {
  const plan = getPlan(planKeyForCoach(coach, coaches));
  if (plan && coach.kind === 'seating') {
    return { upper: [plan.upper ? plan.upper.seats.length : 0, 1], lower: [plan.lower.seats.length, 1], planKey: plan.key };
  }
  if (coach.kind !== 'seating') {
    return { upper: [0, 0], lower: [0, 0] };
  }
  // Nachgezeichnet nach dem FV-Dosto: Vis-a-vis-Gruppen, 1. Klasse 2+1, 2. Klasse 2+2.
  // Im Unterdeck braucht der Einstiegsbereich (Tueren, WC, Mehrzweckzone) Platz.
  if (coach.travelClass === 1) return { upper: [12, 3], lower: [8, 3] };
  return { upper: [12, 4], lower: [10, 4] };
}

function seatCount(layout) {
  return layout.upper[0] * layout.upper[1] + layout.lower[0] * layout.lower[1];
}

/** Fensterplaetze zuerst, dann Gang - mit etwas Streuung, damit es nicht wie ein Muster aussieht. */
function desirability(index, cols, rng) {
  const pos = index % cols;
  const isWindow = pos === 0 || pos === cols - 1;
  return (isWindow ? 1 : 0.55) + rng() * 0.45;
}

/**
 * Fuellt ein Deck so, dass genau `target` Anteil der Sitze besetzt ist.
 * Reservierte Sitze bleiben reserviert und zaehlen nicht als besetzt.
 */
function fillDeck(rows, cols, target, rng, reservedShare, windows) {
  const total = rows * cols;
  const seats = new Array(total).fill(SEAT.FREE);

  for (let i = 0; i < total; i += 1) {
    if (rng() < reservedShare) seats[i] = SEAT.RESERVED;
  }

  const open = [];
  for (let i = 0; i < total; i += 1) {
    if (seats[i] === SEAT.FREE) {
      const score = windows ? (windows[i] ? 1 : 0.55) + rng() * 0.45 : desirability(i, cols, rng);
      open.push({ i, score });
    }
  }
  open.sort((a, b) => b.score - a.score);

  const want = Math.min(open.length, Math.round(total * target));
  for (let k = 0; k < want; k += 1) seats[open[k].i] = SEAT.TAKEN;

  // Gegenstaende: nur wenn noch Luft ist. Voller Zug -> Taschen werden weggeraeumt.
  if (target < 0.72) {
    for (let k = want; k < open.length; k += 1) {
      if (rng() < 0.07) seats[open[k].i] = SEAT.BAG;
    }
  }
  return seats;
}

/**
 * Baut den Sitzzustand des ganzen Zuges.
 *
 * @param {object}   opts
 * @param {Array}    opts.coaches     Wagen aus der Formation (oder Rueckfallebene)
 * @param {number}   opts.seed        Seed, meist aus tripId + Haltindex
 * @param {number}   opts.load2nd     Zielauslastung 2. Klasse, 0..1
 * @param {number}   opts.load1st     Zielauslastung 1. Klasse, 0..1
 */
export function buildTrain({ coaches, seed, load2nd, load1st }) {
  const rng = makeRng(seed);
  const out = {};
  coaches.forEach((coach) => {
    if (coach.kind !== 'seating') return;
    const layout = layoutForCoach(coach, coaches);
    const base = coach.travelClass === 1 ? load1st : load2nd;
    // Jeder Wagen weicht etwas ab, im Mittel bleibt der echte Auslastungsgrad stehen.
    const target = Math.max(0.03, Math.min(0.97, base * (0.82 + rng() * 0.36)));
    const reservedShare = coach.travelClass === 1 ? 0.07 : 0.035;
    out[coach.id] = {
      upper: fillDeck(layout.upper[0], layout.upper[1], target, rng, reservedShare, windowFlags(layout, 'upper')),
      lower: fillDeck(layout.lower[0], layout.lower[1], target, rng, reservedShare, windowFlags(layout, 'lower')),
      layout,
    };
  });
  return out;
}

export function countDeck(seats) {
  const out = { free: 0, taken: 0, bag: 0, reserved: 0 };
  for (let i = 0; i < seats.length; i += 1) {
    if (seats[i] === SEAT.FREE) out.free += 1;
    else if (seats[i] === SEAT.TAKEN) out.taken += 1;
    else if (seats[i] === SEAT.BAG) out.bag += 1;
    else out.reserved += 1;
  }
  return out;
}

export function countCoach(train, coachId) {
  const entry = train[coachId];
  if (!entry) return { free: 0, taken: 0, bag: 0, reserved: 0, total: 0 };
  const a = countDeck(entry.upper);
  const b = countDeck(entry.lower);
  const sum = {
    free: a.free + b.free,
    taken: a.taken + b.taken,
    bag: a.bag + b.bag,
    reserved: a.reserved + b.reserved,
  };
  sum.total = sum.free + sum.taken + sum.bag + sum.reserved;
  return sum;
}

export function countTrain(train) {
  return Object.keys(train).reduce(
    (acc, id) => {
      const c = countCoach(train, id);
      acc.free += c.free;
      acc.taken += c.taken;
      acc.bag += c.bag;
      acc.reserved += c.reserved;
      acc.total += c.total;
      return acc;
    },
    { free: 0, taken: 0, bag: 0, reserved: 0, total: 0 },
  );
}

/** Wagen mit den meisten freien Plaetzen in der gewuenschten Klasse. */
export function recommend(train, coaches, travelClass) {
  let best = null;
  coaches.forEach((coach) => {
    if (coach.kind !== 'seating' || coach.travelClass !== travelClass) return;
    const n = countCoach(train, coach.id);
    if (!best || n.free > best.counts.free) {
      const entry = train[coach.id];
      const upper = countDeck(entry.upper);
      const lower = countDeck(entry.lower);
      best = {
        coach,
        counts: n,
        deck: !entry.upper || entry.upper.length === 0 ? 'single' : upper.free >= lower.free ? 'upper' : 'lower',
      };
    }
  });
  return best;
}

/** Overrides der Simulationssteuerung auf den erzeugten Zug legen. */
export function applyOverrides(train, overrides) {
  if (!overrides || !overrides.length) return train;
  const copy = {};
  Object.keys(train).forEach((id) => {
    copy[id] = {
      upper: train[id].upper.slice(),
      lower: train[id].lower.slice(),
      layout: train[id].layout,
    };
  });
  overrides.forEach((o) => {
    const entry = copy[o.coachId];
    if (!entry) return;
    const deck = o.deck === 'lower' ? entry.lower : entry.upper;
    if (o.index >= 0 && o.index < deck.length) deck[o.index] = o.state;
  });
  return copy;
}

/** Auslastungsstufe der API in einen Anteil umrechnen, sonst Tageszeit schaetzen. */
export function loadFromCapacity(capacity, departureMinutes) {
  if (capacity && LOAD_BY_CAPACITY[capacity]) {
    return { value: LOAD_BY_CAPACITY[capacity], real: true };
  }
  const hour = Math.floor((departureMinutes || 540) / 60);
  let v = 0.5;
  if (hour >= 7 && hour <= 8) v = 0.85;
  else if (hour >= 16 && hour <= 18) v = 0.8;
  else if (hour === 6 || hour === 9 || hour === 15 || hour === 19) v = 0.62;
  else if (hour >= 22 || hour < 6) v = 0.2;
  return { value: v, real: false };
}
