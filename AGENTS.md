# ERP-Artikel-Mockup

Bei jeder Änderung am Projekt prüfen, ob sie Bedienung, Start, Verbindungsaufbau, Begriffe, sichtbare Meldungen, Datenhaltung oder Funktionsumfang betrifft. Die betroffenen Abschnitte des [deutschen Handbuchs](public/benutzerhandbuch.html) und des [englischen Handbuchs](public/user-guide.html) im selben Commit aktualisieren. Beide Fassungen sollen denselben Funktionsumfang und dieselben Voraussetzungen beschreiben. Menüpfade und Schaltflächen mit der tatsächlichen Oberfläche in der jeweiligen Sprache abgleichen. Reine interne Änderungen erfordern eine Prüfung auf Aktualität.

Beide HTML-Handbücher müssen direkt als Dateien lesbar sein und den Sprachwechsel anbieten. **Begriffshilfe → Benutzerhandbuch** öffnet die Fassung zur gewählten App-Sprache. Fachverträge und QA-Notizen bleiben unter `docs/`.

Bei Änderungen an der Navigation zuerst [Menüstruktur](docs/Menuestruktur.md) lesen. Position, Bezeichnungen und Bedienregeln dort im selben Commit aktuell halten.
