"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { assertSource, databasePath, readDatabase, type ApiCall, type ImportMode, type SourceDatabase } from "./article-import";
import { articleResponse } from "./erp-article-fields";
import { useLanguage } from "./i18n";
import ResponseNotice from "./ResponseNotice";
import "./manufacturer-management.css";

const route = `${databasePath}/manufacturers`;
const pageSize = 25;
const sourceChanged = "Die aktive Artikeldatenbank hat gewechselt. Lade die Herstellerliste neu.";
const manufacturerFields = {
  name: "Herstellername", shortName: "Kurzname", abbreviation: "Internes Kürzel", type: "Typ",
  contactPerson: "Kontaktperson", department: "Abteilung", comment: "Herstellerkommentar",
  street: "Straße", postOfficeBox: "Postfach", postalCode: "Postleitzahl", town: "Stadt",
  state: "Bundesland", country: "Land", phone: "Telefon", mobile: "Mobiltelefon",
  fax: "Fax", email: "E-Mail", homepage: "Website", minOrderValue: "Mindestbestellwert",
} as const;
type Field = keyof typeof manufacturerFields;
type Values = Partial<Record<Field, string>>;
type Manufacturer = { id: number; values: Values };
type Listing = { source: SourceDatabase; rows: Manufacturer[]; total: number; pages: number };
type Editor = { source: SourceDatabase; current: Manufacturer | null; values: Values };
type DeleteTarget = { manufacturer: Manufacturer; source: SourceDatabase };
type Notice = { tone: "error" | "success"; text: string };
const fieldEntries = Object.entries(manufacturerFields) as [Field, string][];

function readManufacturer(record: unknown): Manufacturer {
  if (!record || typeof record !== "object" || !("id" in record) ||
      typeof record.id !== "number" || !Number.isInteger(record.id)) {
    throw new Error("Die API hat keinen gültigen Hersteller geliefert.");
  }
  const data = record as Record<string, unknown>;
  const values: Values = {};
  for (const [field] of fieldEntries) {
    const value = data[field];
    if (typeof value === "string" || typeof value === "number") values[field] = String(value);
  }
  return { id: record.id, values };
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Der Herstelleraufruf ist fehlgeschlagen.";
}

