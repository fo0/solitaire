# AGENTS.md

## Befehle

- `npm run dev` – lokaler Entwicklungsserver unter `/solitaire/`
- `npm run typecheck` – TypeScript-Typprüfung (`tsc --noEmit`)
- `npm run test:unit` – Vitest Unit-Tests (`tests/unit/`)
- `npm run build` – Produktions-Build in `dist/` (inkl. `sw.js`, `manifest.webmanifest`, `version.json`)
- `npm run test:e2e` – Playwright-Tests gegen `dist/`
- `npm run verify` – vollständige Kette (`typecheck` → `test:unit` → `build` → `test:e2e`)

Alle npm-Skripte müssen unter Windows und Ubuntu laufen (keine Shell-Befehle wie `cp`/`rm -rf`, keine vorangestellten Umgebungsvariablen).

## Wichtige Invarianten

- **Gemeinsamer Speicher unter `fo0.github.io`:** Alle Projekte unter dieser Domain teilen sich `localStorage` und Cache Storage (z. B. `mahjong:`). Ausschließlich Schlüssel mit Präfix `solitaire:` lesen/löschen und eigenen Workbox-Cache (`cacheId: 'solitaire'`) nutzen — niemals `localStorage.clear()` aufrufen.
- **Update nur per Knopf:** Service Worker nutzt `registerType: "prompt"`. Kein Update unterbricht ein laufendes Spiel; Aktivierung erfolgt ausschließlich auf ausdrücklichen Nutzerklick (nie automatisch) — entweder über „Jetzt installieren“ im einmaligen Update-Popup beim Seitenaufruf oder über „Jetzt aktualisieren“ im Menü. `version.json` darf nie in den Offline-Cache und wird immer mit `cache: "no-store"` geladen.
- **Startwerte und Regeln:** Die 640 vorab berechneten Startwerte in `src/game/levels.ts` gelten nur mit unverändertem Mischcode (`rng` / `shuffledDeck` in `src/game/deck.ts`) und unveränderten Klondike-Regeln.
- **Veröffentlichung:** Jede neue Version braucht eine erhöhte Version in `package.json` **und** einen Eintrag in `release-notes.json` (der Build schlägt sonst fehl).
- **Spielstand-Umwandlung:** Strukturänderungen am Spielstand (`solitaire:save`) erfordern ein erhöhtes `CURRENT_SCHEMA` in `src/storage/save.ts` und eine verlustfreie Umwandlung älterer Schemas — alte Stände nie verwerfen.
- **Mehrsprachigkeit (i18n):** Alle benutzersichtbaren Texte (Buttons, Dialoge, Toasts, HUD, Aria-Labels, Stufennamen) gehören in die typisierten Wörterbücher unter `src/i18n/de.ts` und `src/i18n/en.ts` (fehlende Schlüssel in einer Sprache sind ein TypeScript-Fehler).
- **Architektur:** `src/game/` bleibt frei von DOM, `window` und Browser-Speicher.
