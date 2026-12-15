/**
 * Rueckfallebene, wenn die API nicht erreichbar ist.
 * Alles hier ist nachgebildet, nicht live: Halte und Zeiten sind an den
 * Fahrplan des IC 1 angelehnt und gerundet, die Wagenreihung an den FV-Dosto
 * (Bombardier Twindexx Swiss Express). Die Intercity-Ausfuehrung IC 200 mit
 * Speisewagen heisst RABDe 502; RABe 502 ohne D sind die InterRegio.
 */

export const STATIONS = [
  { id: 'gva', name: 'Genève-Aéroport', minutes: 402 },
  { id: 'ge', name: 'Genève', minutes: 410 },
  { id: 'ny', name: 'Nyon', minutes: 424 },
  { id: 'mo', name: 'Morges', minutes: 436 },
  { id: 'ls', name: 'Lausanne', minutes: 448 },
  { id: 'fr', name: 'Fribourg', minutes: 479 },
  { id: 'bn', name: 'Bern', minutes: 501 },
  { id: 'ol', name: 'Olten', minutes: 529 },
  { id: 'zh', name: 'Zürich HB', minutes: 559 },
  { id: 'zhf', name: 'Zürich Flughafen', minutes: 572 },
  { id: 'wt', name: 'Winterthur', minutes: 583 },
  { id: 'wil', name: 'Wil SG', minutes: 600 },
  { id: 'sg', name: 'St. Gallen', minutes: 617 },
];

export const FALLBACK_COACHES = [
  { id: 'f0', number: null, sector: 'A', travelClass: 0, kind: 'locomotive', label: 'Triebkopf' },
  { id: 'f1', number: '1', sector: 'A', travelClass: 1, kind: 'seating', label: '1. Klasse' },
  { id: 'f2', number: '2', sector: 'A', travelClass: 1, kind: 'seating', label: '1. Klasse' },
  { id: 'f3', number: '3', sector: 'B', travelClass: 0, kind: 'restaurant', label: 'Speisewagen' },
  { id: 'f4', number: '4', sector: 'B', travelClass: 2, kind: 'seating', label: '2. Klasse' },
  { id: 'f5', number: '5', sector: 'C', travelClass: 2, kind: 'seating', label: '2. Klasse' },
  { id: 'f6', number: '6', sector: 'C', travelClass: 2, kind: 'seating', label: '2. Klasse' },
  { id: 'f7', number: '7', sector: 'D', travelClass: 2, kind: 'seating', label: '2. Klasse' },
  { id: 'f8', number: '8', sector: 'D', travelClass: 2, kind: 'seating', label: '2. Klasse' },
];

/** Regionalzug ohne Zugbildungsdaten: kleiner einstöckiger Zug, ohne erfundene Sektoren. */
export const FALLBACK_REGIONAL = [
  { id: 'r1', number: null, sector: null, travelClass: 2, kind: 'seating', label: '2. Klasse', atEnd: true, noPassageAhead: true },
  { id: 'r2', number: null, sector: null, travelClass: 2, kind: 'seating', label: '1./2. Klasse' },
  { id: 'r3', number: null, sector: null, travelClass: 2, kind: 'seating', label: '2. Klasse', atEnd: true, noPassageBehind: true },
];

export function stationByName(name) {
  return STATIONS.find((s) => s.name === name) || null;
}

function segment(fromName, toName) {
  const a = STATIONS.findIndex((s) => s.name === fromName);
  const b = STATIONS.findIndex((s) => s.name === toName);
  if (a < 0 || b < 0 || a === b) return [];
  return a < b ? STATIONS.slice(a, b + 1) : STATIONS.slice(b, a + 1).slice().reverse();
}

/** Nachgebildete Abfahrten im Stundentakt ab der gewuenschten Zeit. */
export function fallbackConnections({ from, to, time, limit = 6 }) {
  const stops = segment(from, to);
  if (stops.length < 2) return [];

  const baseDep = stops[0].minutes;
  const ride = Math.abs(stops[stops.length - 1].minutes - baseDep);
  const wantParts = String(time || '09:00').split(':');
  const want = Number(wantParts[0]) * 60 + Number(wantParts[1] || 0);

  const out = [];
  for (let k = 0; out.length < limit && k < 24; k += 1) {
    const dep = (baseDep % 60) + (Math.floor(want / 60) + k) * 60;
    if (dep < want) continue;
    if (dep >= 1440) break;
    const offset = dep - baseDep;
    out.push({
      id: `fb-${dep}`,
      departure: dep,
      arrival: dep + ride,
      duration: ride,
      product: 'IC 1',
      platform: null,
      fromName: stops[0].name,
      toName: stops[stops.length - 1].name,
      transfers: 0,
      capacity1st: null,
      capacity2nd: null,
      tripId: null,
      stops: stops.map((s) => ({ name: s.name, minutes: s.minutes + offset, platform: null })),
      live: false,
    });
  }
  return out;
}
