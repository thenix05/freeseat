#!/bin/bash
# FreeSeat Deckenkamera-Simulation fuer macOS (Doppelklick im Finder)
cd "$(dirname "$0")" || exit 1
echo "============================================================"
echo " FreeSeat Deckenkamera-Simulation (PyBullet) - macOS"
echo "============================================================"

# 1) Xcode-Werkzeuge: pybullet wird auf dem Mac aus dem Quellcode gebaut
if ! xcode-select -p >/dev/null 2>&1; then
  echo "Die Xcode-Entwicklerwerkzeuge fehlen. Ein Fenster zur Installation öffnet sich."
  echo "Nach der Installation dieses Skript nochmals starten."
  xcode-select --install
  read -r -p "Enter zum Schliessen ..."
  exit 1
fi

# 2) Python suchen (3.12 bevorzugt, pybullet baut damit am sichersten)
PY=""
for c in python3.12 python3.11 python3.10 python3; do
  if command -v "$c" >/dev/null 2>&1; then PY="$c"; break; fi
done
if [ -z "$PY" ]; then
  echo "Python 3 fehlt. Bitte von https://www.python.org/downloads/macos/ installieren (Version 3.12)."
  read -r -p "Enter zum Schliessen ..."
  exit 1
fi
echo "Python: $($PY --version)"

# 3) Eigene Umgebung im Ordner (.venv), damit nichts am System geändert wird
if [ ! -x ".venv/bin/python" ]; then
  "$PY" -m venv .venv || { echo "venv konnte nicht erstellt werden."; read -r -p "Enter ..."; exit 1; }
fi
VPY=".venv/bin/python"

if ! "$VPY" -c "import pybullet, numpy, cv2, qrcode" >/dev/null 2>&1; then
  echo "PyBullet, NumPy, OpenCV oder qrcode fehlt - wird jetzt installiert."
  echo "PyBullet wird für den Mac gebaut, das kann 5-15 Minuten dauern."
  "$VPY" -m pip install --upgrade pip
  "$VPY" -m pip install pybullet numpy opencv-python qrcode || {
    echo "Installation fehlgeschlagen. Tipp: Python 3.12 von python.org installieren und nochmals starten."
    read -r -p "Enter zum Schliessen ..."
    exit 1
  }
fi

# 4) Starten (Demo-Seite öffnet sich im Browser)
"$VPY" kamera_sim.py "$@"
read -r -p "Simulation beendet. Enter zum Schliessen ..."
