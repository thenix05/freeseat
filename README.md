# FreeSeat

Sitzplatz-Finder für Schweizer Fernverkehrszüge.

## Schnellstart unter Windows

1. Node.js LTS (mindestens 22.13) installieren.
2. In der App **Expo Go** auf dem iPhone und auf dem Laptop mit demselben Expo-Konto anmelden (`Expo_Login.bat`).
3. `START_FreeSeat.bat` starten und den QR-Code mit der iPhone-Kamera scannen.
4. Optional: `START_Simulation.bat` startet die Steuereinheit. Die App findet sie automatisch über die IP des Laptops.

iPhone und Laptop müssen im selben WLAN sein (oder der Laptop im Hotspot des iPhones).

Stand der App: Expo SDK 58. Beim Start wird die nächste Station zum aktuellen Standort als Abfahrtsort gesetzt, Datum und Uhrzeit stehen auf jetzt. Jede Station der Schweiz lässt sich über die Suche von transport.opendata.ch wählen.

**Neu: Kamera-Simulation mit PyBullet** im Ordner [`kamera/`](kamera/). Sie zeigt, wie die bestehenden Sicherheitskameras im Zug mit einer KI-Erkennung jeden Sitz als frei, besetzt oder belegt mit Gegenstand erkennen und den Status live an die App schicken. Anleitung: [kamera/README.md](kamera/README.md).

`web/FreeSeat_IC1.html` ist der frühere Web-Prototyp mit simulierten Daten (Doppelklick, läuft ohne Server).

## Aufbau

Zwei getrennte Projekte:

| Ordner | Was es ist | Start |
|---|---|---|
| `app/` | Die App. React Native mit Expo. Läuft auf iOS, Android und im Browser. | `npm install && npm start` |
| `sim/` | Simulations-Steuereinheit. Eigenes Programm, nicht Teil der App. | `node server.js` |

Die App enthält **keine** Bedienelemente für die Simulation. Sie ist für sich
voll benutzbar. Die Steuereinheit greift von aussen ein, wenn sie läuft.

---

## Schnellstart

```bash
# 1 — App
cd app
npm install
npm start          # dann i für iOS, a für Android, w für Browser

# 2 — Steuereinheit, in einem zweiten Terminal (optional)
cd sim
node server.js     # Bedienung: http://localhost:4000
```

Für ein echtes Handy im selben Netz: in `app/src/config.js` `SIM_URL` auf die
IP des Rechners setzen, nicht `localhost`.

### Voraussetzung: Node 22.13 oder neuer

Expo SDK 58 verlangt mindestens Node 22.13. Prüfen mit `node -v`.
Ist es älter, von nodejs.org das **LTS 22** installieren. Nicht stattdessen
npm aktualisieren — npm 12 verlangt seinerseits Node 22 und löst das Problem
nicht. Das mitgelieferte npm des LTS reicht.

Falls `npm install` trotzdem wegen Versionen klemmt:

```bash
npx expo install --fix     # Expo setzt die zum SDK passenden Versionen
npm install --legacy-peer-deps   # Notausgang
```

---

## Woher die Daten kommen

Das ist der Kern des Entwurfs. Fünf Schichten, von echt zu erzeugt:

| # | Schicht | Quelle | Echt? |
|---|---|---|---|
| 1 | Verbindungen, Zeiten, Gleis | `GET /v1/connections` | **echt** |
| 2 | Auslastungsstufe je Klasse | `capacity1st`, `capacity2nd` (1 gering, 2 mittel, 3 hoch) | **echt** |
| 3 | Wagen, Sektor, Klasse, Speisewagen | `GET /v1/formation` | **echt** |
| 4 | Sitzzahl und Raster je Wagen | aus Typ und Klasse abgeleitet | angenommen |
| 5 | Zustand jedes einzelnen Sitzes | Generator | erzeugt |

API: `transport.opendata.ch`, dahinter `opentransportdata.swiss`. CORS ist
offen, ein Schlüssel ist nicht nötig. Die Quelle **muss** genannt werden, wenn
die Daten angezeigt werden — das steht in der App unter der Abfahrtsliste.

### Wie Schicht 5 trotzdem ehrlich bleibt

Sitzgenaue Belegung gibt es in keiner offenen Schnittstelle. Der Generator
erfindet sie aber nicht frei, sondern wird an Schicht 2 gebunden:

* Die Auslastungsstufe wird in einen Zielanteil übersetzt — 1 → 35 %, 2 → 65 %,
  3 → 88 %.
