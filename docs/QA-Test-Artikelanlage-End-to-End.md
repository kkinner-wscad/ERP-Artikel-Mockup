# QA-ERP-PART-001 – Artikel anlegen, prüfen und ändern

Dieser Test prüft die direkten Artikelaktionen im ERP-Mockup gegen die PartDatabase API. Die ELECTRIX-Artikelnummer ist der Schlüssel innerhalb der aktuell verwendeten Artikeldatenbank.

## Vorbereitung

1. Einen ELECTRIX-Build mit PartDatabase API starten und eine separate, beschreibbare QA-Artikeldatenbank verwenden. Ein Projektwechsel kann die verwendete Datenbank ändern.
2. Im ERP-Mockup unter **WSCAD / ELECTRIX → Verbindung** die Adresse eintragen, bei Bedarf einen Token ergänzen und **Verbindung prüfen** wählen.
3. Unter **Verbindung** den **QA-Modus aktivieren**. Im Kopf **QA-Bereich → API-Konsole** öffnen und nach **PartDatabase** filtern. `GET /api/v1/part-database` ausführen und die gemeldete Datenbank mit der erwarteten QA-Datenbank abgleichen. `GET /api/v1/part-database/parts/structure` zeigt die verfügbaren Felder. Im **API-Protokoll** stehen auch die Live-Aufrufe der ERP-Bedienoberfläche.
4. Eine neue Testnummer wählen, zum Beispiel `QA-ERP-20261222-001`. Für den Herstellertest einen bereits in der QA-Datenbank vorhandenen Hersteller verwenden.

## Testschritte

| Schritt in **WSCAD / ELECTRIX → ELECTRIX-Aufrufe** | Gesendeter Request | Erwartung |
|---|---|---|
| Unter **1 · Existenz prüfen** die Testnummer eingeben und **Jetzt prüfen** wählen. | `GET /api/v1/part-database/parts/item?number=…` | `404 PartNotFound` bestätigt, dass die Testnummer frei ist. Bei `200` eine andere Nummer wählen. |
| Zu **2 · Neu anlegen** wechseln. **Beschreibung 1** mit „QA-Schütz“, **Beschreibung 2** mit „Test für Direktaufrufe“, **Listenpreis** mit `42.50` und **Währung** mit `EUR` befüllen. | Noch kein Artikelaufruf. | Die Artikelnummer wurde aus der Prüfung übernommen. |
| Unter **Herstellername suchen** einen Hersteller suchen und einen Treffer auswählen. | `GET /api/v1/part-database/manufacturers/search?value=…` | Der ausgewählte Treffer setzt die **Hersteller-ID in der Quelldatenbank**. |
| **Jetzt direkt anlegen** wählen. | `POST /api/v1/part-database/parts` mit `number`, `description1`, `description2`, `manufacturerId` und `pricing`. | `201 Created`. Die Antwort neben dem Formular enthält den angelegten Artikel. |
| Mit derselben Nummer und einer anderen **Beschreibung 1** nochmals **Jetzt direkt anlegen** wählen. | Derselbe `POST` mit derselben `number`. | `409 Conflict` meldet die Dublette. |
| Unter **1 · Existenz prüfen** nochmals **Jetzt prüfen** wählen. | `GET /api/v1/part-database/parts/item?number=…` | `200 OK`. Die Antwort enthält die Daten aus der ersten Anlage. |
| Zu **3 · Ändern** wechseln. Nur **Beschreibung 2** auf „QA-Änderung“ setzen und **Jetzt direkt ändern** wählen. | `PATCH /api/v1/part-database/parts/item?number=…` mit `{"description2":"QA-Änderung"}`. | `200 OK`. Die Artikelnummer steht ausschließlich im Anfragepfad. |
| Erneut über **1 · Existenz prüfen** auslesen. | `GET /api/v1/part-database/parts/item?number=…` | `200 OK`. **Beschreibung 2** wurde aktualisiert. Nummer, **Beschreibung 1**, Hersteller, Preis und Währung entsprechen der ersten Anlage. |

In der **Simulation** lässt sich derselbe Ablauf für Prüfung, Anlage, Dublette und Änderung gegen die lokalen Demoartikel durchführen.

## Abschluss in der QA-Datenbank

Bei Bedarf in der API-Konsole **DELETE /api/v1/part-database/parts/item** auswählen, `{number}` im Anfragepfad durch die eigene Testnummer ersetzen und den Request einmal ausführen. Die API antwortet bei erfolgreicher Löschung mit `204 No Content`. Die anschließende Existenzprüfung liefert wieder `404 PartNotFound`.
