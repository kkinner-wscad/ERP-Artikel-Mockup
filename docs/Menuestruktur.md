# Menüstruktur des ERP-Mockups

## Aufbau

- Windchill, Vault und 3DEXPERIENCE verwenden einen gemeinsamen Navigator mit einer Titelzeile und zwei Menügruppen. Der Name des ausgewählten ERP-Profils steht über der ersten Gruppe. **WSCAD / ELECTRIX** steht über der zweiten.
- Der Schalter **Navigator** sitzt neben dem Logo. Er blendet die Navigation ein oder aus. Das Mockup speichert den Zustand pro Profil im Browser. Bei schmalen Fenstern steht der Navigator oberhalb des Arbeitsbereichs.
- Die generische ERP-Listenansicht verwendet dieselben Menügruppen und dieselbe Reihenfolge in einer horizontalen Navigation.
- Die Profile verwenden ihre eigenen Farben. Menüreihenfolge, Gruppen und die Kennzeichnung des aktiven Eintrags folgen demselben Aufbau.

## ERP-Bereich

Die Reihenfolge gilt für alle Profile. Die Tabelle nennt die sichtbaren Bezeichnungen in Deutsch und Englisch.

| Reihenfolge | Funktion | Windchill | Vault | 3DEXPERIENCE | ERP-Listenansicht |
| --- | --- | --- | --- | --- | --- |
| 1 | Einstieg | Startseite / Home page | Übersicht / Overview | 3DDashboard | Übersicht / Overview |
| 2 | Artikel | Ordnerinhalt / Folder Contents | Stammdaten / Item Master | Engineering Items | Artikelstamm / Article master |
| 3 | Hersteller | Herstellerverwaltung / Manufacturer Management | Herstellerverwaltung / Manufacturer Management | Herstellerverwaltung / Manufacturer Management | Herstellerverwaltung / Manufacturer Management |
| 4 | Stücklisten | Projektstücklisten / Project bills of materials | Projektstücklisten / Project bills of materials | Projektstücklisten / Project bills of materials | Projektstücklisten / Project bills of materials |
| 5 | Hilfe | Begriffshilfe / Terminology help | Begriffshilfe / Terminology help | Begriffshilfe / Terminology help | Begriffshilfe / Terminology help |

Der erste Menüpunkt und das Logo öffnen die Kachelübersicht mit denselben vier Zielen in derselben Reihenfolge wie im Menü. Die Kacheln verwenden die Bezeichnungen und Farben des jeweiligen Profils. Der zweite Menüpunkt öffnet die Artikelliste. In 3DEXPERIENCE steht dort unter **Engineering Items** der **Product Structure Editor** unterhalb der Artikelliste.

Die Herstellerverwaltung gehört in den ERP-Bereich und arbeitet im Live-Modus mit der aktiven ELECTRIX-Artikeldatenbank. Über die Begriffshilfe lässt sich das Benutzerhandbuch in der gewählten Sprache öffnen.

## WSCAD / ELECTRIX

| Reihenfolge | Deutsch | Englisch |
| --- | --- | --- |
| 1 | Integrationsübersicht | Integration overview |
| 2 | Erstimport aus ELECTRIX | Initial import from ELECTRIX |
| 3 | ELECTRIX-Aufrufe | ELECTRIX requests |
| 4 | ELECTRIX-Projekte | ELECTRIX projects |
| 5 | ELECTRIX-Materialliste | ELECTRIX material list |
| 6 | Verbindung | Connection |

Unter **Verbindung** lässt sich der QA-Modus einschalten. **QA-Bereich** erscheint dann als eigener Einstieg in der Kopfzeile.

## Pflege

Die gemeinsame Reihenfolge steht in [app/erp-profiles.tsx](../app/erp-profiles.tsx), die englischen Bezeichnungen in [app/i18n.ts](../app/i18n.ts). Bei Änderungen an Position, Namen oder Verhalten die Menüstruktur und die betroffenen Stellen in beiden Handbüchern im selben Commit aktualisieren. [Deutsches Benutzerhandbuch](../public/benutzerhandbuch.html) · [English user guide](../public/user-guide.html)
