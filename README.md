# Wizard-Zähler

Eine responsive Web-App (PWA) zum Zählen beim Kartenspiel **Wizard**: Ansagen, Stiche und Punkte für 3 bis 6 Spieler. Für Handy, Tablet und Desktop, hoch- und querformat. Nach dem ersten Laden funktioniert sie offline und lässt sich auf den Startbildschirm legen.

## Funktionen

- **Spieler** 3 bis 6, mit Namen und Reihenfolge. Jede Sitzposition hat eine feste Farbe
- **Ablauf pro Runde**: Ansagen (Schätzungen) → Stiche → Auswertung mit Punkten je Spieler
- **Wertung** nach Standardregeln: richtige Ansage 20 + 10 je Stich, falsche Ansage −10 je Abweichung
- **Runden** werden automatisch berechnet (60 ÷ Spielerzahl, höchstens 20)
- **Geber** wechselt pro Runde; der Geber sagt zuletzt an, wie in der Spielanleitung
- **Stichprüfung**: Die Summe der Stiche muss die Kartenzahl ergeben, sonst zeigt die Anzeige, wie viele zu viel oder zu wenig sind
- **Zwischenstand immer sichtbar**: Kopf mit Rangliste aller Spieler bleibt beim Scrollen oben. Die laufende Runde zeigt Ansage und Stiche live
- **Verlauf** aller Runden mit Punkten, auf dem Desktop links neben der Eingabe. Fertige Runden lassen sich dort korrigieren
- **Endstand** mit Podium, Rangliste und Zahlen je Spieler; Rückspiel mit denselben Spielern
- **Optionale Hausregel**: Der Geber darf die Ansagen nicht genau auf die Kartenzahl bringen
- **Bedienung**: große Tasten, Halten zum schnellen Verändern, Pfeiltasten am Wert, helles und dunkles Design
- Alles bleibt lokal im Browser (`localStorage`). Es gibt kein Konto und keinen Server. Ein laufendes Spiel bleibt nach dem Neuladen erhalten

Die Regeln stehen in [docs/regeln.html](docs/regeln.html).

## Starten

Die App besteht aus statischen Dateien ohne Build-Schritt.

```bash
npm start            # startet einen lokalen Server auf http://localhost:8080
npm test             # Regel-Tests (node --test)
```

## Aufbau

| Datei | Aufgabe |
| --- | --- |
| `js/game.js` | Spiellogik: Runden, Ansagen, Stiche, Wertung, Rangliste. Ohne DOM |
| `js/app.js` | Oberfläche: Startseite, Spielansicht, Auswertung, Endstand, Stepper |
| `css/style.css` | Layout für Handy hoch und quer, Tablet, Desktop; Hell und Dunkel |
| `sw.js`, `manifest.webmanifest` | Offline-Betrieb und Installation |
| `icons/` | App-Icon als SVG und PNG (192, 512, iOS 180) |
| `docs/regeln.html` | Regeln und Wertung für die Spielenden |
| `test/game.test.js` | Tests zu Wertung, Phasen, Hausregel, Rangliste und Speichern |

Ein Spiel ist eine feste Liste von Runden. Jede Runde hat eine Phase (`bidding` → `playing` → `done`). Der Stand wird bei jeder Anzeige aus den fertigen Runden berechnet. Dadurch sind Korrekturen einfach.

## Veröffentlichung als GitHub Page

- Die Seite läuft aus dem Repo-Root. `.nojekyll` sorgt dafür, dass GitHub die Dateien unverändert ausliefert.
- Alle Pfade sind relativ, die App funktioniert also auch unter `/wizard/`.
- Bei jeder Änderung an Dateien, die im Service Worker stehen, `CACHE` in `sw.js` hochzählen.

## Icons neu erzeugen

```bash
rsvg-convert -w 512 -h 512 icons/icon.svg -o icons/icon-512.png
rsvg-convert -w 192 -h 192 icons/icon.svg -o icons/icon-192.png
rsvg-convert -w 180 -h 180 icons/icon.svg -o icons/apple-touch-icon.png
```

## Bekannte Grenzen

- Nur die Wertung, keine Karten: Trumpf, Zauberer und Narr sind nicht erfasst
- 2 Spieler sind nicht vorgesehen (Standard: 3 bis 6)
- Das Spiel ist nur auf dem Gerät gespeichert, auf dem es gestartet wurde. Mehrere Geräte synchronisieren sich nicht
