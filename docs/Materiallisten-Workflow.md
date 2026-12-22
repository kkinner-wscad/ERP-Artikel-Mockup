# Materialliste aus ELECTRIX an das ERP übergeben

## Ablauf im Mockup

1. In ELECTRIX ein Projekt mit einer vorhandenen Materialliste öffnen. Alternativ im ERP-Profil **Projektstücklisten → ELECTRIX-Projekte laden** wählen. Die Suche verwendet `GET /api/v1/projects/list`. **Projektdetails** liest das gewählte Projekt über `GET /api/v1/projects/{id}`. **Projekt öffnen** sendet `POST /api/v1/projects/{id}/open` und zeigt nach der Bestätigung das aktive Projekt an.
2. **Reports des geöffneten Projekts laden** wählen. Wenn das Projekt bereits geöffnet ist, führt auch **Aus ELECTRIX importieren** direkt zu diesem Schritt. Im WSCAD-Bereich ist derselbe Abruf unter **ELECTRIX-Materialliste** verfügbar. Das Mockup liest Projektdaten mit `GET /api/v1/projects/active` und lädt die Reports mit `GET /api/v1/projects/{projectid}/reports`.
3. Unter **Verfügbare Materiallisten** den Report anhand von Name und Strukturkennzeichen auswählen. Die Auswahl zeigt Materiallisten aus dem Hauptprojekt und allen vom Endpoint gemeldeten Teilprojekten. Das leere Strukturkennzeichen des Hauptprojekts erscheint als **Hauptprojekt**. In der Vorschau wird die ausgewählte Struktur erneut angezeigt.
4. **Materialliste als JSON laden** sendet einen POST ohne Request-Body an `/api/v1/reports/data?reporttype=MaterialList&name=Materialliste&structureidentifier=&updatelocalreport=true`. Der Query-Parameter folgt der Checkbox **Report in ELECTRIX aktualisieren**, die im Live-Modus anfangs aktiviert ist. ELECTRIX antwortet mit Spalten und Zeilen des ausgewählten Reports.
5. In der Vorschau die Spaltenzuordnung prüfen. Fehlende Artikelnummern und fehlende Zuordnungen zum ERP-Artikelstamm werden angezeigt.
6. **Als ERP-Stückliste übernehmen** speichert die Originalzeilen und ihre Zuordnung lokal im Browser. Unter **Projektstücklisten** lassen sich gespeicherte Listen nach ihrer ERP-Projektnummer filtern.

Das Mockup prüft die aktive Projekt-ID vor und nach dem Reportaufruf sowie beim Speichern. Die Auswertung nutzt die Reportkonfiguration in ELECTRIX. Mit `updatelocalreport=true` aktualisiert ELECTRIX den gewählten lokalen Report mit den ausgewerteten Daten. Bei deaktivierter Checkbox sendet das Mockup `updatelocalreport=false` und erhält nur die JSON-Daten.

Mit **ELECTRIX-Projekte laden** kann die Projektauswahl jederzeit wieder aufgeklappt werden. Erst **Projekt öffnen** wechselt das aktive Projekt. Für das neue Projekt werden die Reports und anschließend die Materialliste weiterhin separat geladen.

Die Projektauswahl markiert das über `GET /api/v1/projects/active` erkannte Projekt als **In ELECTRIX geöffnet**. Mit **Für Import verwenden** lässt sich dieses Projekt direkt übernehmen. Vor jedem Öffnen prüft das Mockup erneut die aktive Projekt-ID.

Im Live-Modus zeigt der Kopfbereich von **Projektstücklisten** das aktive ELECTRIX-Projekt bereits beim Aufruf der Ansicht. Bei Rückkehr zum Browserfenster wird der Projektstatus erneut gelesen. Reports und Materialliste werden weiterhin jeweils durch einen Klick geladen.

**Projektdetails** öffnet die vollständigen Projektdaten einschließlich verschachtelter Felder. Bei neu übernommenen Stücklisten speichert das Mockup diese Daten mit dem Projekt. Für frühere Importe lädt der Dialog die Details bei Bedarf anhand der ELECTRIX-Projekt-ID über `GET /api/v1/projects/{id}`.

In der Übersicht **ELECTRIX-Projekte** hat jedes Projekt einen eigenen Button **Projektdetails**. Der Abruf verwendet die ID der Zeile. Das aktive Projekt in ELECTRIX bleibt dabei geöffnet.

## ERP-Nummernkreise

| Objekt | Erste Nummer | Vergabe |
|---|---|---|
| ERP-Projekt | `PRJ-000001` | Bei der ersten übernommenen Stückliste eines Quellprojekts |
| ERP-Stückliste | `BOM-000001` | Bei der ersten Übernahme eines Reports mit seinem Strukturkennzeichen innerhalb des ERP-Projekts |

Die beiden fortlaufenden Nummernkreise gelten im Browser für alle Oberflächenprofile. Bei der erneuten Übernahme desselben Reports bleiben die bestehenden Nummern erhalten. Weitere Reports desselben Projekts erhalten jeweils eine eigene Stücklistennummer. Die ELECTRIX-Projekt-ID und Serveradresse dienen als Quellenzuordnung. Bereits gespeicherte Stücklisten erhalten beim Öffnen des aktualisierten Mockups automatisch ERP-Nummern.

