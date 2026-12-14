"use client";

import { useState } from "react";
import { useLanguage } from "./i18n";
import { targetFields } from "./article-import";
import { sqliteMapping } from "./sqlite-article-import";
import { erpProfiles } from "./erp-profiles";
import type { ErpProfile, ProfileId } from "./erp-profiles";

type Bilingual = [de: string, en: string];
type Reference = { title: string; url: string };
type Term = { concept: Bilingual; wording: Bilingual; note: Bilingual; references: Reference[] };

const windchillQuickstart = {
  title: "PTC · Windchill Quickstart-Handbuch",
  url: "https://wscad.sharepoint.com/:b:/s/Produktmanagement/IQCGnT0KeSLeT7p4mD8rFUgqAak1zFKB5QbxVNf12atx3jw?e=Bbbr1J",
};
const windchillPart = {
  title: "PTC · Part Information Page",
  url: "https://support.ptc.com/help/windchill/r13.1.2.0/en/Windchill_Help_Center/parts/PMPartEndItemDetails.html",
};
const windchillStructure = {
  title: "PTC · Teilestrukturbereich",
  url: "https://support.ptc.com/help/windchill/r2027.0.0.0/de/Windchill_Help_Center/prodstructure/PMStructurePaneAbout.html",
};
const windchillFolders = {
  title: "PTC · Ordnerinhalt",
  url: "https://support.ptc.com/help/windchill/r2027.0.0.0/de/Windchill_Help_Center/folders/OviewFolderActionsRef.html",
};
const windchillInfo = {
  title: "PTC · Informationsseiten",
  url: "https://support.ptc.com/help/windchill/r2027.0.0.0/de/Windchill_Help_Center/objectoview/ObjectOviewInfoPagesAbout.html",
};
const vaultDe = {
  title: "Autodesk · Artikeldatensatzdetails (DE)",
  url: "https://help.autodesk.com/cloudhelp/2025/DEU/Vault-General/files/GUID-9196C52E-E194-42F9-9503-162685A86EDA.htm",
};
const vaultEn = {
  title: "Autodesk · Item Record Details (EN)",
  url: "https://help.autodesk.com/cloudhelp/2025/ENU/Vault-General/files/GUID-9196C52E-E194-42F9-9503-162685A86EDA.htm",
};
const vaultCreate = {
  title: "Autodesk · Erstellen eines Artikels",
  url: "https://help.autodesk.com/cloudhelp/Help/DEU/Vault/files/GUID-925F1AFF-B211-435E-A9CB-4F2FD951C482.htm",
};
const electrix = {
  title: "WSCAD · Article Database API",
  url: "https://wscad-my.sharepoint.com/:b:/p/drolo/IQDauV6nTLyjQKWZHlH-P1JTARFF9ZuHbEYsIlDyQKQiftI?e=sqTlek",
};
const windchillOccurrences = {
  title: "PTC · Vorkommen und Referenz-Designatoren",
  url: "https://support.ptc.com/help/windchill/plus/r13.1.2.0/de/Windchill_Help_Center/prodstructure/PMOccurrenceDisplay.html",
};
const vaultOccurrences = {
  title: "Autodesk · Instance Properties and Vault",
  url: "https://help.autodesk.com/cloudhelp/2026/ENU/Vault-General/files/GUID-26DB79EC-957B-4A11-A260-5D3359662904.htm",
};

function ArticleMappingHelp({ profileId }: { profileId: "plm" | "vault" }) {
  const { t, language } = useLanguage();
  const profile: ErpProfile = erpProfiles[profileId];
  const standardFields = profileId === "vault" ? ["description", "longDescription"] : ["description"];
  const number = language === "en" && profile.itemNumberEnglish ? profile.itemNumberEnglish : t(profile.itemNumber);
  return <article className="panel import-section">
    <h3>{t("Feldzuordnung für den SQLite-Erstimport")} · {profile.label}</h3>
    <div className="terminology-table"><table>
      <thead><tr><th scope="col">{t("ERP-Zielfeld")}</th><th scope="col">{t("ELECTRIX-Quelle")}</th><th scope="col">{t("Einordnung")}</th></tr></thead>
      <tbody>
        <tr><th scope="row">{number}</th><td>{t("Automatisch vergeben")}</td><td>{t("Dokumentiertes Standardfeld")}</td></tr>
        <tr><th scope="row">{t("ELECTRIX-Artikelnummer")}</th><td><code>article.artNumber</code></td><td>{t("Quellkennung im Mockup")}</td></tr>
        {targetFields.map(field => <tr key={field.key}>
          <th scope="row">{t(profile.fieldLabels[field.key] ?? field.label)}</th>
          <td>{field.key === "description" ? <><code>artBEZEICHNUNG1</code> · {t("ersatzweise")} <code>artTypeName</code></>
            : field.key === "manufacturer" ? <><code>artManufacturer</code> · <code>adress.adrName</code></>
            : <code>{sqliteMapping[field.key]}</code>}</td>
          <td>{t(standardFields.includes(field.key) ? "Dokumentiertes Standardfeld" : "Mockup-Feld, im Zielsystem zu konfigurieren")}</td>
        </tr>)}
      </tbody>
    </table></div>
    <p>{t("Quellen")} · {profileId === "vault" ? <><a href={vaultDe.url}>{vaultDe.title}</a> · <a href={vaultEn.url}>{vaultEn.title}</a></>
      : <><a href={windchillStructure.url}>{windchillStructure.title}</a> · <a href={windchillPart.url}>{windchillPart.title}</a></>}</p>
  </article>;
}