* Jedes Deck wird auf **genau diesen Anteil** gefüllt. Nachgerechnet über
  40 Durchläufe: Abweichung 0,2 bis 1,5 Prozentpunkte.
* Fensterplätze füllen sich zuerst, Gegenstände liegen nur herum, solange der
  Zug Luft hat.
* Alles hängt an einem Seed aus Fahrt-ID und Haltindex. Dieselbe Fahrt sieht
  auf jedem Gerät gleich aus und nach dem Neuladen wieder so.

Also: **Wie viele** Plätze besetzt sind, stimmt. **Welcher** Sitz besetzt ist,
ist erzeugt. Die App sagt das unter der Minimap auch so.

Liefert die Schnittstelle keinen Auslastungswert, wird der Füllgrad aus der
Tageszeit geschätzt und das ebenfalls angeschrieben.

---

## Aufbau der App

```
app/
  App.js                       zwei Ansichten, keine Tab-Leiste
  src/
    config.js                  SIM_URL, Startwerte
    theme.js                   Design-Tokens, Kontraste gegen WCAG 2.2 AA geprüft
    api/transport.js           API-Client mit Zeitlimit
    data/fallback.js           IC 1 und FV-Dosto als Rückfallebene
    sim/engine.js              Belegungsmodell
    sim/remote.js              fragt die Steuereinheit ab
    screens/ConnectionsScreen  Suche und Abfahrtsliste
    screens/TripScreen         Informationen · Empfehlung · Wagen · Minimap
    components/CoachStrip      Wagenband
    components/Minimap         Sitzplan
    components/States          Skeleton, Leerzustand, Fehlerzustand
```

Navigation: ein Zustand in `App.js`, zurück über den Pfeil oben links und die
Android-Zurücktaste. Keine Navigationsbibliothek, keine Tabs.

Die vier Systemzustände sind in beiden Ansichten umgesetzt: Skeleton beim
Laden, Leerzustand mit Handlungsvorschlag, Fehlerzustand mit Wiederholung,
und der geladene Zustand.

---

## Die Steuereinheit

Ein Node-Dienst ohne Abhängigkeiten plus eine Bedienoberfläche im Browser.
Die App fragt alle 1,5 Sekunden `/api/state` ab und übernimmt, was dort steht.

Steuerbar:

* **Auslastung erzwingen** — überschreibt den echten Wert, getrennt für 1. und 2. Klasse
* **Halt vor und zurück**, auch automatisch alle 3 Sekunden
* **Zustand der App** — geladen, lädt, leer, Fehler
* **Einzelne Sitze setzen** — Wagen-ID, Deck, Index, Zustand
* **Steuerung abgeben** — die App kehrt sofort zu den echten Daten zurück

Die Wagen-IDs sieht man im Panel unten im abgerufenen Zustand: bei Live-Daten
`c0`, `c1`, …, in der Rückfallebene `f1`, `f2`, …

Schnittstelle:

```
GET  /api/state      Zustand, den die App abruft
POST /api/command    {"type":"setLoad","load2nd":0.9}
                     {"type":"nextStop"} | {"type":"prevStop"} | {"type":"setStop","stopIndex":3}
                     {"type":"setAppState","appState":"error"}
                     {"type":"setSeat","coachId":"f4","deck":"upper","index":3,"state":2}
                     {"type":"clearSeats"}
POST /api/release    Steuerung abgeben
```

Solange die Steuereinheit aktiv ist, zeigt die App oben rechts «Steuerung»
statt «Live» oder «Simulation». Das ist Absicht: Niemand soll eine gesteuerte
Vorführung für echte Daten halten.

---

## Was hier nicht geprüft werden konnte

Die beiden Projekte sind in dieser Sitzung geschrieben, aber die App wurde
**nicht gebaut und nicht gestartet** — Paketinstallationen waren in dieser
Umgebung abgeschaltet. Geprüft ist:

* alle 15 Dateien syntaktisch, mit acorn und acorn-jsx
* das Belegungsmodell rechnerisch, siehe oben
* die Versionen in package.json mit semver gegen die Peer-Angaben von
  react-native 0.81.6
* die Steuereinheit vollständig im Betrieb: jeder Endpunkt, jeder Befehl, der
  Fehlerfall und die CORS-Kopfzeilen

Nicht geprüft sind Laufzeitfehler der App selbst und das Verhalten der echten
Schnittstelle. Rechnet beim ersten Start mit Nacharbeit.

---

Prototyp Gruppe 15, Klasse INA_4a, Module M241 und M245.