Das Mockup verwendet eigene Nummernformate. Vault Professional dokumentiert fortlaufende und konfigurierbare Artikelnummern und verwaltet Stücklisten am Artikel. Windchill zeigt die Produktstruktur an Teilen und Baugruppen. [Autodesk · Numbering schemes](https://help.autodesk.com/cloudhelp/2026/ENU/Vault-Admin/files/GUID-F5356B61-194B-45BF-8B92-31C299A37206.htm), [Autodesk · Bills of Materials](https://help.autodesk.com/cloudhelp/2026/ENU/Vault-General/files/GUID-86373139-0500-4B28-A5C3-DE80A53D1AF6.htm), [PTC · Managing the BOM](https://support.ptc.com/help/windchill/r2027.0.0.0/en/Windchill_Help_Center/ManagingCADandPartRelationships/MCPR_ManageBOMFromCADDocOrWCProdStruct.html)

## Wiederholungsimporte und Historie

Im Windchill-Profil beginnt eine Stückliste bei **Version A.1**. Eine erneute Übernahme legt die nächste **Iteration** derselben Revision an, etwa **A.2**. Im Vault-Profil beginnt sie bei **Revision A**. Die erneute Übernahme erzeugt die nächste alphabetische Revision, etwa **B**. Diese Importregeln gelten im Mockup. Beide Profile greifen auf dieselbe Historie zu, auch nach einem Profilwechsel. [PTC · Versioning schemes](https://support.ptc.com/help/windchill/r13.1.2.0/en/Windchill_Help_Center/WCAdminContext/WCAdminContextAdminVersionPartDocCADDoc.html), [Autodesk · Revision scheme administration](https://help.autodesk.com/cloudhelp/2025/ENU/Vault-Admin/files/GUID-E38303DA-4DE5-4D70-99A7-EBDFB809B56D.htm)

Der **Versionsverlauf** bzw. **Revisionsverlauf** zeigt frühere Stände mit ihren damaligen Originalzeilen, Zuordnungen und ERP-Positionen. Jeder bestätigte Wiederholungsimport erzeugt einen Stand, auch bei identischen Reportdaten. Der zuletzt vor dieser Erweiterung gespeicherte Stand startet bei **A.1** bzw. **A**.

Der **Importkommentar** neben **Materialliste als JSON laden** ist optional. Er wird erst mit der Übernahme in die ERP-Stückliste gespeichert und erscheint beim jeweiligen Stand im Versions- oder Revisionsverlauf.

## Stücklisten und Stände aus der aktiven Verwendung nehmen

Über **Stand verwerfen** wird die ausgewählte Revision oder Iteration im Verlauf als **Verworfen** markiert. Der neueste verbleibende Stand gilt als aktuell. Über **Stand wiederherstellen** lässt sich die Markierung entfernen. Die Nummerierung läuft beim nächsten Import weiter.

**Stückliste archivieren** blendet die gesamte Stückliste aus der Standardansicht aus. Über **Archivierte Stücklisten anzeigen** kann sie geöffnet und wieder aktiviert werden. Ihre Nummer und alle Stände bleiben erhalten. Für einen erneuten Import wird sie zuerst wieder aktiviert.

Beim Archivieren und Verwerfen kannst du einen optionalen Grund angeben. Im Verlauf des Stücklistenstatus bzw. des ausgewählten Stands stehen Aktion, Zeitpunkt und Grund. Wiederaktivierung und Wiederherstellung ergänzen den Verlauf um einen Eintrag. Der ursprüngliche Grund bleibt erhalten.

Das Mockup verwendet diese reversiblen Aktionen. Windchill dokumentiert eine dauerhafte Löschfunktion mit Einschränkungen für einzelne Iterationen. Vault dokumentiert den Status **Obsolete** sowie die Bereinigung von Versionen nach Lebenszyklusregeln. [PTC · About Delete](https://support.ptc.com/help/windchill/r2027.0.0.0/en/Windchill_Help_Center/commonactions/CommonDeleteAbout.html), [Autodesk · BOM status](https://help.autodesk.com/cloudhelp/2026/ENU/Vault-General/files/GUID-16FB9835-A515-4123-AE9A-FCF69631BD34.htm), [Autodesk · Purge item versions](https://help.autodesk.com/cloudhelp/2025/ENU/Vault-General/files/GUID-986334F8-B790-4BA2-A445-E4AE3D02B17C.htm)

## Spalten und Verbauungen

Im geprüften Projekt lieferte der Report 45 Zeilen. Die Konfiguration enthielt **Laufende Nummer**, **Anzahl**, **Pfadangabe**, **Symbolname**, **Artikel**, **BMK mit Strukturkennzeichen** und **Hersteller**. Das Mockup erhält alle Originalspalten.

Die ERP-Vorschau verwendet das vollständige **BMK mit Strukturkennzeichen** als Referenzkennzeichen. Separate Spalten für **AOK** und **Symboltext** können zugeordnet werden, sobald sie im Report enthalten sind. Ein Symbolname ist ein eigenständiges Feld. Eine aggregierte Reportzeile wird mit der gelieferten Menge gespeichert. Für einzelne Verbauungen braucht es entsprechende Zeilen oder strukturierte Vorkommensdaten aus ELECTRIX.
