"use client";

import { useId, useState, type FormEvent } from "react";
import type { ApiCall, ImportMode } from "./article-import";
import { useLanguage } from "./i18n";
import { articleMethod, articleRoute, demoManufacturers, searchManufacturers, type DirectForm, type DirectMode } from "./part-database-actions";

export default function DirectArticleActions({ mode, setMode, form, setForm, response, busy, run, environment, callApi }: {
  mode: DirectMode;
  setMode: (mode: DirectMode) => void;
  form: DirectForm;
  setForm: (form: DirectForm) => void;
  response: string;
  busy: boolean;
  run: (event: FormEvent) => void;
  environment: ImportMode;
  callApi: ApiCall;
}) {
  const { t } = useLanguage();
  const set = (key: keyof DirectForm, value: string) => setForm({ ...form, [key]: value });
  return <section className="page-stack">
    <div className="section-intro">
      <div><h2>{t("Direkte Artikelaktionen")}</h2><p>{t("Die ELECTRIX-Artikelnummer ist der eindeutige Schlüssel in der aktiven Artikeldatenbank.")}</p></div>
      <span className="direction-badge neutral">{environment === "mock" ? t("Demo-Antworten") : "ELECTRIX Live"}</span>
    </div>
    <div className="action-tabs" role="group" aria-label={t("Direkte Artikelaktionen")}>
      <button type="button" className={mode === "check" ? "active" : ""} aria-pressed={mode === "check"} disabled={busy} onClick={() => setMode("check")}>{t("1 · Existenz prüfen")}</button>
      <button type="button" className={mode === "create" ? "active" : ""} aria-pressed={mode === "create"} disabled={busy} onClick={() => setMode("create")}>{t("2 · Neu anlegen")}</button>
      <button type="button" className={mode === "update" ? "active" : ""} aria-pressed={mode === "update"} disabled={busy} onClick={() => setMode("update")}>{t("3 · Ändern")}</button>
    </div>
    <div className="workflow-grid direct-grid">
      <form className="panel direct-form" onSubmit={run}>
        <div className="panel-heading"><h3>{t(mode === "check" ? "Artikelnummer prüfen" : mode === "create" ? "Artikel anlegen" : "Artikel ändern")}</h3></div>
        <label>{t("ELECTRIX-Artikelnummer")}<input value={form.partNumber} onChange={event => set("partNumber", event.target.value)} required disabled={busy} /></label>
        {mode !== "check" && <>
          {mode === "update" && <p className="security-note">{t("Leere Felder bleiben unverändert. Die Artikelnummer bestimmt, welcher Artikel geändert wird.")}</p>}
          <label>{t("Beschreibung 1")}<input value={form.name} onChange={event => set("name", event.target.value)} disabled={busy} /></label>
          <label>{t("Beschreibung 2")}<input value={form.description} onChange={event => set("description", event.target.value)} disabled={busy} /></label>
          <ManufacturerPicker key={environment} environment={environment} callApi={callApi} value={form.manufacturerId}
            onChange={value => set("manufacturerId", value)} busy={busy} />
          <div className="form-row">
            <label>{t("Listenpreis")}<input type="number" step="any" value={form.price} onChange={event => set("price", event.target.value)} disabled={busy} /></label>
            <label>{t("Währung")}<input value={form.currency} onChange={event => set("currency", event.target.value)} disabled={busy} /></label>
          </div>
        </>}
        <code className="endpoint-label">{articleMethod(mode)} {articleRoute(mode, form.partNumber.trim() || "…")}</code>
        <button className="primary full" disabled={busy}>{t(busy ? "Aufruf läuft …" : mode === "check" ? "Jetzt prüfen" : mode === "create" ? "Jetzt direkt anlegen" : "Jetzt direkt ändern")}</button>
      </form>
      <article className="panel">
        <div className="panel-heading"><h3>HTTP Response</h3></div>
        <div className="response-box tall">
          <div><strong>{environment === "mock" ? "ELECTRIX / Demo" : "ELECTRIX Live"}</strong><button type="button" onClick={() => navigator.clipboard?.writeText(response)}>{t("Kopieren")}</button></div>
          <pre>{t(response)}</pre>
        </div>
      </article>
    </div>
  </section>;
}

export function ManufacturerPicker({ environment, callApi, value, onChange, busy }: {
  environment: ImportMode;
  callApi: ApiCall;
  value: string;
  onChange: (value: string) => void;
  busy: boolean;
}) {
  const { t } = useLanguage();
  const resultId = useId();
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<Awaited<ReturnType<typeof searchManufacturers>> | null>(null);
  const [error, setError] = useState("");
  const [searching, setSearching] = useState(false);
  const disabled = busy || searching;

  async function search() {
    const term = query.trim();
    if (!term || disabled) return;
    setSearching(true);
    setResult(null);
    setError("");
    try { setResult(await searchManufacturers(callApi, term)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Die Herstellersuche ist fehlgeschlagen."); }
    finally { setSearching(false); }
  }

  if (environment === "mock") return <label>{t("Hersteller")}
    <select value={value} onChange={event => onChange(event.target.value)} disabled={busy}>
      <option value="">—</option>
      {demoManufacturers.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
    </select>
  </label>;

  return <div className="direct-manufacturer">
    <label>{t("Hersteller-ID in der Quelldatenbank")}
      <input type="number" min="1" max="2147483647" step="1" value={value} onChange={event => onChange(event.target.value)} disabled={busy} />
    </label>
    <div className="direct-manufacturer-search">
      <label>{t("Herstellername suchen")}<input type="search" value={query} onChange={event => { setQuery(event.target.value); setResult(null); setError(""); }}
        disabled={disabled} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void search(); } }} /></label>
      <button type="button" className="secondary" disabled={disabled || !query.trim()} onClick={search}>{t(searching ? "Wird gesucht …" : "Suchen")}</button>
    </div>
    {error && <p role="alert">{t(error)}</p>}
    {result && (!result.items.length ? <p role="status">{t("Keine Hersteller gefunden.")}</p> : <>
      <label htmlFor={resultId}>{t("Hersteller auswählen")}</label>
      <select id={resultId} value={result.items.some(item => String(item.id) === value) ? value : ""} disabled={busy}
        onChange={event => { if (event.target.value) onChange(event.target.value); }}>
        <option value="" disabled>—</option>
        {result.items.map(item => <option value={item.id} key={item.id}>{item.name} ({item.id})</option>)}
      </select>
      {result.total > result.items.length && <p className="security-note">{t("Die ersten 20 Treffer werden angezeigt. Grenze die Suche bei Bedarf ein.")}</p>}
    </>)}
  </div>;
}
