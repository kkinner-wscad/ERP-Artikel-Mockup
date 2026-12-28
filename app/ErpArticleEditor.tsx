"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ManufacturerPicker } from "./DirectArticleActions";
import { articleApi, articleFields, articleMapping, articleResponse, buildArticlePatch, demoArticleData, manufacturerName, updateDemoArticle,
  type ArticleApiResponse, type EditField } from "./erp-article-fields";
import { assertSource, databasePath, defaultMapping, readDatabase, readErpArticles, saveArticleChanges, saveNewArticles,
  type ApiCall, type ErpArticle, type ImportMode, type Mapping, type SourceDatabase } from "./article-import";
import { articleRequest, articleRoute, blankDirectForm, demoManufacturers, type DirectForm } from "./part-database-actions";
import { erpNumberTarget, transferErpNumbers } from "./erp-number-transfer";
import { categoryNameForSource, electrixCategoryName, isCategoryNameField } from "./electrix-categories";
import ResponseNotice from "./ResponseNotice";
import { useLanguage } from "./i18n";

export type ErpArticleConnection = {
  mode: ImportMode;
  address: string;
  callApi: ApiCall;
  reservedNumbers: string[];
};

const demoDatabase: SourceDatabase = { name: "Demo · ERP", databaseType: "Sqlite", isAvailable: true };

function message(error: unknown) {
  return error instanceof Error ? error.message : "Der direkte API-Aufruf ist fehlgeschlagen.";
}

