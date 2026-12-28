# ERP Control – ELECTRIX API POC/MVP

Eigenständige, lokal laufende Testoberfläche für die direkte Integration eines führenden ERP-Systems mit der WSCAD ELECTRIX API. Direkte Aktionen rufen die API unmittelbar auf. Importierte Artikel und Stücklisten werden als ERP-Testbestand im Browser gespeichert.

## Benutzerhandbuch

Die HTML-Anleitung gibt es auf [Deutsch](public/benutzerhandbuch.html) und [Englisch](public/user-guide.html). **Begriffshilfe → Benutzerhandbuch** öffnet die zur aktuellen App-Sprache passende Fassung. Beide Fassungen lassen sich auch als lokale Datei öffnen. Die Pflege der Handbücher ist in den [Projektregeln](AGENTS.md) festgehalten.

## Funktionsumfang

- Artikel über die bestehende Parts API suchen und filtern
- Artikelnummer prüfen sowie Artikel direkt anlegen oder ändern
- Konfliktfall `409 PartNumberAlreadyExists` reproduzierbar testen
- echte ELECTRIX-Projekte laden und öffnen
- Artikelstamm per SQLite-Datei oder über die Artikeldatenbank-API übernehmen
- vorhandene Materiallisten als JSON abrufen und als lokale ERP-Projektstücklisten mit Historie verwalten
- Live-Aufrufe und Originalantworten im optionalen QA-Bereich prüfen sowie Operationen aus der API-Konsole senden

## Start

`ERP-Artikel-Mockup-starten.cmd` doppelklicken. Anschließend öffnet sich `http://localhost:3010` und der Server läuft im Hintergrund. `ERP-Artikel-Mockup-beenden.cmd` beendet ihn. Es ist keine ChatGPT-Anmeldung erforderlich.

## Portables QA-Paket

Auf einem Windows-x64-Entwicklungsrechner mit installierten Projektabhängigkeiten und einer Node.js-Distribution mit `LICENSE` ausführen:

```powershell
node packaging/build-portable.mjs
```

Das fertige ZIP liegt unter `outputs/ERP-Artikel-Mockup-QA-Windows-x64.zip`. QA entpackt das vollständige Archiv und startet die enthaltene CMD. Das Paket läuft auf `http://localhost:3011` mit eigener Browser-Datenhaltung und mitgelieferter Node.js-Laufzeit. Live-Tests benötigen auf dem QA-Rechner ein kompatibles ELECTRIX mit laufender API.

Unter **Verbindung → QA-Modus aktivieren** erscheint **QA-Bereich** im Kopf. Dort zeigt **API-Protokoll** die Originalantworten der letzten 20 Live-Aufrufe der geöffneten Seite. **API-Konsole** sendet zusätzlich einzelne Anfragen aus den mitgelieferten OpenAPI-Katalogen. Wenn du für eine Präsentation **QA-Modus deaktivieren** wählst, verschwindet der Zugang und das Protokoll wird geleert.

## Erstimport und Oberflächenprofile

Über **Oberfläche** zwischen **PTC Windchill**, **Autodesk Vault Professional**, **3DEXPERIENCE** und der generischen **ERP-Listenansicht** wechseln. **Sprache** schaltet unabhängig zwischen Deutsch und Englisch um. **Begriffshilfe** enthält das zweisprachige Glossar mit den Quellen zum jeweiligen Systemprofil.

1. **Erstimport aus ELECTRIX** bzw. **Erstimport** öffnen.
2. **Quelle laden**, Felder zuordnen und die Vorschau erstellen.
3. **Neue Artikel übernehmen**. Der Bestand ist danach unter **Ordnerinhalt**, **Stammdaten** oder **Artikelstamm** durchsuchbar.

Das Mockup verwendet sechsstellige ERP-Nummern. Die Demo-Artikelaktionen nutzen den Bereich ab `100001`, der Import vergibt Nummern ab `200001`. Die ursprüngliche ELECTRIX-Artikelnummer bleibt als eigenes Feld erhalten und dient beim wiederholten Import zum Abgleich. Der Nummernkreis ist eine Festlegung des Mockups.

Für den Konflikttest zuerst Projekt A importieren und dann Projekt B laden. Die Nummer `002397` ist in beiden Quellen vorhanden und hat unterschiedliche Preise. Bestehende Artikel bleiben erhalten. Die Feldzuordnung wird pro Quelle gespeichert. Die lokalen Testbestände für Demo und Live liegen getrennt im Browser.

Live verwendet die Artikeldatenbank-API unter `/api/v1/part-database` und benötigt einen ELECTRIX-Build mit diesen Endpoints. Die Importfunktion liest aus ELECTRIX und speichert nur im lokalen ERP-Testbestand.

Die direkten Artikelaktionen adressieren die aktive ELECTRIX-Artikeldatenbank über `number`. `GET` und `PATCH /api/v1/part-database/parts/item?number=…` lesen und ändern anhand der Artikelnummer. `POST /api/v1/part-database/parts` übergibt die neue Nummer im JSON-Body. Im Änderungsformular werden nur ausgefüllte Felder übertragen.

Neue Profile werden in `app/erp-profiles.tsx` registriert. Sie können einen eigenen Rahmen, eine eigene Navigation und eigene Feldbezeichnungen definieren. Die Texte der Oberfläche stehen in `app/i18n.ts`.

## Sicherheit

Die lokale Proxy-Route akzeptiert ausschließlich `localhost`, `127.0.0.1` oder `::1` und nur Pfade unter `/api/v1/`. Mit aktiviertem ELECTRIX INI-Schalter ist der Zugriff ohne Token möglich. Falls ein Bearer-Token eingetragen wird, wird er nicht in Dateien gespeichert.

## Verträge und Quellen

- `contracts/wscad-existing.openapi.json`: vorhandene WSCAD-OpenAPI
- `public/wscad-part-database.openapi.json`: 20 PartDatabase-Operationen mit ihren Schemas aus ELECTRIX `2027_DEV1`
- `contracts/electrix-parts-overlay.openapi.yaml`: für das ERP-Szenario geplante Endpoints
- `docs/quellen/ERP-Parts-API-Userstory.txt`: bereitgestellte API-User-Story
- `docs/Direkte-Artikelaufrufe.md`: Direktaufrufe, Statuscodes und MVP-Abgrenzung
- `docs/quellen/WSCAD-Artikel-API-Direkte-Datenbankintegration.md`: fachliche Ausgangsanforderung
- `docs/Materiallisten-Workflow.md`: Stücklistenübergabe, Nummernkreise und Versionsverwaltung

## Materiallisten-Workflow

Unter **Projektstücklisten** lassen sich vorhandene Reports des geöffneten Projekts auswählen. `POST /api/v1/reports/data` liefert die Materialliste als JSON. Die Übernahme speichert die Originalzeilen und die ERP-Zuordnung lokal. Wiederholungsimporte ergänzen den Versionsverlauf. [Materiallisten-Workflow](docs/Materiallisten-Workflow.md)
