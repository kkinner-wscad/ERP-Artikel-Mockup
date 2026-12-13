"use client";

import { useId, useRef, useState } from "react";
import type { ApiCall } from "./article-import";
import { useLanguage } from "./i18n";
import { readProjectDetails, type ReportProject } from "./material-list";

const fieldLabels: Record<string, string> = {
  id: "ELECTRIX-Projekt-ID",
  projectname: "Projektname",
  projectpath: "Projektpfad",
  designation: "Projektbezeichnung",
  projectnumber: "ELECTRIX-Projektnummer",
  drawingnumber: "Zeichnungsnummer",
  projectdescription: "Projektbeschreibung",
  createdby: "Erstellt von",
  checkedby: "Geprüft von",
  date: "Datum",
  workingdirectory: "Arbeitsverzeichnis",
  externalconfiguration: "Externe Konfiguration",
  plant: "Anlage",
  manufacturer: "Hersteller",
  customer: "Kunde",
  structuretemplatefilefullpath: "Pfad der Strukturvorlage",
  name: "Name",
  number: "Nummer",
  values: "Werte",
  language: "Sprache",
  value: "Wert",
  type: "Typ",
  location: "Ort",
  properties: "Eigenschaften",
  protectionclass: "Schutzklasse",
  pinvalues: "Pin-Werte",
};

function ProjectFields({ data }: { data: Record<string, unknown> }) {
  const { t } = useLanguage();
  return <dl className="project-fields">{Object.entries(data).map(([field, value]) => {
    const key = field.toLowerCase();
    return <div key={field}>
      <dt>{Object.hasOwn(fieldLabels, key) ? t(fieldLabels[key]) : field}</dt>
      <dd><ProjectFieldValue value={value} /></dd>
    </div>;
  })}</dl>;
}

function ProjectFieldValue({ value }: { value: unknown }) {
  const { t } = useLanguage();
  if (value == null || value === "") return <span className="project-empty-value">{t("Leer")}</span>;
  if (typeof value === "boolean") return t(value ? "Ja" : "Nein");
  if (Array.isArray(value)) {
    return value.length
      ? <ul>{value.map((item, index) => <li key={index}><ProjectFieldValue value={item} /></li>)}</ul>
      : <span className="project-empty-value">{t("Leere Liste")}</span>;
  }
  if (typeof value === "object") {
    const fields = value as Record<string, unknown>;
    return Object.keys(fields).length ? <ProjectFields data={fields} /> : <span className="project-empty-value">{t("Leer")}</span>;
  }
  return String(value);
}

export default function ProjectDetailsDialog({ project, callApi, saved }: {
  project: ReportProject; callApi?: ApiCall; saved?: boolean;
}) {
  const { t } = useLanguage();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [fetched, setFetched] = useState<Record<string, unknown>>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const details = project.details ?? fetched;
  const fallback = {
    id: project.id, projectName: project.name, projectNumber: project.number, designation: project.designation,
    drawingNumber: project.drawingNumber, customer: project.customer,
  };

  async function open() {
    dialog.current?.showModal();
    if (details || !callApi || loading) return;
    setError("");
    setLoading(true);
    try { setFetched(await readProjectDetails(callApi, project.id)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Vollständige Projektdaten konnten nicht geladen werden."); }
    finally { setLoading(false); }
  }

  return <>
    <button type="button" className="secondary" aria-haspopup="dialog" aria-label={t("Projektdetails für {project}", { project: project.name })}
      onClick={open}>{t("Projektdetails")}</button>
    <dialog ref={dialog} className="project-details-dialog" aria-labelledby={titleId}>
      <header>
        <div>
          <h3 id={titleId}>{t("Projektdetails")}</h3>
          <p>{project.name}</p>
        </div>
        <form method="dialog"><button className="secondary" autoFocus>{t("Schließen")}</button></form>
      </header>
      <section className="project-details-body">
        {saved && details && <p>{t(fetched ? "Aktuell aus ELECTRIX geladen" : "Beim Import gespeicherte ELECTRIX-Projektdaten")}</p>}
        {loading && <p role="status">{t("Projektdaten werden geladen …")}</p>}
        {error && <p role="alert">{t("Vollständige Projektdaten konnten nicht geladen werden.")} {t(error)}</p>}
        <ProjectFields data={details ?? fallback} />
      </section>
    </dialog>
  </>;
}