export function CreateErpArticle({ connection, onClose, onSaved }: {
  connection: ErpArticleConnection;
  onClose: () => void;
  onSaved: (article: ErpArticle, transfer?: "done" | "failed") => void;
}) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const saving = useRef(false);
  const [form, setForm] = useState<DirectForm>(blankDirectForm);
  const [typeName, setTypeName] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [source, setSource] = useState<SourceDatabase | null>(null);
  const [numberTarget, setNumberTarget] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Parameters<typeof saveNewArticles>[1][number] | null>(null);
  const [pendingUnverified, setPendingUnverified] = useState(false);
  const { mode, address, callApi, reservedNumbers } = connection;
  const setField = (key: keyof DirectForm, value: string) => setForm(current => ({ ...current, [key]: value }));

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    let active = true;
    (mode === "mock" ? Promise.resolve(demoDatabase) : readDatabase(callApi)).then(value => {
      if (!active) return;
      if (mode === "live") setNumberTarget(erpNumberTarget(address, value));
      setSource(value);
    }).catch(reason => { if (active) setError(message(reason)); });
    return () => { active = false; };
  }, [mode, address, callApi]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving.current || !source) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      let candidate = pending;
      if (candidate && pendingUnverified) {
        await assertSource(callApi, source);
        const remote = await articleApi(callApi, articleRoute("check", candidate.sourceNumber));
        if (remote.number !== candidate.sourceNumber) throw new Error("Die Artikelnummer in der ELECTRIX-Antwort stimmt nicht überein.");
        setPendingUnverified(false);
      }
      if (!candidate) {
        const { number, path, method, changes } = articleRequest("create", form);
        const type = typeName.trim() || undefined;
        const order = orderNumber.trim() || undefined;
        const body = { number, ...changes, typeName: type, orderNumber: order };
        const sameNumber = (value: string) => value.toLowerCase() === number.toLowerCase();
        const stored = await readErpArticles(mode);
        if (stored.some(article => sameNumber(article.sourceNumber)) || (mode === "mock" && reservedNumbers.some(sameNumber))) {
          throw new Error("Die Artikelnummer ist bereits vorhanden.");
        }
        let name = mode === "mock" ? demoManufacturers.find(item => item.id === changes.manufacturerId)?.name ?? null : null;
        if (mode === "live") {
          await assertSource(callApi, source);
          if (changes.manufacturerId !== undefined) name = await manufacturerName(callApi, changes.manufacturerId);
          await assertSource(callApi, source);
        }
        candidate = { source, sourceNumber: number, values: {
          description: changes.description1 ?? null, longDescription: changes.description2 ?? null,
          manufacturer: name, listPrice: changes.pricing?.price ?? null, currency: changes.pricing?.currency ?? null,
          typeName: type ?? null, orderNumber: order ?? null,
        }, sourceMapping: { ...defaultMapping, longDescription: "description2", note: "user:artComment" } };
        if (mode === "mock") candidate.demoElectrix = body;
        else {
          await articleApi(callApi, path, method, body);
          setPending(candidate);
          setPendingUnverified(true);
          await assertSource(callApi, source);
          setPendingUnverified(false);
        }
      }
      const [saved] = await saveNewArticles(mode, [candidate]);
      let transfer: "done" | "failed" | undefined;
      if (numberTarget) {
        try {
          const result = await transferErpNumbers(callApi, source, numberTarget, [saved], () => {});
          transfer = result.written + result.unchanged === 1 ? "done" : "failed";
        } catch { transfer = "failed"; }
      }
      onSaved(saved, transfer);
    } catch (reason) { setError(message(reason)); }
    finally { saving.current = false; setBusy(false); }
  }

  const disabled = busy || !source || Boolean(pending);
  return <dialog ref={dialog} className="project-details-dialog erp-article-dialog" aria-label={t("Neuer Artikel in ERP und ELECTRIX")}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <form className="erp-article-form" onSubmit={submit}>
      <header><h2>{t("Neuer Artikel in ERP und ELECTRIX")}</h2></header>
      <p>{t(mode === "mock" ? "Simulation · Anlage in beiden Testbeständen." : "Der Artikel wird in der angezeigten ELECTRIX-Datenbank angelegt. Das ERP vergibt seine eigene Nummer.")}</p>
      {source && <p><strong>{t("Quelldatenbank")}</strong> {source.name}</p>}
      {numberTarget && <p>{t("Die ERP-Nummer wird in das ELECTRIX-Benutzerfeld {field} übertragen.", { field: numberTarget })}</p>}
      <label>{t("ELECTRIX-Artikelnummer")}<input value={form.partNumber} onChange={event => setField("partNumber", event.target.value)} required disabled={disabled} /></label>
      <label>{t("Beschreibung 1")}<input value={form.name} onChange={event => setField("name", event.target.value)} disabled={disabled} /></label>
      <label>{t("Beschreibung 2")}<input value={form.description} onChange={event => setField("description", event.target.value)} disabled={disabled} /></label>
      <label>{t("Typbezeichnung")}<input value={typeName} onChange={event => setTypeName(event.target.value)} disabled={disabled} /></label>
      <label>{t("Bestellnummer")}<input value={orderNumber} onChange={event => setOrderNumber(event.target.value)} disabled={disabled} /></label>
      <ManufacturerPicker environment={mode} callApi={callApi} value={form.manufacturerId}
        onChange={value => setField("manufacturerId", value)} busy={disabled} />
      <div className="form-row">
        <label>{t("Listenpreis")}<input type="number" step="any" value={form.price} onChange={event => setField("price", event.target.value)} disabled={disabled} /></label>
        <label>{t("Währung")}<input value={form.currency} onChange={event => setField("currency", event.target.value)} disabled={disabled} /></label>
      </div>
      <footer>
        {pending && !busy && <ResponseNotice inline tone="warning"
          text={t("ELECTRIX hat die Anlage bestätigt. Du kannst die ERP-Speicherung wiederholen.")} />}
        {error && <ResponseNotice inline tone="error" text={t(error)} onDismiss={() => setError("")} />}
        <button type="button" className="secondary" disabled={busy} onClick={onClose}>{t(pending ? "Schließen" : "Abbrechen")}</button>
        <button type="submit" className="primary" disabled={busy || !source}>{t(pending ? "Im ERP speichern" : "In ERP und ELECTRIX anlegen")}</button>
      </footer>
    </form>
  </dialog>;
}

