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

Der erste Menüpunkt und das Logo öffnen die Kachelübersicht mit denselben vier Zielen in derselben Reihenfolge wie im Menü. Die Kacheln verwenden die Bezeichnungen und Farben des jeweiligen Profils.

| Ansicht | Einheitlicher Aufbau in Windchill, Vault und 3DEXPERIENCE |
| --- | --- |
| Artikelbereich | Aktionen für neue Artikel, Erstimport und Spalten, Suche und Filter nach Quelldatenbank, sortierbare Artikelliste, Vorschau unter der Liste und Eigenschaften daneben. Die Bereiche lassen sich ein- und ausblenden. Bei schmalen Fenstern stehen die Eigenschaften unter der Liste. |
| Strukturansicht im Artikelbereich | Unter dem Artikelbereich steht die Vorschau gespeicherter Projektstücklisten. Sie heißt **Struktur** in Windchill, **Stückliste** in Vault und **ENOVIA · Product Structure Editor** in 3DEXPERIENCE. |
| Herstellerverwaltung | Liste, Suche und Formulare zum Anlegen und Bearbeiten. Der Löschdialog zeigt verknüpfte Artikel. Im Live-Modus gilt die aktive ELECTRIX-Artikeldatenbank. |
| Projektstücklisten | Liste, Projektfilter, Import, Vorschau, Verlauf und Archiv. Die Begriffe und Nummernformate für Versionen bzw. Revisionen folgen dem Profil. |
| Begriffshilfe | Profilauswahl, Begriffstabelle, Feldzuordnung und Zugang zum Benutzerhandbuch in der gewählten Sprache. |

Die drei Profile verwenden dieselbe Kopfzeile im Arbeitsbereich mit Bereichsbezeichnung und Seitentitel. Die Farben und Begriffe folgen dem jeweiligen Profil. Die generische ERP-Listenansicht behält ihre eigene Artikelansicht.

Der Artikelstamm verwendet eigene ERP-Felder in allen Profilen. Der Name im aktuellen Profil hat Vorrang. Beim Bearbeiten von Kategorie und Unterkategorie zeigen die Eigenschaften zusätzlich die ELECTRIX-Klartexte zu den eingegebenen IDs.

## WSCAD / ELECTRIX

| Reihenfolge | Deutsch | Englisch |
| --- | --- | --- |
| 1 | Integrationsübersicht | Integration overview |
| 2 | Erstimport aus ELECTRIX | Initial import from ELECTRIX |
| 3 | ELECTRIX-Aufrufe | ELECTRIX requests |
| 4 | ELECTRIX-Projekte | ELECTRIX projects |
| 5 | ELECTRIX-Materialliste | ELECTRIX material list |
| 6 | Verbindung | Connection |

Alle sechs Seiten verwenden in den drei Profilen dieselben Inhalte und Bedienelemente. Unter **Verbindung** lässt sich der QA-Modus einschalten. **QA-Bereich** erscheint dann als eigener Einstieg in der Kopfzeile.

Unter **Erstimport aus ELECTRIX → ERP-Testbestand zurücksetzen** leert **ERP-Bestand leeren** die lokalen Artikel in Demo und Live. Im Dialog lassen sich zusätzlich **ERP-Projekte**, **Projektstücklisten und Historie** sowie **Artikel-Mapping** auswählen. ERP-Projekte schließen ihre Stücklisten und deren Historie ein. Mit allen Häkchen beginnen Artikel, Projekte, Stücklisten und Mappings wieder beim leeren Datenbestand. Die lokalen Nummernkreise beginnen für die geleerten Bestände erneut. Oberflächen- und Verbindungseinstellungen bleiben erhalten. **Alle Artikel-Mappings löschen** steht weiterhin als eigene Aktion zur Verfügung. Beim nächsten Erstimport erscheinen wieder die Standardvorschläge.

Unter **Erstimport aus ELECTRIX → Artikel-Mapping sichern** liegen **Mapping als JSON exportieren** und **Mapping aus JSON importieren**. Die Sicherung enthält gespeicherte Zuordnungen aus allen Quellen, angepasste Feldnamen und eigene ERP-Zielfelder je Profil sowie ERP-Nummernziele. Der Import ersetzt Zuordnungen für dieselbe Quelle und ergänzt Einstellungen aus der Datei. Einträge anderer Quellen bleiben erhalten. Zuordnungen werden anhand der ursprünglichen Quelle erkannt. Im API-Modus gehört die Serveradresse dazu.

Unter **Erstimport aus ELECTRIX → Felder zuordnen** hat die feste ERP-Nummer die erste Zuordnungszeile. Ein explizit gewähltes Quellfeld wird je Quelle gespeichert und in der Mapping-Sicherung mitgeführt. Beim API-Import ist ein bereits konfiguriertes ELECTRIX-Zielfeld für die ERP-Nummer der Vorschlag. Die **Importvorschau** zeigt vorhandene ERP-Nummern und kennzeichnet Dubletten sowie Abweichungen von gespeicherten ERP-Nummern als Konflikte. Bei leerem Quellwert wird für einen neuen Artikel eine freie Nummer vergeben.

## Pflege

Die gemeinsame Reihenfolge steht in [app/erp-profiles.tsx](../app/erp-profiles.tsx), die englischen Bezeichnungen in [app/i18n.ts](../app/i18n.ts). Bei Änderungen an Position, Namen oder Verhalten die Menüstruktur und die betroffenen Stellen in beiden Handbüchern im selben Commit aktualisieren. [Deutsches Benutzerhandbuch](../public/benutzerhandbuch.html) · [English user guide](../public/user-guide.html)
