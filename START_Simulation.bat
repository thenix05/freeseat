@echo off
chcp 65001 >nul
title FreeSeat - Simulationssteuerung
cd /d "%~dp0sim"
echo Starte die Simulationssteuerung auf Port 4000 ...
echo Falls die Windows-Firewall fragt: Zugriff erlauben (auch fuer private Netzwerke).
echo Die Bedienung oeffnet sich gleich im Browser. Dieses Fenster offen lassen.
echo.
start "" http://localhost:4000
node server.js
pause
