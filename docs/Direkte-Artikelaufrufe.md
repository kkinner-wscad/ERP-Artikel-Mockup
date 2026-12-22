# Direkte Artikelaufrufe

## Zielbild

Das ERP ist das führende System. Im Live-Modus führt das Mockup jede Aktion unmittelbar gegen die PartDatabase API der aktuell in ELECTRIX verwendeten Artikeldatenbank aus. `number` ist die Artikelnummer und dient innerhalb dieser Datenbank als eindeutiger Schlüssel.

## Kernabläufe

1. Datenbank und Feldstruktur prüfen mit `GET /api/v1/part-database` und `GET /api/v1/part-database/parts/structure`.
2. Existenz prüfen und gespeicherte Werte lesen mit `GET /api/v1/part-database/parts/item?number=…`.
3. Artikel anlegen mit `POST /api/v1/part-database/parts`. Der Body enthält `number` sowie die gewünschten Werte, etwa `description1`, `description2`, `manufacturerId` oder `pricing`.
4. Artikel ändern mit `PATCH /api/v1/part-database/parts/item?number=…`. Der Body enthält die zu ändernden Werte. Die Artikelnummer steht im Query-Parameter.

Die vorherige Existenzprüfung ist komfortabel, aber nicht verpflichtend. Der Server muss konkurrierende oder direkte Erstellversuche selbst sicher behandeln.

## Antworten der PartDatabase API

- `200 OK` bestätigt das Lesen oder Ändern eines Artikels.
- `201 Created` bestätigt die Anlage und liefert den angelegten Artikel.
- `400 Bad Request` meldet ungültige Eingaben.
- `403 Forbidden` kann bei gesperrtem Schreibzugriff auftreten.
- `404 PartNotFound` meldet eine Artikelnummer, die die aktive Datenbank nicht enthält.
- `409 PartNumberAlreadyExists` meldet die Dublette beim Anlegen.

## Datenhaltung

Eine Herstellersuche über `GET /api/v1/part-database/manufacturers/search?value=…` liefert die `id`, die beim Schreiben als `manufacturerId` verwendet wird. Öffne in der API-Konsole den Filter `PartDatabase`, um auch Kopieren, Löschen, Sammelabruf, Sammeländerungen und Benutzerfelder aufzurufen. Grundlage ist der [OpenAPI-Auszug aus ELECTRIX 2027_DEV1](../public/wscad-part-database.openapi.json).

## QA-Ablauf

Der [ausführliche QA-Test für Artikelanlage und Änderung](QA-Test-Artikelanlage-End-to-End.md) beschreibt den Ablauf über das ERP-Mockup und die erwarteten Antworten.

Der Projekt- und Stücklistenablauf ist im [Materiallisten-Workflow](Materiallisten-Workflow.md) beschrieben.
