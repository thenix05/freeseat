@echo off
chcp 65001 >nul
title Expo Login
cd /d "%~dp0app"
echo Melde dich mit deinem Expo-Konto an (E-Mail/Benutzername und Passwort).
echo Noch kein Konto? Gratis erstellen auf https://expo.dev/signup
echo.
call npx expo login
echo.
echo Fertig. Fenster schliessen und START_FreeSeat.bat neu starten.
pause