const windchillTerms: Term[] = [
  { concept: ["Navigation", "Navigation"], wording: ["Navigator", "Navigator"],
    note: ["Seitlicher Bereich für den Zugriff auf Kontexte und Seiten. Siehe Quickstart, S. 3.", "Side panel for browsing contexts and pages. See the Quickstart, p. 3."], references: [windchillQuickstart] },
  { concept: ["Objekt und Liste", "Object and list"], wording: ["Teil · Ordnerinhalt", "Part · Folder Contents"],
    note: ["Ein Teil ist ein Bauteil oder eine Baugruppe. Ordnerinhalt ist eine Objekttabelle im aktuellen Kontext.", "A part represents a component or assembly. Folder Contents lists objects in the current context."], references: [windchillFolders, windchillPart] },
  { concept: ["Führende Nummer", "Master identifier"], wording: ["Nummer", "Number"],
    note: ["PTC spricht im Fließtext auch von der Teilenummer. Im Mockup bezeichnet Nummer die Nummer des führenden Systems.", "PTC also refers to it as the part number in prose. In the mockup, Number is the identifier in the master system."], references: [windchillStructure, windchillQuickstart] },
  { concept: ["Objektattribute", "Object attributes"], wording: ["Name · Version", "Name · Version"],
    note: ["Name bezeichnet das Teil. Version ist eine eigene Angabe. Das Mockup zeigt keine Windchill-Version an, weil es keine Windchill-Versionsdaten hat.", "Name identifies the part by name. Version is a separate attribute. The mockup has no Windchill version data to display."], references: [windchillStructure, windchillQuickstart] },
  { concept: ["Objektansicht", "Object view"], wording: ["Teile-Informationsseite · Details · Struktur", "Part Information Page · Details · Structure"],
    note: ["Informationen anzeigen öffnet die Objektseite. Details zeigt Attribute. Struktur zeigt die Teilestruktur.", "View Information opens the object page. Details shows attributes. Structure shows the part structure."], references: [windchillInfo, windchillPart, windchillStructure] },
];

const vaultTerms: Term[] = [
  { concept: ["Objekt und Liste", "Object and list"], wording: ["Artikel · Stammdaten", "Item · Item Master"],
    note: ["Das Mockup orientiert sich am Vault-Professional-Client und dessen Artikelliste.", "The mockup follows the item list pattern documented for the Vault Professional client."], references: [vaultDe, vaultEn, vaultCreate] },
  { concept: ["Führende Nummer", "Master identifier"], wording: ["Artikelnummer", "Item number"],
    note: ["Die Artikelnummer ist die Kennung des Artikels. Autodesk beschreibt ein konfigurierbares Nummernformat.", "The item number identifies the item. Autodesk documents a configurable numbering format."], references: [vaultDe, vaultEn, vaultCreate] },
  { concept: ["Objektattribute", "Object attributes"], wording: ["Titel · Beschreibung · Revision · Status", "Title · Description · Revision · Lifecycle state"],
    note: ["Titel und Beschreibung sind eigene Felder. Revision und Status beziehen sich auf den Artikeldatensatz in Vault.", "Title and Description are separate fields. Revision and Lifecycle state belong to the Vault item record."], references: [vaultDe, vaultEn] },
  { concept: ["Objektansicht", "Object view"], wording: ["Vorschaufenster · Allgemein", "Preview Pane · General"],
    note: ["Die Vorschau zeigt Informationen zum ausgewählten Artikel unter der Liste an.", "The preview below the list shows information about the selected item."], references: [vaultDe, vaultEn] },
  { concept: ["Struktur und Verweise", "Structure and references"], wording: ["Stückliste · Wiederverwendung", "Bill of Materials · Where Used"],
    note: ["Stückliste zeigt die Positionen des Artikels. Wiederverwendung zeigt übergeordnete Artikel, die auf ihn verweisen.", "Bill of Materials shows the item's components. Where Used shows parent items that reference it."], references: [vaultDe, vaultEn] },
];

