@echo off
chcp 65001 >nul
title FreeSeat - Expo
cd /d "%~dp0app"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js fehlt. Bitte von https://nodejs.org die LTS-Version installieren und dieses Skript nochmals starten.
  pause
  exit /b 1
)
echo Node-Version:
node -v
if 1==1 (
  echo.
  echo Pruefe und installiere Pakete ...
  call npm install --no-audit --no-fund
)
echo.
echo Gleich erscheint ein QR-Code. Mit der iPhone-Kamera scannen, dann oeffnet Expo Go die App.
echo iPhone und Laptop muessen im gleichen WLAN oder Hotspot sein.
echo.
call npx expo start
pause
