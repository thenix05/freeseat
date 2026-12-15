@echo off
chcp 65001 >nul
title FreeSeat Deckenkamera-Simulation
cd /d "%~dp0"
echo ============================================================
echo  FreeSeat Deckenkamera-Simulation (PyBullet)
echo ============================================================
py -3.12 -c "import pybullet, numpy, cv2" 2>nul
if errorlevel 1 (
  echo PyBullet, NumPy oder OpenCV fehlt - wird jetzt installiert.
  echo PyBullet wird fuer Windows kompiliert, das kann 5-15 Minuten dauern.
  py -3.12 -m pip install pybullet numpy opencv-python
)
py -3.12 -c "import qrcode" 2>nul
if errorlevel 1 py -3.12 -m pip install qrcode
py -3.12 kamera_sim.py
pause
