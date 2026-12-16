# FreeSeat – Sicherheitskamera + KI-Erkennung (Simulation mit PyBullet)

Zeigt, wie FreeSeat in einem echten Zug zu sitzgenauen Daten kommen könnte. Genutzt werden die Videokameras, die heute schon in den Zügen hängen. Eine KI-Bilderkennung wie YOLO läuft direkt im Zug und erkennt pro Sitz, ob eine Person darauf sitzt oder ein Gegenstand darauf liegt. An die App geht nur der Status: frei, besetzt oder Gegenstand. Ein Bild verlässt den Zug nie.

![Kamera-Simulation](screenshot.png)

## Was passiert

1. PyBullet baut den Wagen nach, den man in der App geöffnet hat. Grundlage sind die echten Sitzpläne (FV-Dosto, Giruno, IC2000, Traverso).
2. Fahrgäste steigen an Halten ein und aus, setzen sich und legen Rucksäcke oder Jacken ab.
3. Die Sicherheitskameras an der Decke schauen auf die Sitze. Für jeden Bildpunkt sagt die «KI», was zu sehen ist: eine Person, ein Gegenstand oder nur der Sitz.
4. Jeder Bildpunkt wird dem Sitz zugeordnet, auf dem er liegt. Daraus ergibt sich der Status, der alle 0.3 s an die App geht. Dort steht über dem Sitzplan «Kamera live».

**Ehrlich:** In der Simulation übernimmt PyBullet die Rolle der KI. Es weiss genau, welches Objekt ein Bildpunkt zeigt, deshalb ist die Erkennung hier fehlerfrei. Ein echtes Modell macht Fehler, besonders wenn Personen sich gegenseitig verdecken. Ausserdem dienen die Kameras rechtlich der Sicherheit (Videoüberwachungsverordnung ÖV, VüV-ÖV). Eine Nutzung für die Auslastung müsste rechtlich geklärt werden.

## Starten (Windows)

Voraussetzung: **Python 3.12**. PyBullet hat für Windows keine fertigen Pakete und wird bei der Installation kompiliert. Dafür braucht es die **Visual Studio Build Tools** mit «Desktopentwicklung mit C++». Die Installation dauert 5–15 Minuten.

```
py -3.12 -m pip install pybullet numpy opencv-python
```

Danach in diesem Ordner auf `START_Kamera.bat` doppelklicken, oder:

```
py -3.12 kamera_sim.py
```

Der Browser öffnet die **Demo-Seite** <http://localhost:4000/demo>. Mit F11 wird sie zum Vollbild. Darauf sind Deckenkamera, 3D-Wagen, Wagenplan und die App nebeneinander, gemacht für einen grossen Bildschirm.

Das kleine PyBullet-Fenster bleibt dahinter offen. Nicht minimieren: Es berechnet die Bilder mit der Grafikkarte.

Unter macOS und Linux geht es genauso, mit `pip install pybullet numpy opencv-python` und `python3 kamera_sim.py`.

## Handys live (QR-Code)

Wer die FreeSeat-Webseite <https://thenix05.github.io/freeseat/> offen hat (z. B. über den QR-Code), sieht die Kamera live mit:
- Oben in der Verbindungsliste erscheint «LIVE-DEMO · Kamera im Zug». Antippen öffnet genau den Zug und Wagen, den die Kamera zeigt.
- Jede Änderung, z. B. Person hinsetzen, Rucksack hinlegen oder Halt, erscheint nach wenigen Sekunden auf allen Handys.
- Wird die Simulation beendet, fallen die Handys nach spätestens etwa 2.5 Minuten auf die normale Simulation zurück.

Der Weg führt über den kostenlosen Dienst ntfy.sh (Kanal `freeseat-g15-live`). Der erlaubt etwa 250 Nachrichten pro Tag. Darum sendet die Simulation nur bei Änderungen, höchstens alle 4 Sekunden, und sonst alle 75 Sekunden ein Lebenszeichen. Eigener Kanal: `--topic meinname`, dann die Handys mit `https://thenix05.github.io/freeseat/?live=meinname` öffnen. Ohne Handys: `--kein-handy`.

## Reservationen

Etwa 8 % der Sitze sind für eine Teilstrecke reserviert, z. B. «Winterthur – Wil SG». Die Halte kommen aus der Fahrt, die man in der App geöffnet hat. Im 3D-Wagen steht die Reservation über der Lehne. Im Kamerabild und in der App ist der Sitz grau mit Strecke: In der App den Sitz antippen. Ist eine Reservation gerade aktiv und der Sitz leer, gilt er als «reserviert». Bei jedem Halt beginnen und enden Reservationen, und die Reservierenden steigen ein und aus.

## Bedienung

| Was | Wie |
|---|---|
| Sitz ändern (frei → Person → Rucksack → frei) | Klick auf den Sitz im Kamerabild |
| andere Kamera | Klick auf den Wagenplan unten oder Pfeiltasten ← → |
| nächster Halt | Knopf «Halt» oder `H` |
| automatische Halte an/aus | Knopf «Auto-Halte» oder `A` (startet aus) |
| nur Status statt Kamerabild | Knopf «Nur Status» oder `P` |

In der App eine Verbindung suchen, z. B. Zürich HB → St. Gallen mit dem IC 1, und einen Wagen öffnen. Die Simulation baut genau diesen Wagen auf.

## Dateien

| Datei | Inhalt |
|---|---|
| `kamera_sim.py` | Simulation, KI-Auswertung (simuliert) und Webserver (Port 4000) |
| `demo.html` | Demo-Seite für den grossen Bildschirm |
| `plaene.json` | Sitzpläne FV-Dosto (Startwagen ohne App) |
| `web/` | fertig gebaute FreeSeat-Web-App, die der Server ausliefert |
| `START_Kamera.bat` | Start unter Windows, installiert fehlende Pakete |

`web/` neu bauen: `cd ../app && npx expo export -p web`, dann `dist/` nach `kamera/web/` kopieren.

Hinweis: Das ist eine Simulation, keine echte Kamera und kein echtes KI-Modell. Die Sitzbelegung in den anderen Wagen der App bleibt simuliert.

## Wenn das ntfy.sh-Limit erreicht ist (WLAN-Modus)

ntfy.sh erlaubt etwa 250 Nachrichten pro Tag. Ist das Limit erreicht, steht oben auf der Demo-Seite
«Handys: Tageslimit erreicht – hier klicken für WLAN-Modus». Ein Klick zeigt einen QR-Code mit der Adresse
des Laptops (`http://<IP>:4000/freeseat/?lan=1`). Handys im gleichen WLAN oder Hotspot holen den Stand dann
direkt vom Laptop, ohne Internetdienst und ohne Limit. Windows muss Python in der Firewall erlauben.

## Start auf dem Mac

Im Ordner `kamera` die Datei `START_Kamera.command` doppelklicken. Meldet macOS «nicht verifizierter Entwickler»:
Rechtsklick auf die Datei, «Öffnen», nochmals «Öffnen». Beim ersten Start werden die Xcode-Werkzeuge geprüft und
pybullet in einem eigenen Ordner `.venv` gebaut (5-15 Minuten). Am sichersten mit Python 3.12 von python.org.
Geht die Datei nicht per Doppelklick: Terminal öffnen, `bash ` tippen, die Datei ins Fenster ziehen, Enter.
