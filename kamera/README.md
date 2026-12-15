# FreeSeat – Deckenkamera-Simulation (PyBullet)

Zeigt, wie FreeSeat in einem echten Zug zu sitzgenauen Daten kommen könnte: Deckenkameras werten jeden Sitz direkt im Wagen aus. An die App geht nur der Status: frei, besetzt oder Gegenstand. Ein Bild wird nie verschickt.

![Kamera-Simulation](screenshot.png)

## Was passiert

1. PyBullet baut den Wagen nach, den man in der App geöffnet hat. Grundlage sind die echten Sitzpläne (FV-Dosto, Giruno, IC2000, Traverso).
2. Fahrgäste steigen an Halten ein und aus, setzen sich und legen Rucksäcke oder Jacken ab.
3. Deckenkameras über dem Gang messen ein Tiefenbild, wie eine 3D-Sicherheitskamera. Pro Sitz zählt die Höhe über dem Polster: über 0.92 m ist eine Person, über 0.52 m ein Gegenstand.
4. Der Status geht alle 0.5 s an die App. Dort steht über dem Sitzplan «Deckenkamera live».

Die Erkennung stimmt in Tests bei etwa 97 % der Sitze. Verdeckte Personen werden manchmal als Gegenstand erkannt.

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
| `kamera_sim.py` | Simulation, Auswertung und Webserver (Port 4000) |
| `demo.html` | Demo-Seite für den grossen Bildschirm |
| `plaene.json` | Sitzpläne FV-Dosto (Startwagen ohne App) |
| `web/` | fertig gebaute FreeSeat-Web-App, die der Server ausliefert |
| `START_Kamera.bat` | Start unter Windows, installiert fehlende Pakete |

`web/` neu bauen: `cd ../app && npx expo export -p web`, dann `dist/` nach `kamera/web/` kopieren.

Hinweis: Das ist eine Simulation, keine echte Kamera. Die Sitzbelegung in den anderen Wagen der App bleibt simuliert.