export default function ManufacturerManagement({ mode, callApi, onSettings }: {
  mode: ImportMode; callApi: ApiCall; onSettings: () => void;
}) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [request, setRequest] = useState({ term: "", page: 1 });
  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(mode === "live");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const deleteHeadingId = useId();
  const deleteDescriptionId = useId();
  const operation = useRef(false);

  useEffect(() => {
    if (mode !== "live") return;
    let active = true;
    async function readList() {
      try {
        const source = await readDatabase(callApi);
        if (!active) return;
        const { term, page } = request;
        const params = new URLSearchParams({ pagenumber: String(page), pagesize: String(pageSize) });
        if (term) params.set("value", term);
        const path = `${route}${term ? "/search" : ""}?${params}`;
        const { data } = await articleResponse(callApi, path, "GET");
        const { items, totalCount, totalPages } = data;
        const rows = Array.isArray(items) ? items.map(readManufacturer) : totalCount === 0 && items == null ? [] : null;
        if (!rows || typeof totalCount !== "number" || typeof totalPages !== "number") {
          throw new Error("Die API hat keine verwertbare Herstellerliste geliefert.");
        }
        if (!active) return;
        await assertSource(callApi, source, sourceChanged);
        if (active) setListing({ source, rows, total: totalCount, pages: totalPages });
      } catch (error) {
        if (active) setNotice({ tone: "error", text: errorText(error) });
      } finally {
        if (active) setLoading(false);
      }
    }
    void readList();
    return () => { active = false; };
  }, [callApi, mode, request]);

  function loadList(term: string, page = 1) {
    setListing(null);
    setLoading(true);
    setRequest({ term, page });
  }

  async function edit(id: number) {
    if (!listing || operation.current) return;
    operation.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const { source } = listing;
      const { data } = await articleResponse(callApi, `${route}/${id}`, "GET");
      await assertSource(callApi, source, sourceChanged);
      const current = readManufacturer(data);
      if (current.id !== id) throw new Error("Die Hersteller-ID in der ELECTRIX-Antwort stimmt nicht überein.");
      setEditor({ source, current, values: current.values });
    } catch (error) {
      setNotice({ tone: "error", text: errorText(error) });
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!editor || operation.current) return;
    const { values, current, source } = editor;
    const body: Record<string, string | number | null> = {};
    for (const [field] of fieldEntries) {
      const value = (values[field] ?? "").trim();
      if (current ? (values[field] ?? "") === (current.values[field] ?? "") : !value) continue;
      body[field] = field === "minOrderValue" ? (value ? Number(value) : null) : value;
    }
    if (!Object.keys(body).length) return;
    if (!current && !body.name) {
      setNotice({ tone: "error", text: "Der Herstellername ist erforderlich." });
      return;
    }
    operation.current = true;
    setBusy(true);
    setNotice(null);
    try {
      await assertSource(callApi, source, sourceChanged);
      const { httpStatus } = await articleResponse(callApi, current ? `${route}/${current.id}` : route,
        current ? "PATCH" : "POST", body);
      setEditor(null);
      if (current) loadList(request.term, request.page);
      else {
        const name = values.name?.trim() ?? "";
        setQuery(name);
        loadList(name);
      }
      setNotice({ tone: "success", text: t(current ? "Hersteller gespeichert (HTTP {status})." : "Hersteller angelegt (HTTP {status}).", { status: httpStatus }) });
    } catch (error) {
      setNotice({ tone: "error", text: errorText(error) });
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  function confirmDelete(manufacturer: Manufacturer) {
    if (!listing || operation.current) return;
    setNotice(null);
    setDeleteTarget({ manufacturer, source: listing.source });
    deleteDialog.current?.showModal();
  }

  async function remove(event: FormEvent) {
    event.preventDefault();
    if (!deleteTarget || !listing || operation.current) return;
    const { manufacturer, source } = deleteTarget;
    operation.current = true;
    setBusy(true);
    try {
      await assertSource(callApi, source, sourceChanged);
      const { httpStatus, payload } = await callApi(`${route}/${manufacturer.id}`, "DELETE");
      const name = manufacturer.values.name || String(manufacturer.id);
      const problem = payload as { data?: { code?: unknown; detail?: unknown; title?: unknown }; error?: unknown } | null;
      const code = problem?.data?.code;
      if (httpStatus === 409 && (!code || code === "ManufacturerInUse")) {
        setNotice({ tone: "error", text: t("„{name}“ kann nicht gelöscht werden, weil der Hersteller noch mindestens einem Artikel zugeordnet ist. Ändere oder entferne zuerst die Zuordnung.", { name }) });
      } else if (httpStatus === 204) {
        const page = listing.rows.length === 1 ? Math.max(1, request.page - 1) : request.page;
        loadList(request.term, page);
        setNotice({ tone: "success", text: t("Hersteller „{name}“ gelöscht (HTTP 204).", { name }) });
      } else {
        const detail = problem?.data?.detail ?? problem?.data?.title ?? problem?.error;
        const message = t("Der Hersteller konnte nicht gelöscht werden (HTTP {status}).", { status: httpStatus });
        setNotice({ tone: "error", text: typeof detail === "string" ? `${message} ${detail}` : message });
      }
    } catch (error) {
      setNotice({ tone: "error", text: errorText(error) });
    } finally {
      deleteDialog.current?.close();
      operation.current = false;
      setBusy(false);
    }
  }

  if (mode === "mock") return <section className="panel manufacturer-panel">
    <p>{t("Verbinde das Mockup mit ELECTRIX, um Hersteller in der aktiven Artikeldatenbank anzuzeigen und zu bearbeiten.")}</p>
    <button type="button" className="primary" onClick={onSettings}>{t("Zur Verbindung")}</button>
  </section>;

  const source = editor?.source ?? listing?.source;
  const changed = editor && fieldEntries.some(([field]) =>
    (editor.values[field] ?? "") !== (editor.current?.values[field] ?? ""));

  return <section className="article-import page-stack">
    {notice && <ResponseNotice tone={notice.tone} text={t(notice.text)} onDismiss={() => setNotice(null)} />}
    <div className="panel import-section manufacturer-panel">
      {source && <p className="import-source"><strong>{t("Aktive Artikeldatenbank")}</strong> {source.name}</p>}
      {editor ? <form className="manufacturer-editor" onSubmit={save}>
        <h3>{t(editor.current ? "Hersteller bearbeiten" : "Neuer Hersteller")}</h3>
        {editor.current && <p>{t("Hersteller-ID")} {editor.current.id}</p>}
        <div className="manufacturer-fields">
          {fieldEntries.map(([field, label]) => {
            const value = editor.values[field] ?? "";
            const onChange = (next: string) => setEditor({ ...editor, values: { ...editor.values, [field]: next } });
            return <label key={field}>{t(label)}
              {field === "comment" ? <textarea value={value} onChange={event => onChange(event.target.value)} disabled={busy} rows={2} />
                : <input type={field === "minOrderValue" ? "number" : "text"}
                  min={field === "minOrderValue" ? -2147483648 : undefined} max={field === "minOrderValue" ? 2147483647 : undefined}
                  step={field === "minOrderValue" ? 1 : undefined} required={field === "name" && !editor.current}
                  value={value} disabled={busy} onChange={event => onChange(event.target.value)} />}
            </label>;
          })}
        </div>
        <div className="import-controls">
          <button type="submit" className="primary" disabled={busy || !changed || (!editor.current && !editor.values.name?.trim())}>
            {t(busy ? "Wird gespeichert …" : "Hersteller speichern")}
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => { setEditor(null); setNotice(null); }}>{t("Abbrechen")}</button>
        </div>
      </form> : <>
        <form className="import-controls" onSubmit={event => {
          event.preventDefault();
          setNotice(null);
          loadList(query.trim());
        }}>
          <label>{t("Hersteller suchen")}<input type="search" value={query} disabled={loading || busy} onChange={event => setQuery(event.target.value)} /></label>
          <button type="submit" className="secondary" disabled={loading || busy}>{t("Suchen")}</button>
          <button type="button" className="secondary" disabled={loading || busy}
            onClick={() => { setNotice(null); loadList(request.term); }}>{t("Liste neu laden")}</button>
          <button type="button" className="primary" disabled={!listing || busy}
            onClick={() => { if (listing) { setNotice(null); setEditor({ source: listing.source, current: null, values: {} }); } }}>
            {t("Neuer Hersteller")}
          </button>
        </form>
        {(loading || busy) && <p role="status">{t(busy ? "Hersteller wird geladen …" : "Hersteller werden geladen …")}</p>}
        {listing && <>
          {listing.rows.length ? <div className="import-table-scroll">
            <table aria-label={t("Herstellerliste")}>
              <thead><tr>{["Hersteller-ID", "Herstellername", "Kurzname", "Internes Kürzel", "Aktionen"].map(label =>
                <th scope="col" key={label}>{t(label)}</th>)}</tr></thead>
              <tbody>{listing.rows.map(manufacturer => {
                const { id, values } = manufacturer;
                const name = values.name || String(id);
                return <tr key={id}>
                  <td>{id}</td><td>{values.name || "—"}</td><td>{values.shortName || "—"}</td><td>{values.abbreviation || "—"}</td>
                  <td><div className="manufacturer-row-actions">
                    <button type="button" className="secondary" disabled={busy} aria-label={t("Hersteller {name} bearbeiten", { name })}
                      onClick={() => void edit(id)}>{t("Bearbeiten")}</button>
                    <button type="button" className="secondary" disabled={busy} aria-haspopup="dialog"
                      aria-label={t("Hersteller {name} löschen", { name })} onClick={() => confirmDelete(manufacturer)}>{t("Löschen")}</button>
                  </div></td>
                </tr>;
              })}</tbody>
            </table>
          </div> : <p>{t("Keine Hersteller gefunden.")}</p>}
          <div className="manufacturer-pages">
            <p>{t("Hersteller gesamt: {count}", { count: listing.total })}</p>
            {(listing.pages > 1 || request.page > 1) && <>
              <button type="button" className="secondary" disabled={busy || request.page <= 1}
                onClick={() => loadList(request.term, request.page - 1)}>{t("Vorherige Seite")}</button>
              <button type="button" className="secondary" disabled={busy || request.page >= listing.pages}
                onClick={() => loadList(request.term, request.page + 1)}>{t("Nächste Seite")}</button>
            </>}
          </div>
        </>}
      </>}
    </div>
    <dialog ref={deleteDialog} className="project-details-dialog manufacturer-delete-dialog"
      aria-labelledby={deleteHeadingId} aria-describedby={deleteDescriptionId}
      onCancel={event => { if (operation.current) event.preventDefault(); }}
      onClose={() => setDeleteTarget(null)}>
      <header><h2 id={deleteHeadingId}>{t("Hersteller löschen")}</h2></header>
      <form className="project-details-body manufacturer-panel" onSubmit={remove} aria-busy={busy}>
        <p id={deleteDescriptionId}>{deleteTarget && t("Hersteller „{name}“ (ID {id}) aus der aktiven Artikeldatenbank löschen?",
          { name: deleteTarget.manufacturer.values.name || "—", id: deleteTarget.manufacturer.id })}</p>
        <div className="manufacturer-row-actions">
          <button type="button" className="secondary" autoFocus disabled={busy}
            onClick={() => deleteDialog.current?.close()}>{t("Abbrechen")}</button>
          <button type="submit" className="secondary manufacturer-delete-confirm" disabled={busy}>
            {t(busy ? "Wird gelöscht …" : "Löschen bestätigen")}
          </button>
        </div>
      </form>
    </dialog>
  </section>;
}
