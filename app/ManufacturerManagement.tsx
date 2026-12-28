"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { assertSource, databasePath, readDatabase, readManufacturerArticles, type ApiCall, type ImportMode, type SourceDatabase } from "./article-import";
import { articleResponse } from "./erp-article-fields";
import { useLanguage } from "./i18n";
import { articleRoute } from "./part-database-actions";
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
type References = Awaited<ReturnType<typeof readManufacturerArticles>>;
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
  const [referenceRequest, setReferenceRequest] = useState(0);
  const [references, setReferences] = useState<References | null>(null);
  const [referenceProgress, setReferenceProgress] = useState<{ done: number; total: number }>();
  const [referenceError, setReferenceError] = useState("");
  const [deleteConflict, setDeleteConflict] = useState(false);
  const [openedArticle, setOpenedArticle] = useState("");
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const deleteHeadingId = useId();
  const deleteDescriptionId = useId();
  const articleHeadingId = useId();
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

  useEffect(() => {
    if (!deleteTarget) return;
    const { manufacturer, source } = deleteTarget;
    const controller = new AbortController();
    const { signal } = controller;
    void readManufacturerArticles(callApi, source, manufacturer.id,
      (done, total) => setReferenceProgress({ done, total }), signal, sourceChanged)
      .then(items => { if (!signal.aborted) setReferences(items); })
      .catch(error => { if (!signal.aborted) setReferenceError(errorText(error)); });
    return () => controller.abort();
  }, [callApi, deleteTarget, referenceRequest]);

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
    setOpenedArticle("");
    setDeleteConflict(false);
    reloadReferences();
    setDeleteTarget({ manufacturer, source: listing.source });
    deleteDialog.current?.showModal();
  }

  function reloadReferences() {
    setReferences(null);
    setReferenceProgress(undefined);
    setReferenceError("");
    setReferenceRequest(previous => previous + 1);
  }

  const checkingReferences = !references && !referenceError;
  const hasReferences = Boolean(references?.length);
  const canDelete = references?.length === 0 && !deleteConflict;

  async function remove(event: FormEvent) {
    event.preventDefault();
    if (!deleteTarget || !listing || operation.current || !canDelete) return;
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
        setDeleteConflict(true);
        reloadReferences();
        return;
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
      operation.current = false;
      setBusy(false);
    }
    deleteDialog.current?.close();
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
      aria-labelledby={openedArticle ? articleHeadingId : deleteHeadingId} aria-describedby={openedArticle ? undefined : deleteDescriptionId}
      onCancel={event => { if (operation.current) event.preventDefault(); }}
      onClose={() => setDeleteTarget(null)}>
      {openedArticle && deleteTarget ? <ManufacturerArticleDetails key={openedArticle} headingId={articleHeadingId} number={openedArticle}
        source={deleteTarget.source} callApi={callApi} onBack={() => setOpenedArticle("")} /> : <>
        <header><h2 id={deleteHeadingId}>{t("Hersteller löschen")}</h2></header>
        <form className="project-details-body manufacturer-panel" onSubmit={remove}>
          <p id={deleteDescriptionId}>{deleteTarget && t("Hersteller „{name}“ (ID {id}) aus der aktiven Artikeldatenbank löschen?",
            { name: deleteTarget.manufacturer.values.name || "—", id: deleteTarget.manufacturer.id })}</p>
          {(hasReferences || deleteConflict) && deleteTarget && <p className="manufacturer-blocked" role="alert">
            {t("„{name}“ kann nicht gelöscht werden, weil der Hersteller noch mindestens einem Artikel zugeordnet ist. Ändere oder entferne zuerst die Zuordnung.",
              { name: deleteTarget.manufacturer.values.name || String(deleteTarget.manufacturer.id) })}
          </p>}
          {checkingReferences && <p role="status">{referenceProgress
            ? t("Artikeldetails werden geladen ({done} / {total}) …", referenceProgress) : t("Artikelnummern werden geladen …")}</p>}
          {referenceError && <p role="alert">{t("Die Artikelzuordnungen konnten nicht geladen werden.")} {t(referenceError)}</p>}
          {references && (references.length ? <div>
            <h3>{t("Zugeordnete Artikel ({count})", { count: references.length })}</h3>
            <ul className="manufacturer-article-links">
              {references.map(({ number, description }) => <li key={number}>
                <a href={`#${articleHeadingId}`} onClick={event => { event.preventDefault(); setOpenedArticle(number); }}>{number}</a>
                {description && <span>{description}</span>}
              </li>)}
            </ul>
          </div> : <p>{t("Keine zugeordneten Artikel gefunden.")}</p>)}
          <div className="manufacturer-row-actions">
            <button type="button" className="secondary" autoFocus disabled={busy}
              onClick={() => deleteDialog.current?.close()}>{t("Abbrechen")}</button>
            {(hasReferences || referenceError || (deleteConflict && !checkingReferences)) && <button type="button" className="secondary" disabled={busy}
              onClick={() => { setDeleteConflict(false); reloadReferences(); }}>{t("Artikelzuordnungen neu laden")}</button>}
            <button type="submit" className="secondary manufacturer-delete-confirm" disabled={busy || !canDelete}>
              {t(busy ? "Wird gelöscht …" : "Löschen bestätigen")}
            </button>
          </div>
        </form>
      </>}
    </dialog>
  </section>;
}

function ManufacturerArticleDetails({ headingId, number, source, callApi, onBack }: {
  headingId: string; number: string; source: SourceDatabase; callApi: ApiCall; onBack: () => void;
}) {
  const { t } = useLanguage();
  const heading = useRef<HTMLHeadingElement>(null);
  const [details, setDetails] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    let active = true;
    async function read() {
      try {
        await assertSource(callApi, source, sourceChanged);
        if (!active) return;
        const { data } = await articleResponse(callApi, articleRoute("check", number), "GET");
        await assertSource(callApi, source, sourceChanged);
        if (data.number !== number) throw new Error("Die Artikelnummer in der ELECTRIX-Antwort stimmt nicht überein.");
        if (active) setDetails(data);
      } catch (reason) {
        if (active) setError(errorText(reason));
      }
    }
    void read();
    return () => { active = false; };
  }, [callApi, number, source]);

  return <>
    <header>
      <h2 id={headingId} ref={heading} tabIndex={-1}>{t("Artikeldetails")} · {number}</h2>
      <button type="button" className="secondary" onClick={onBack}>{t("Zurück zu den Artikelzuordnungen")}</button>
    </header>
    <section className="project-details-body manufacturer-panel">
      {error ? <p role="alert">{t(error)}</p> : details ? <>
        <dl className="project-fields">
          {([
            ["ELECTRIX-Artikelnummer", details.number], ["Typbezeichnung", details.typeName],
            ["Beschreibung 1", details.description1], ["Beschreibung 2", details.description2],
            ["Bestellnummer", details.orderNumber], ["Hersteller-ID", details.manufacturerId],
          ] as const).map(([label, value]) => <div key={label}>
            <dt>{t(label)}</dt><dd>{typeof value === "number" || (typeof value === "string" && value) ? value : "—"}</dd>
          </div>)}
        </dl>
        <details><summary>{t("Vollständige Artikeldaten (JSON)")}</summary><pre className="manufacturer-article-json">{JSON.stringify(details, null, 2)}</pre></details>
      </> : <p role="status">{t("Artikeldetails werden geladen …")}</p>}
    </section>
  </>;
}