const erpTerms: Term[] = [
  { concept: ["Führende Nummer", "Master identifier"], wording: ["TeileID", "Item ID"],
    note: ["Bezeichnung des generischen ERP-Profils. Das Mockup vergibt dafür sechsstellige Nummern.", "Label in the generic ERP profile. The mockup assigns six-digit numbers."], references: [] },
  { concept: ["Liste und Benennung", "List and name"], wording: ["Artikelstamm · Bezeichnung", "Article master · Description"],
    note: ["Bezeichnungen dieser Simulation für die Artikelliste und den Namen im ERP.", "Labels used by this simulation for the article list and the ERP article name."], references: [] },
];

const groups = {
  plm: { title: "PTC Windchill", terms: windchillTerms },
  vault: { title: "Autodesk Vault Professional", terms: vaultTerms },
  erp: { title: "ERP · Listenansicht", terms: erpTerms },
};

export default function TerminologyHelp({ activeProfile }: { activeProfile: ProfileId }) {
  const { language, t } = useLanguage();
  const [selected, setSelected] = useState<ProfileId>(activeProfile);
  const [query, setQuery] = useState("");
  const group = groups[selected];
  const index = language === "en" ? 1 : 0;
  const term = query.trim().toLocaleLowerCase(language);
  const results = group.terms.filter(row => [row.concept, row.wording, row.note].flat()
    .some(value => value.toLocaleLowerCase(language).includes(term)));
  return (
    <section className="page-stack terminology-help">
      <article className="panel import-section">
        <h2>{t("Benutzerhandbuch")}</h2>
        <p>{t("Anleitung für Start, Artikelimport und Projektstücklisten.")}</p>
        <a href={language === "en" ? "/user-guide.html" : "/benutzerhandbuch.html"} target="_blank" rel="noreferrer">
          {t("Benutzerhandbuch öffnen")}
        </a>
      </article>
      <article className="panel import-section">
        <h2>{t("Begriffe der Systemprofile")}</h2>
        <p>{t("Die Hilfe zeigt die bestätigten Bezeichnungen auf Deutsch und Englisch und verlinkt die Quellen.")}</p>
        <div className="terminology-controls">
          <label>{t("Systemprofil")}
            <select value={selected} onChange={event => setSelected(event.target.value as ProfileId)}>
              {Object.entries(groups).map(([id, value]) => <option key={id} value={id}>{t(value.title)}</option>)}
            </select>
          </label>
          <label>{t("Begriffe suchen")}
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} />
          </label>
        </div>
        <h3>{t(group.title)}</h3>
        <div className="terminology-table"><table>
          <thead><tr><th scope="col">{t("Kontext")}</th><th scope="col" lang="de">Deutsch</th>
            <th scope="col" lang="en">English</th><th scope="col">{t("Einordnung und Quellen")}</th></tr></thead>
          <tbody>{results.map(row => <tr key={row.concept[0]}>
            <th scope="row">{row.concept[index]}</th><td lang="de">{row.wording[0]}</td>
            <td lang="en">{row.wording[1]}</td><td>{row.note[index]}
              {row.references.length > 0 && <ul>{row.references.map(source => <li key={source.url}>
                <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
              </li>)}</ul>}
            </td>
          </tr>)}</tbody>
        </table></div>
        {!results.length && <p>{t("Keine passenden Begriffe gefunden.")}</p>}
      </article>
      {selected !== "erp" && <ArticleMappingHelp profileId={selected} />}
      {selected !== "erp" && <article className="panel import-section">
        <h3>{t("Geplante Übernahme von Verbauungsdaten")}</h3>
        <p>{t("AOK, Referenzkennzeichen und Symboltexte gehören zur konkreten Verwendung eines Artikels im Projekt. Eine Stücklistenposition kann mehrere Verbauungen desselben Artikels enthalten.")}</p>
        <p>{t(selected === "plm"
          ? "Windchill dokumentiert den Referenz-Designator am Vorkommen. Die Zuordnung von AOK und Symboltexten erfordert projektspezifische Eigenschaften."
          : "Vault dokumentiert konfigurierbare Eigenschaften an Stücklistenpositionen. Für die ELECTRIX-Verbauung ist ein eigenes Mapping vorgesehen.")}</p>
        <a href={selected === "plm" ? windchillOccurrences.url : vaultOccurrences.url}>
          {selected === "plm" ? windchillOccurrences.title : vaultOccurrences.title}
        </a>
      </article>}
      <article className="panel import-section">
        <h3>ELECTRIX</h3>
        <p>{t("Die ELECTRIX-Artikelnummer bezeichnet die Quellnummer aus der Artikeldatenbank. Erstimport, Feldzuordnung und ELECTRIX-Aufrufe sind Funktionen dieses Mockups.")}</p>
        <a href={electrix.url} target="_blank" rel="noreferrer">{electrix.title}</a>
        <p>{t("Die konkreten Felder und Registerkarten einer Kundeninstallation können von Version, Edition und Konfiguration abhängen.")}</p>
      </article>
    </section>
  );
}
