# Klondike Solitaire

**[Solitaire installieren](https://fo0.github.io/solitaire/)**

Klassisches Klondike Solitaire (7 Spalten, 4 Ablagen, 8 Stufen mit 640 nachweislich gewinnbaren Startwerten) als offline lauffähige Web-App (PWA) für Chromebook und Browser — mit Deutsch/Englisch, Web-Audio-Soundeffekten, Einstellungen, Spielanleitung, Runde neu starten sowie JSON-Datensicherung.

## Installation (in 3 Schritten)

1. Öffne **[Solitaire installieren](https://fo0.github.io/solitaire/)** in Chrome auf dem Chromebook.
2. Klicke oben rechts auf **„Installieren“** (oder auf das Installationssymbol rechts in der Adressleiste) und bestätige.
3. Danach startet Solitaire wie eine normale App mit eigenem Symbol und eigenem Fenster — auch ohne Internetverbindung. Neue Versionen spielst du bei Bedarf über **Menü → Jetzt aktualisieren** ein.

## Entwicklung

Voraussetzungen: Node.js 22+ und npm. Alle Skripte laufen unter Windows und Ubuntu.

```bash
npm install
npm run dev        # lokaler Entwicklungsserver unter /solitaire/
npm run typecheck  # TypeScript-Typprüfung (strict)
npm run test:unit  # Unit-Tests (Vitest)
npm run build      # Produktions-Build inkl. Service Worker & version.json
npm run test:e2e   # Playwright-Tests gegen den Build
npm run verify     # vollständige Prüfung (typecheck, test:unit, build, test:e2e)
```

## Neue Version herausgeben

1. Version in `package.json` erhöhen (z. B. `1.0.1` oder `1.1.0`).
2. Passenden Eintrag mit deutscher Beschreibung der Neuerungen in `release-notes.json` ergänzen (der Build prüft, dass der Eintrag existiert).
3. `npm run verify` ausführen, committen und auf `main` pushen.
4. GitHub Actions prüft das Projekt, veröffentlicht automatisch auf GitHub Pages und legt — sofern der Tag `v<Version>` noch fehlt — das GitHub-Release samt Neuerungen und Installationslink an.

## Herkunft der Karten

Die Kartengrafiken stammen aus dem gemeinfreien (Public Domain) Projekt [saulspatz/SVGCards](https://github.com/saulspatz/SVGCards), Ordner `Decks/Horizontal2/svgs` (52 Spielkarten und `blueBack.svg`). Sie wurden einmalig mit `sharp` in WebP mit 420×630 Pixeln umgewandelt und liegen direkt im Build — zur Laufzeit werden keine fremden Server kontaktiert.

## Lizenz

[MIT](LICENSE)