export function EditErpArticle({ article, connection, label, onClose, onSaved }: {
  article: ErpArticle;
  connection: ErpArticleConnection;
  label: (key: string, mapping?: Mapping) => string;
  onClose: () => void;
  onSaved: (article: ErpArticle, response?: ArticleApiResponse) => void;
}) {
  const { language, t } = useLanguage();
  const { mode, address, callApi } = connection;
  const saving = useRef(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState(false);
  const [loaded, setLoaded] = useState<{ fields: EditField[]; mapping: Mapping; part: Record<string, unknown>;
    target: SourceDatabase; requiresConfirmation: boolean } | null>(null);
  const [pending, setPending] = useState<{ values: ErpArticle["values"]; mapping: Mapping; response: ArticleApiResponse } | null>(null);
  const [electrixNumber, setElectrixNumber] = useState(article.sourceNumber);
  const path = articleRoute("update", article.sourceNumber);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setLoadError("");
      setLoaded(null);
      const expected = article.electrixTarget ?? article.source;
      const target = mode === "live" ? await readDatabase(callApi) : expected;
      const exact = target.name === expected.name && target.databaseType === expected.databaseType;
      const fileName = (name: string) => name.split(/[\\/]/).at(-1)?.toLowerCase();
      const requiresConfirmation = mode === "live" && !exact && !article.electrixTarget && Boolean(article.sourceDetails?.article)
        && target.databaseType === expected.databaseType && fileName(target.name) === fileName(expected.name);
      if (!exact && !requiresConfirmation) {
        throw new Error("Die aktive Artikeldatenbank hat gewechselt. Öffne die Quelldatenbank dieses Artikels.");
      }
      const demoId = demoManufacturers.find(item => item.name === article.values.manufacturer)?.id;
      const [part, structure] = mode === "mock" ? [demoArticleData(article, demoId), {}] : await Promise.all([
        articleApi(callApi, path),
        articleApi(callApi, databasePath + "/parts/structure"),
      ]);
      if (mode === "live") await assertSource(callApi, target);
      if (part.number !== article.sourceNumber) throw new Error("Die Artikelnummer in der ELECTRIX-Antwort stimmt nicht überein.");
      const mapping = articleMapping(mode, address, article, target);
      const reservedField = mode === "live" ? erpNumberTarget(address, target) : "";
      if (active) setLoaded({ fields: articleFields(article, mapping, part, mode, structure, reservedField), mapping, part, target, requiresConfirmation });
    }
    void load().catch(reason => { if (active) setLoadError(message(reason)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [article, mode, address, callApi, path, loadAttempt]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!loaded || saving.current || (loaded.requiresConfirmation && !confirmed)) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      if (pending) {
        await assertSource(callApi, loaded.target);
        onSaved(await saveArticleChanges(mode, article, pending.values, pending.mapping, loaded.target), pending.response);
        return;
      }
      let part = loaded.part;
      if (mode === "live") {
        await assertSource(callApi, loaded.target);
        part = await articleApi(callApi, path);
        if (part.number !== article.sourceNumber) throw new Error("Die Artikelnummer in der ELECTRIX-Antwort stimmt nicht überein.");
      }
      const { patch, changed } = buildArticlePatch(loaded.fields, draft, part);
      const newNumber = electrixNumber.trim();
      const renumber = mode === "mock" && newNumber !== article.sourceNumber;
      if (renumber) {
        if (!newNumber) throw new Error("Die Artikelnummer ist erforderlich.");
        if (connection.reservedNumbers.some(number => number !== article.sourceNumber && number.toLowerCase() === newNumber.toLowerCase())) {
          throw new Error("Die Artikelnummer ist bereits vorhanden.");
        }
      }
      if (!changed.length && !renumber) return;
      const reservedField = mode === "live" ? erpNumberTarget(address, loaded.target) : "";
      if (reservedField) {
        const group = patch.userFields;
        if (changed.some(({ field }) => field.path === "user:" + reservedField) ||
            (group && typeof group === "object" && Object.hasOwn(group, reservedField)) ||
            (changed.some(({ field }) => field.path === "userFields") && group === null)) {
          throw new Error("Dieses ELECTRIX-Benutzerfeld ist für die feste ERP-Nummer reserviert.");
        }
      }
      const values: ErpArticle["values"] = {};
      const mapping = loaded.mapping;
      for (const { field, value } of changed) {
        if (field.manufacturer) {
          values[field.key] = mode === "mock"
            ? demoManufacturers.find(item => item.id === value)?.name ?? null : await manufacturerName(callApi, value);
        } else values[field.key] = value;
      }
      if (Object.hasOwn(patch, "categoryId") || Object.hasOwn(patch, "subCategoryId")) {
        const category = Object.hasOwn(patch, "categoryId") ? patch.categoryId : part.categoryId;
        const subCategory = Object.hasOwn(patch, "subCategoryId") ? patch.subCategoryId : part.subCategoryId;
        for (const [key, source] of Object.entries(mapping)) {
          if (isCategoryNameField(source)) values[key] = electrixCategoryName(source, category, subCategory, language);
        }
      }
      let response: ArticleApiResponse | undefined;
      if (mode === "live") {
        await assertSource(callApi, loaded.target);
        response = await articleResponse(callApi, path, "PATCH", patch);
        if (response.data.number !== article.sourceNumber) {
          throw new Error(t("ELECTRIX antwortete mit HTTP {status}. Die Antwort bestätigt die angefragte Artikelnummer nicht.", { status: response.httpStatus }));
        }
        setPending({ values, mapping, response });
        await assertSource(callApi, loaded.target);
      }
      onSaved(await saveArticleChanges(mode, article, values, mapping, mode === "live" ? loaded.target : undefined,
        mode === "mock" ? updateDemoArticle(part, { ...patch, number: newNumber }) : undefined, newNumber), response);
    } catch (reason) { setError(t("Speichern fehlgeschlagen. {detail}", { detail: t(message(reason)) })); }
    finally { saving.current = false; setBusy(false); }
  }

  const changed = loaded && ((mode === "mock" && electrixNumber.trim() !== article.sourceNumber) ||
    loaded.fields.some(field => !field.readOnlyReason && draft[field.key] !== undefined && draft[field.key] !== field.value));
  const disabled = busy || Boolean(pending);
  const categoryField = loaded?.fields.find(field => field.path === "categoryId" && draft[field.key] !== undefined);
  const subCategoryField = loaded?.fields.find(field => field.path === "subCategoryId" && draft[field.key] !== undefined);
  const categoryId = categoryField ? draft[categoryField.key] : loaded?.part.categoryId;
  const subCategoryId = subCategoryField ? draft[subCategoryField.key] : loaded?.part.subCategoryId;
  return <form className="erp-article-form erp-properties-editor" onSubmit={submit}>
    <label>{label("erpNumber")}<input value={article.erpNumber} readOnly /></label>
    <label>{label("sourceNumber")}<input value={electrixNumber} readOnly={mode === "live"} required
      disabled={disabled || !loaded} onChange={event => setElectrixNumber(event.target.value)} /></label>
    {mode === "live" && loaded && <p>{t("Dieser ELECTRIX-Build bietet über die API keine Änderung der ELECTRIX-Artikelnummer an.")}</p>}
    {mode === "mock" && <p>{t("Simulation · Änderungen bleiben im lokalen Testbestand.")}</p>}
    <p><strong>{t("Quelldatenbank")}</strong> {article.source.name}</p>
    {loading && <p role="status">{t("Eigenschaften werden geladen …")}</p>}
    {loadError && <div className="erp-properties-unavailable">
      <div role="alert">
        <strong>{t("ELECTRIX-Eigenschaften konnten nicht geladen werden.")}</strong>
        <p>{t(loadError)}</p>
      </div>
      <button type="button" className="secondary" onClick={() => setLoadAttempt(attempt => attempt + 1)}>
        {t("Eigenschaften erneut laden")}
      </button>
      {Object.keys(article.values).length > 0 && <>
        <h4>{t("Zuletzt im ERP gespeicherte Werte")}</h4>
        <dl className="vault-property-values">
          {Object.entries(article.values).map(([key, value]) => <div key={key}>
            <dt>{label(key)}</dt>
            <dd>{typeof value === "boolean" ? t(value ? "Ja" : "Nein") : value ?? "—"}</dd>
          </div>)}
        </dl>
      </>}
    </div>}
    {(error || (pending && !busy)) && <ResponseNotice tone={error && !pending ? "error" : "warning"} text={[
      error && t(error),
      pending && !busy && t("ELECTRIX hat die Änderung bestätigt (HTTP {status}). Du kannst die ERP-Speicherung wiederholen.", {
        status: pending.response.httpStatus,
      }),
    ].filter(Boolean).join(" ")} onDismiss={error ? () => setError("") : undefined} />}
    {loaded?.requiresConfirmation && <>
      <p><strong>{t("Aktive ELECTRIX-Datenbank")}</strong> {loaded.target.name}</p>
      <label className="erp-confirm-target"><input type="checkbox" checked={confirmed} disabled={disabled}
        onChange={event => setConfirmed(event.target.checked)} />
        {t("Diese aktive Datenbank gehört zur importierten SQLite-Kopie.")}</label>
    </>}
    {loaded && !loaded.fields.some(field => !field.readOnlyReason) && <p>{t("Für diesen Artikel sind keine schreibbaren Quellfelder zugeordnet.")}</p>}
    {loaded?.fields.map(field => {
      const value = draft[field.key] ?? field.value;
      const change = (next: string) => setDraft(current => ({ ...current, [field.key]: next }));
      const fieldLabel = label(field.key, loaded.mapping);
      const categoryKind = categoryNameForSource(field.path);
      const categoryHint = categoryKind && <small>{electrixCategoryName(categoryKind, categoryId, subCategoryId, language)}</small>;
      if (field.readOnlyReason) return <label key={field.key}>{fieldLabel}
        <input aria-label={fieldLabel} value={value} readOnly />{categoryHint}<small>{t(field.readOnlyReason)}</small>
      </label>;
      if (field.manufacturer) return <fieldset key={field.key}>
        <legend>{fieldLabel}</legend>
        <ManufacturerPicker environment={mode} callApi={callApi} value={value} onChange={change} busy={disabled} />
      </fieldset>;
      return <label key={field.key}>{fieldLabel}
        {field.type === "array" || field.type === "object" ? <textarea aria-label={fieldLabel} value={value} rows={4} spellCheck={false}
          disabled={disabled} onChange={event => change(event.target.value)} />
        : field.type === "boolean" ? <select value={value} disabled={disabled} onChange={event => change(event.target.value)}>
          <option value="">—</option><option value="true">{t("Ja")}</option><option value="false">{t("Nein")}</option>
        </select> : <input type={field.type === "integer" || field.type === "number" ? "number" : "text"}
          step={field.type === "integer" ? "1" : field.type === "number" ? "any" : undefined}
          aria-label={fieldLabel}
          value={value} disabled={disabled} onChange={event => change(event.target.value)} />}
        {categoryHint}
        {field.originalRows && <small>{t("Gib für jede vorhandene Zeile genau einen Wert ein.")}</small>}
      </label>;
    })}
    <footer>
      <button type="button" className="secondary" disabled={busy} onClick={onClose}>{t(pending ? "Schließen" : "Abbrechen")}</button>
      <button type="submit" className="primary" disabled={busy || !loaded || (loaded.requiresConfirmation && !confirmed) || (!pending && !changed)}>
        {t(pending ? "Im ERP speichern" : "In ERP und ELECTRIX speichern")}</button>
    </footer>
  </form>;
}
