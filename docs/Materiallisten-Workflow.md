# Materialliste aus ELECTRIX an das ERP übergeben

## Ablauf im Mockup

1. In ELECTRIX ein Projekt mit einer vorhandenen Materialliste öffnen.
2. Im ERP-Profil **Projektstücklisten → Aus ELECTRIX importieren** wählen. Im WSCAD-Bereich ist derselbe Abruf unter **ELECTRIX-Materialliste** verfügbar. Das Mockup liest Projektdaten mit `GET /api/v1/projects/active`, zeigt die Projektzuordnung an und lädt die Reports mit `GET /api/v1/projects/{projectid}/reports`.
3. Unter **Verfügbare Materiallisten** den Report anhand von Name und Strukturkennzeichen auswählen. Die Auswahl zeigt Materiallisten aus dem Hauptprojekt und allen vom Endpoint gemeldeten Teilprojekten. Das leere Strukturkennzeichen des Hauptprojekts erscheint als **Hauptprojekt**. In der Vorschau wird die ausgewählte Struktur erneut angezeigt.
4. **Materialliste als JSON laden** sendet einen POST ohne Request-Body an `/api/v1/reports/data?reporttype=MaterialList&name=Materialliste&structureidentifier=&updatelocalreport=false`. ELECTRIX antwortet mit Spalten und Zeilen des ausgewählten Reports.
5. In der Vorschau die Spaltenzuordnung prüfen. Fehlende Artikelnummern und fehlende Zuordnungen zum ERP-Artikelstamm werden angezeigt.
6. **Als ERP-Stückliste übernehmen** speichert die Originalzeilen und ihre Zuordnung lokal im Browser. Unter **Projektstücklisten** lassen sich gespeicherte Listen nach ihrer ERP-Projektnummer filtern.

Das Mockup prüft die aktive Projekt-ID vor und nach dem Reportaufruf sowie beim Speichern. Die Auswertung nutzt die Reportkonfiguration in ELECTRIX. Der lokale ELECTRIX-Report bleibt beim Abruf erhalten, weil `updatelocalreport=false` gesetzt ist.

**Projektdetails** öffnet die vollständigen Projektdaten einschließlich verschachtelter Felder. Bei neu übernommenen Stücklisten speichert das Mockup diese Daten mit dem Projekt. Für frühere Importe lädt der Dialog die Details bei Bedarf anhand der ELECTRIX-Projekt-ID über `GET /api/v1/projects/{id}`.

## ERP-Nummernkreise

| Objekt | Erste Nummer | Vergabe |
|---|---|---|
| ERP-Projekt | `PRJ-000001` | Bei der ersten übernommenen Stückliste eines Quellprojekts |
| ERP-Stückliste | `BOM-000001` | Bei der ersten Übernahme eines Reports mit seinem Strukturkennzeichen innerhalb des ERP-Projekts |

Die beiden fortlaufenden Nummernkreise gelten im Browser für alle Oberflächenprofile. Eine erneute Übernahme desselben Reports aktualisiert die Positionen unter den bestehenden Nummern. Weitere Reports desselben Projekts erhalten jeweils eine eigene Stücklistennummer. Die ELECTRIX-Projekt-ID und Serveradresse dienen als Quellenzuordnung. Bereits gespeicherte Stücklisten erhalten beim Öffnen des aktualisierten Mockups automatisch ERP-Nummern.

Das Mockup verwendet eigene Nummernformate. Vault Professional dokumentiert fortlaufende und konfigurierbare Artikelnummern und verwaltet Stücklisten am Artikel. Windchill zeigt die Produktstruktur an Teilen und Baugruppen. [Autodesk · Numbering schemes](https://help.autodesk.com/cloudhelp/2026/ENU/Vault-Admin/files/GUID-F5356B61-194B-45BF-8B92-31C299A37206.htm), [Autodesk · Bills of Materials](https://help.autodesk.com/cloudhelp/2026/ENU/Vault-General/files/GUID-86373139-0500-4B28-A5C3-DE80A53D1AF6.htm), [PTC · Managing the BOM](https://support.ptc.com/help/windchill/r2027.0.0.0/en/Windchill_Help_Center/ManagingCADandPartRelationships/MCPR_ManageBOMFromCADDocOrWCProdStruct.html)

## Spalten und Verbauungen

Im geprüften Projekt lieferte der Report 45 Zeilen. Die Konfiguration enthielt **Laufende Nummer**, **Anzahl**, **Pfadangabe**, **Symbolname**, **Artikel**, **BMK mit Strukturkennzeichen** und **Hersteller**. Das Mockup erhält alle Originalspalten.

Die ERP-Vorschau verwendet das vollständige **BMK mit Strukturkennzeichen** als Referenzkennzeichen. Separate Spalten für **AOK** und **Symboltext** können zugeordnet werden, sobald sie im Report enthalten sind. Ein Symbolname ist ein eigenständiges Feld. Eine aggregierte Reportzeile wird mit der gelieferten Menge gespeichert. Für einzelne Verbauungen braucht es entsprechende Zeilen oder strukturierte Vorkommensdaten aus ELECTRIX.
