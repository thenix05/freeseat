/**
 * Client fuer transport.opendata.ch (Schweizer oeV).
 * Quelle der Daten: opentransportdata.swiss - muss bei Anzeige genannt werden.
 *
 * Genutzte Endpunkte:
 *   GET /v1/connections  Verbindungen, Zeiten, Gleis, capacity1st / capacity2nd
 *   GET /v1/formation    Wagenreihung mit Sektor, Nummer, Typ, Klassen
 */

const BASE = 'https://transport.opendata.ch/v1';
const TIMEOUT_MS = 8000;

function query(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`)
    .join('&');
}

async function get(path, params) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => controller && controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${BASE}${path}?${query(params)}`, {
      signal: controller ? controller.signal : undefined,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function minutesFromIso(iso) {
  if (!iso) return null;
  const m = /T(\d{2}):(\d{2})/.exec(iso);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function parseDuration(text) {
  const m = /(?:(\d+)d)?(\d{2}):(\d{2}):(\d{2})/.exec(text || '');
  if (!m) return null;
  return Number(m[1] || 0) * 1440 + Number(m[2]) * 60 + Number(m[3]);
}

function toCapacity(value) {
  const n = parseInt(value, 10);
  return n === 1 || n === 2 || n === 3 ? n : null;
}

export function formatMinutes(total) {
  const m = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function formatDuration(mins) {
  if (mins == null) return '-';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

function mapJourney(connection) {
  const sections = connection.sections || [];
  for (let i = 0; i < sections.length; i += 1) {
    if (sections[i].journey) return sections[i].journey;
  }
  return null;
}

function mapStops(journey) {
  if (!journey || !journey.passList || journey.passList.length < 2) return null;
  const list = [];
  journey.passList.forEach((p) => {
    const t = minutesFromIso(p.departure) || minutesFromIso(p.arrival);
    if (t == null || !p.station || !p.station.name) return;
    list.push({ name: p.station.name, minutes: t, platform: p.platform || null });
  });
  return list.length >= 2 ? list : null;
}

function mapConnection(c) {
  const departure = minutesFromIso(c.from && c.from.departure);
  const arrival = minutesFromIso(c.to && c.to.arrival);
  if (departure == null || arrival == null) return null;
  const journey = mapJourney(c);
  return {
    id: `${departure}-${(c.products && c.products[0]) || 'x'}`,
    departure,
    arrival,
    duration: parseDuration(c.duration) || ((arrival - departure + 1440) % 1440),
    operator: journey && journey.operator ? String(journey.operator) : null,
    product: (c.products && c.products[0]) || (journey ? `${journey.category} ${journey.number || ''}`.trim() : 'Zug'),
    platform: (c.from && c.from.platform) || null,
    arrPlatform: (c.to && c.to.platform) || null,
    fromName: (c.from && c.from.station && c.from.station.name) || null,
    fromLat: c.from && c.from.station && c.from.station.coordinate ? c.from.station.coordinate.x : null,
    fromLon: c.from && c.from.station && c.from.station.coordinate ? c.from.station.coordinate.y : null,
    toName: (c.to && c.to.station && c.to.station.name) || null,
    direction: journey && journey.to ? String(journey.to) : null,
    delay: c.from && typeof c.from.delay === 'number' && c.from.delay > 0 ? c.from.delay : null,
    transfers: typeof c.transfers === 'number' ? c.transfers : null,
    capacity1st: toCapacity(c.capacity1st),
    capacity2nd: toCapacity(c.capacity2nd),
    tripId: journey ? (journey.trip && journey.trip.id) || journey.tripId || journey.id || null : null,
    tripDate: journey && journey.trip && journey.trip.date ? journey.trip.date : null,
    stops: mapStops(journey),
    live: true,
  };
}

export async function fetchConnections({ from, to, date, time, limit = 6 }) {
  const json = await get('/connections', {
    from,
    to,
    date,
    time,
    limit,
    'transportations[]': 'train',
  });
  const list = [];
  (json.connections || []).forEach((c) => {
    const mapped = mapConnection(c);
    if (mapped) list.push(mapped);
  });
  return list;
}

/** Wagenreihung. Status kann 'pending' sein - dann ist sie noch nicht veroeffentlicht. */
export async function fetchFormation({ tripId, date, station }) {
  if (!tripId) throw new Error('Keine trip id');
  const json = await get('/formation', { id: tripId, date });
  if (!json || json.status !== 'available') {
    throw new Error(`Formation ${json ? json.status : 'unbekannt'}`);
  }
  const all = json.stops || [];
  const stop = all.find((st) => st && st.coaches && st.station && station && st.station.name === station) || all[0];
  if (!stop || !stop.coaches) throw new Error('Keine Wagen in der Antwort');

  const coaches = [];
  stop.coaches.forEach((c, i) => {
    const type = String(c.type || '').toLowerCase();
    const classes = (c.classes || []).map(String).join('');
    const isRestaurant = /restaurant|bistro|dining/.test(type);
    const isBaggage = /baggage|luggage/.test(type);
    const offers = Array.isArray(c.offers) ? c.offers.map(String) : [];
    const isLoco = /locomotive|traction|power/.test(type);
    const firstOnly = classes.indexOf('1') > -1 && classes.indexOf('2') < 0;
    coaches.push({
      id: `c${i}`,
      number: c.number || null,
      sector: c.sector || null,
      travelClass: isRestaurant || isLoco ? 0 : firstOnly ? 1 : 2,
      kind: isLoco ? 'locomotive' : isRestaurant ? 'restaurant' : isBaggage ? 'baggage' : 'seating',
      label: isLoco ? 'Triebkopf' : isRestaurant ? 'Speisewagen' : isBaggage ? 'Gepäckwagen' : firstOnly ? '1. Klasse' : type === 'family' ? 'Familienwagen' : '2. Klasse',
      family: type === 'family',
      offers,
      lowFloor: offers.indexOf('lowFloor') > -1,
      atEnd: !!(c.noPassageAhead || c.noPassageBehind),
      noPassageAhead: !!c.noPassageAhead,
      noPassageBehind: !!c.noPassageBehind,
      position: c.position || i + 1,
    });
  });
  if (coaches.filter((c) => c.kind === 'seating').length < 2) {
    throw new Error('Zu wenige Sitzwagen');
  }
  return { coaches, updated: json.updated || null };
}

/** Stationen fuer die Suche (Autovervollstaendigung). */
export async function searchStations(text) {
  const json = await get('/locations', { query: text, type: 'station' });
  return (json.stations || [])
    .filter((s) => s && s.name && s.id && s.icon === 'train')
    .slice(0, 8)
    .map((s) => s.name);
}

/** Naechste Station zu einer Position. Achtung: bei dieser API ist x = Breite, y = Laenge. */
export async function nearestStation(lat, lon) {
  const json = await get('/locations', { x: lat, y: lon, type: 'station' });
  const list = (json.stations || []).filter((s) => s && s.name && s.id && s.icon === 'train');
  return list.length ? list[0].name : null;
}
