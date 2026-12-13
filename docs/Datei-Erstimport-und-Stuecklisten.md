# ELECTRIX-Erstimport und Stücklisten

## Artikelbestand aus einer Datei übernehmen

Im Mockup unter **Erstimport aus ELECTRIX** den Dateiimport öffnen und eine konsistente Kopie der SQLite-Artikeldatenbank auswählen. Bei einer geöffneten Datenbank die von ELECTRIX erstellte Sicherung oder einen vollständigen SQLite-Snapshot verwenden. Der Browser liest die Datei und speichert übernommene Artikel in seinem lokalen Live-Bestand. Datei- und API-Importe verwenden denselben Bestand und dieselbe ELECTRIX-Artikelnummer zum Wiedererkennen eines Artikels. Die Datenbankdatei wird lokal gelesen.

Die Feldzuordnung füllt die ERP-Ansicht. Weitere Stammdaten, Zusatzattribute, mehrsprachige Texte, Symbol- und 3D-Referenzen, Schaltschrankdaten, Bauformen sowie Kombiartikel-Zuordnungen werden als ELECTRIX-Quelldetails mitgeführt. Texte bleiben nach vorliegender Text-ID und Sprache erhalten. Verknüpfte Bibliotheks- und Modelldateien werden nicht mitkopiert. Interne Zeilen-IDs, Herstellerkontaktdaten und Benutzernamen zur Erstellung oder Änderung werden nicht in den Bestand übernommen. Der Herstellername wird über `artManufacturer → adress.adrAutoValue` aufgelöst.

Unter **Begriffshilfe** zeigt jedes PLM-Profil seine Standardzuordnung. Konfigurierbare Zielfelder sind dort als solche gekennzeichnet.

## Import einer ELECTRIX-Materialliste

Die Übernahme nutzt das JSON-Ergebnis eines konkreten vorhandenen Reports. Sie speichert Projektkennung, Reportname, Strukturkennzeichen, Originalspalten und zugeordnete ERP-Positionen. Die Vorschau zeigt fehlende Artikelzuordnungen. [Ablauf im Mockup](Materiallisten-Workflow.md)

Für eine spätere Übernahme einzelner Verbauungen und die Zuordnung zu einer Zielbaugruppe ist folgende Struktur vorgesehen.

| Ebene | Daten |
|---|---|
| Stückliste | Quellprojekt, Reportname, Zielbaugruppe und gegebenenfalls Zielrevision |
| Position | Stabiler Quellschlüssel, ERP-Teilenummer, ELECTRIX-Artikelnummer, Menge und Einheit |
| Verbauung | Stabiler Vorkommensschlüssel, AOK, vollständiges Referenzkennzeichen und Symboltexte mit ihrer Quellkennung sowie verfügbaren Sprachangaben |

Eine Position mit Menge 2 kann beispielsweise zwei Verbauungen desselben Artikels enthalten. Jede Verbauung behält ihren AOK, ihr Referenzkennzeichen und ihre Symboltexte. Sind die Reportzeilen bereits aggregiert und liefern keine Einzelverbauungen, übernimmt das ERP die Positionsmenge. Fehlende Verbauungsdaten weist die Vorschau aus. Mehrere Symbole für dieselbe Verbauung dürfen die Menge nicht erhöhen.

- Windchill dokumentiert **Vorkommen** mit **Referenz-Designator**. Die Abbildung des vollständigen ELECTRIX-Kennzeichens muss zur Zielkonfiguration passen. AOK und Symboltexte erfordern eine projektspezifische Zuordnung. [PTC · Vorkommen anzeigen](https://support.ptc.com/help/windchill/plus/r13.1.2.0/de/Windchill_Help_Center/prodstructure/PMOccurrenceDisplay.html)
- Vault dokumentiert **Detail-ID** und **Artikelmenge** an Stücklistenpositionen sowie konfigurierbare Positionseigenschaften. Das Mockup behält mehrere Verbauungen je Position. Für eine Vault-Integration ist zu prüfen, ob die Zielkonfiguration Verbauungen als einzelne Zeilen abbildet oder eine separate Detailablage benötigt. [Autodesk · Stücklistenpositions-Eigenschaften](https://help.autodesk.com/cloudhelp/2024/DEU/Vault-General/files/GUID-57A898E1-4AFD-4C62-96C9-4CA4EF331E72.htm), [Autodesk · Instance Properties and Vault](https://help.autodesk.com/cloudhelp/2026/ENU/Vault-General/files/GUID-26DB79EC-957B-4A11-A260-5D3359662904.htm)

Mit DEV ist zu klären, welche Felder der Report als strukturierte Daten liefern kann, womit eine Verbauung über wiederholte Reportabrufe stabil identifiziert wird und wie Gruppierung, Filter und Sprachwahl die Ausgabe beeinflussen.
