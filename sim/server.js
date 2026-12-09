/**
 * FreeSeat Simulations-Steuereinheit.
 *
 * Laeuft getrennt von der App. Die App enthaelt keinerlei Bedienelemente fuer
 * die Simulation - sie fragt nur alle paar Sekunden diesen Dienst ab und
 * uebernimmt, was hier eingestellt ist. Ist der Dienst nicht erreichbar,
 * arbeitet die App ganz normal mit den echten Daten weiter.
 *
 * Ohne Abhaengigkeiten, reines Node.  Start:  node server.js
 *
 *   GET  /                Bedienoberflaeche im Browser
 *   GET  /api/state       aktueller Zustand (die App fragt das ab)
 *   POST /api/command     Befehl absetzen
 *   POST /api/release     Steuerung abgeben, App faellt auf echte Daten zurueck
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 4000);

const EMPTY = {
  active: false,
  load2nd: null,
  load1st: null,
  stopIndex: 0,
  appState: null,
  overrides: [],
};

let state = { ...EMPTY, version: 1, updatedAt: new Date().toISOString() };

function bump(patch) {
  state = {
    ...state,
    ...patch,
    version: state.version + 1,
    updatedAt: new Date().toISOString(),
  };
  return state;
}

function send(res, code, body, type = 'application/json') {
  const payload = type === 'application/json' ? JSON.stringify(body) : body;
  res.writeHead(code, {
    'Content-Type': `${type}; charset=utf-8`,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1e6) {
        reject(new Error('Anfrage zu gross'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (e) {
        reject(new Error('Kein gueltiges JSON'));
      }
    });
    req.on('error', reject);
  });
}

function clamp01(v) {
  const n = Number(v);
  if (Number.isNaN(n)) return null;
  return Math.max(0, Math.min(1, n));
}

function handleCommand(cmd) {
  switch (cmd.type) {
    case 'setLoad':
      return bump({
        active: true,
        load2nd: clamp01(cmd.load2nd),
        load1st: cmd.load1st == null ? state.load1st : clamp01(cmd.load1st),
      });
    case 'setStop':
      return bump({ active: true, stopIndex: Math.max(0, parseInt(cmd.stopIndex, 10) || 0) });
    case 'nextStop':
      return bump({ active: true, stopIndex: state.stopIndex + 1 });
    case 'prevStop':
      return bump({ active: true, stopIndex: Math.max(0, state.stopIndex - 1) });
    case 'setAppState': {
      const allowed = ['loaded', 'loading', 'empty', 'error'];
      const next = allowed.indexOf(cmd.appState) > -1 ? cmd.appState : null;
      return bump({ active: true, appState: next === 'loaded' ? null : next });
    }
    case 'setSeat': {
      const o = {
        coachId: String(cmd.coachId || ''),
        deck: cmd.deck === 'lower' ? 'lower' : 'upper',
        index: parseInt(cmd.index, 10),
        state: Math.max(0, Math.min(3, parseInt(cmd.state, 10) || 0)),
      };
      if (!o.coachId || Number.isNaN(o.index)) throw new Error('coachId und index noetig');
      const rest = state.overrides.filter(
        (x) => !(x.coachId === o.coachId && x.deck === o.deck && x.index === o.index),
      );
      return bump({ active: true, overrides: rest.concat([o]) });
    }
    case 'clearSeats':
      return bump({ active: true, overrides: [] });
    case 'release':
      return bump({ ...EMPTY });
    default:
      throw new Error(`Unbekannter Befehl: ${cmd.type}`);
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === 'OPTIONS') return send(res, 204, '');

  if (url.pathname === '/api/state' && req.method === 'GET') {
    return send(res, 200, state);
  }

  if (url.pathname === '/api/command' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      return send(res, 200, handleCommand(body));
    } catch (e) {
      return send(res, 400, { error: e.message });
    }
  }

  if (url.pathname === '/api/release' && req.method === 'POST') {
    return send(res, 200, bump({ ...EMPTY }));
  }

  if (url.pathname === '/' || url.pathname === '/index.html') {
    const file = path.join(__dirname, 'public', 'index.html');
    return fs.readFile(file, 'utf8', (err, html) => {
      if (err) return send(res, 500, { error: 'Oberflaeche fehlt' });
      send(res, 200, html, 'text/html');
    });
  }

  send(res, 404, { error: 'Nicht gefunden' });
});

server.listen(PORT, () => {
  console.log('');
  console.log('  FreeSeat Simulations-Steuereinheit');
  console.log(`  Bedienung:  http://localhost:${PORT}`);
  console.log(`  Zustand:    http://localhost:${PORT}/api/state`);
  console.log('');
  console.log('  Die App uebernimmt die Vorgaben, sobald sie den Dienst erreicht.');
  console.log('  Auf einem Geraet im selben Netz: SIM_URL in app/src/config.js');
  console.log('  auf die IP dieses Rechners setzen, nicht localhost.');
  console.log('');
});
