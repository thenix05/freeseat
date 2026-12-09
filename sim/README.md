# FreeSeat Simulations-Steuereinheit

Eigenes Programm, nicht Teil der App. Ohne Abhaengigkeiten.

    node server.js

Bedienung im Browser: http://localhost:4000

Die App fragt alle 1,5 Sekunden /api/state ab und uebernimmt, was hier
eingestellt ist. Laeuft dieser Dienst nicht, merkt die App davon nichts und
arbeitet mit den echten Daten weiter.

Siehe ../README.md fuer die vollstaendige Beschreibung.
