# Materialliste aus ELECTRIX an das ERP übergeben

## Ablauf im Mockup

1. In ELECTRIX ein Projekt mit einer vorhandenen Materialliste öffnen.
2. Im ERP-Profil **Projektstücklisten → Aus ELECTRIX importieren** wählen. Im WSCAD-Bereich ist derselbe Abruf unter **ELECTRIX-Materialliste** verfügbar. Das Mockup liest Projektdaten mit `GET /api/v1/projects/active`, zeigt die Projektzuordnung an und lädt die Reports mit `GET /api/v1/projects/{projectid}/reports`.
3. Die Materialliste anhand ihres Namens und Strukturkennzeichens auswählen. Das Strukturkennzeichen ist für das Hauptprojekt leer.
4. **Materialliste als JSON laden** sendet einen POST ohne Request-Body an `/api/v1/reports/data?reporttype=MaterialList&name=Materialliste&structureidentifier=&updatelocalreport=false`. ELECTRIX antwortet mit Spalten und Zeilen des ausgewählten Reports.
5. In der Vorschau die Spaltenzuordnung prüfen. Fehlende Artikelnummern und fehlende Zuordnungen zum ERP-Artikelstamm werden angezeigt.
6. **Als ERP-Stückliste übernehmen** speichert die Originalzeilen und ihre Zuordnung lokal im Browser. Die Projekt-ID identifiziert das Projekt auch bei gleicher oder fehlender Projektnummer. Unter **Projektstücklisten** lassen sich gespeicherte Listen nach Projekt filtern. Ein erneuter Import desselben Reports im selben Projekt ersetzt diese Fassung.

Das Mockup prüft die aktive Projekt-ID vor und nach dem Reportaufruf sowie beim Speichern. Die Auswertung nutzt die Reportkonfiguration in ELECTRIX. Der lokale ELECTRIX-Report bleibt beim Abruf erhalten, weil `updatelocalreport=false` gesetzt ist.

## Spalten und Verbauungen

Im geprüften Projekt lieferte der Report 45 Zeilen. Die Konfiguration enthielt **Laufende Nummer**, **Anzahl**, **Pfadangabe**, **Symbolname**, **Artikel**, **BMK mit Strukturkennzeichen** und **Hersteller**. Das Mockup erhält alle Originalspalten.

Die ERP-Vorschau verwendet das vollständige **BMK mit Strukturkennzeichen** als Referenzkennzeichen. Separate Spalten für **AOK** und **Symboltext** können zugeordnet werden, sobald sie im Report enthalten sind. Ein Symbolname ist ein eigenständiges Feld. Eine aggregierte Reportzeile wird mit der gelieferten Menge gespeichert. Für einzelne Verbauungen braucht es entsprechende Zeilen oder strukturierte Vorkommensdaten aus ELECTRIX.
