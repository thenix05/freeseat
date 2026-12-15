/**
 * Live-Kamera fuer alle Handys.
 *
 * Die Kamera-Simulation (Ordner kamera, PyBullet) schickt ihren Stand ueber ntfy.sh.
 * Jede FreeSeat-Webseite hoert mit und zeigt die Sitze des Kamera-Wagens live an -
 * auch auf Handys, die nur den QR-Code gescannt haben.
 *
 * Nachricht: { on, ts, trip, tripObj, coach, label, k (Plan), d (Deck), cams, halt, s: {Sitz: Status}, r: {Sitz: "A – B"} }
 */

export const LIVE_STALE_S = 160;

export function liveTopic() {
  if (typeof window !== 'undefined' && window.location) {
    const m = /[?&]live=([A-Za-z0-9_-]{3,64})/.exec(window.location.search || '');
    if (m) return m[1];
  }
  return 'freeseat-g15-live';
}

/** Eindeutiger Schluessel einer Fahrt, damit die Kamera nur zum richtigen Zug passt. */
export function tripKey(trip) {
  if (!trip) return '';
  return `${trip.tripId || trip.id || ''}|${trip.departure != null ? trip.departure : ''}|${trip.product || ''}`;
}

export function isFresh(msg) {
  return !!(msg && msg.on && msg.ts && Date.now() / 1000 - msg.ts < LIVE_STALE_S);
}

function parse(raw) {
  try {
    const outer = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!outer || outer.event !== 'message' || !outer.message) return null;
    return JSON.parse(outer.message);
  } catch (e) {
    return null;
  }
}

/**
 * WLAN-Modus: Die Seite wurde direkt vom Laptop geladen (http://<IP>:4000/freeseat/?lan=1).
 * Dann holt das Handy den Stand direkt dort ab - ohne ntfy.sh und ohne Tageslimit.
 */
export function lanMode() {
  if (typeof window === 'undefined' || !window.location) return false;
  const { hostname, port, search, pathname } = window.location;
  if (/^(localhost|127\.0\.0\.1)$/.test(hostname)) return false;
  return /[?&]lan=1/.test(search || '') || (!!port && /^\/freeseat/.test(pathname || ''));
}

function lanPoller(onMsg) {
  const base = window.location.origin;
  const tick = async () => {
    try {
      const j = await fetch(`${base}/api/live`, { cache: 'no-store' }).then((r) => r.json());
      if (j && j.payload) onMsg(j.payload);
    } catch (e) {
      // Laptop kurz nicht erreichbar
    }
  };
  tick();
  const timer = setInterval(tick, 1500);
  return () => clearInterval(timer);
}

/** Startet das Mithoeren. onMsg(msg) bei jeder neuen Nachricht. Gibt eine Stopp-Funktion zurueck. */
export function subscribeLive(onMsg) {
  if (lanMode()) return lanPoller(onMsg);
  const topic = liveTopic();
  const base = `https://ntfy.sh/${topic}`;
  if (typeof EventSource === 'function') {
    let es = null;
    let stopped = false;
    let retry = null;
    const open = () => {
      if (stopped) return;
      es = new EventSource(`${base}/sse?since=latest`);
      es.onmessage = (e) => {
        const m = parse(e.data);
        if (m) onMsg(m);
      };
      es.onerror = () => {
        if (es) es.close();
        if (!stopped) retry = setTimeout(open, 8000);
      };
    };
    open();
    return () => {
      stopped = true;
      if (retry) clearTimeout(retry);
      if (es) es.close();
    };
  }
  // Ohne EventSource (z. B. Expo Go): selten abfragen, ntfy.sh begrenzt Anfragen.
  let timer = null;
  const poll = async () => {
    try {
      const txt = await fetch(`${base}/json?poll=1&since=latest`).then((r) => r.text());
      const lines = txt.trim().split('\n').filter(Boolean);
      if (lines.length) {
        const m = parse(lines[lines.length - 1]);
        if (m) onMsg(m);
      }
    } catch (e) {
      // still
    }
  };
  poll();
  timer = setInterval(poll, 15000);
  return () => clearInterval(timer);
}
