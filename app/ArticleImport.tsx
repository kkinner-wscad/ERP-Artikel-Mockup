"use client";

import { useContext, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useLanguage } from "./i18n";
import { ExperienceSearchContext, type ErpProfile } from "./erp-profiles";
import type { Part } from "./mock-data";
import "./article-import.css";
import {
  assertSource, canSupplementArticle, databasePath, defaultMapping, fillAdditionalFields, isCompatibleField, isCustomTargetKey, isUnlinkedSqliteCopy,
  loadSource, needsAdditionalValue, previewImport, readErpArticles, mappingStorageKey, readInventory, savedArticleMapping, saveNewArticles, targetFields,
} from "./article-import";
import type { ApiCall, CustomTargetField, ErpArticle, FieldSupplement, ImportMode, ImportRow, ImportValue, Mapping, SourceField, TargetFieldKey, TargetFieldNames } from "./article-import";
import { mapSqliteInventory, sqliteDetailLabels, sqliteMapping, type SqliteSource } from "./sqlite-article-import";
import { CreateErpArticle, EditErpArticle, type ErpArticleConnection } from "./ErpArticleEditor";
import { articleMapping, type ArticleApiResponse } from "./erp-article-fields";
import { erpNumberTarget, erpNumberTargetFields, saveErpNumberTarget, transferErpNumbers } from "./erp-number-transfer";
import { categoryNameForSource, electrixCategoryName } from "./electrix-categories";
import ArticleColumnSettings from "./ArticleColumnSettings";
import ArticlePanels from "./ArticlePanels";
import ErpReset, { type ErpResetAction, type ErpResetOptions } from "./ErpReset";
import ArticleMappingTransfer from "./ArticleMappingTransfer";
import type { ArticleMappingBackup } from "./article-mapping-backup";
import ResponseNotice from "./ResponseNotice";

const demoSources = { a: "Demo · Projekt A", b: "Demo · Projekt B" };
type DemoSource = keyof typeof demoSources;
type Translate = ReturnType<typeof useLanguage>["t"];
const sourceNumberLabel = "ELECTRIX-Artikelnummer";
const standardTargetKeys = ["erpNumber", "sourceNumber", ...targetFields.map(field => field.key)] as const;
const catalogColumnKeys = ["erpNumber", "sourceNumber", "description", "revision", "manufacturer", "source"] as const;
const optionalArticleColumns = targetFields.map(field => field.key)
  .filter(key => key !== "description" && key !== "manufacturer");
type CatalogColumn = typeof catalogColumnKeys[number] | typeof optionalArticleColumns[number] | CustomTargetField["key"];

function isCatalogColumn(value: unknown): value is CatalogColumn {
  return typeof value === "string" && (catalogColumnKeys.some(key => key === value) ||
    optionalArticleColumns.some(key => key === value) || isCustomTargetKey(value));
}

function demoApi(source: DemoSource): ApiCall {
  const parts = [{
    number: "002397", manufacturerId: 7, categoryId: 8, subCategoryId: 1, typeName: "DILE-13", orderNumber: "DILE-13-230",
    description1: "Leistungsschütz", pricing: { price: source === "a" ? 12.5 : 14.2, currency: "EUR" },
    userFields: { ErpStatus: "Freigegeben" }, attributes: [{ id: 15, value: "10 A" }],
  }, {
    number: source === "a" ? "A/002" : "B/003", manufacturerId: 7, categoryId: 2, subCategoryId: 0, typeName: "X1",
    orderNumber: "X1-03", description1: "Reihenklemme", pricing: { price: 3.2, currency: "EUR" },
    userFields: { ErpStatus: "Entwurf" }, attributes: [{ id: 15, value: "6 A" }],
  }];
  return async (path, _method, body) => {
    const route = path.slice(databasePath.length).split("?")[0];
    let data: unknown;
    switch (route) {
      case "": data = { name: demoSources[source], databaseType: "Sqlite", isAvailable: true }; break;
      case "/parts/structure": data = {
        userFields: [{ name: "ErpStatus" }], attributes: [{ id: 15, name: "Strom" }], unavailableProperties: [],
      }; break;
      case "/parts": data = { items: parts.map(part => part.number), totalCount: parts.length, totalPages: 1 }; break;
      case "/manufacturers": data = {
        items: [{ id: 7, name: "Demo Elektrotechnik" }], totalCount: 1, totalPages: 1,
      }; break;
      case "/parts/details": {
        const { numbers } = body as { numbers: string[] };
        data = {
          parts: parts.filter(part => numbers.includes(part.number)),
          notFound: numbers.filter(number => !parts.some(part => part.number === number)),
        };
        break;
      }
      default: return { httpStatus: 404, payload: {} };
    }
    return { httpStatus: 200, payload: { data } };
  };
}

const statuses = { new: "Neu", existing: "Identisch", conflict: "Konflikt", invalid: "Nicht importierbar" };
type RowFilter = "all" | keyof typeof statuses;
type Message = { text: string; error?: boolean; params?: Record<string, string | number> };

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Der Vorgang konnte nicht abgeschlossen werden.";
}

function formatValue(value: ImportValue | undefined, t: (text: string) => string) {
  if (value === undefined) return t("Nicht zugeordnet");
  if (value === null || value === "") return t("Leer");
  if (typeof value === "boolean") return value ? t("Ja") : t("Nein");
  return String(value);
}

function displaySource(name: string, t: Translate) {
  return name.startsWith("Demo · ") ? "Demo · " + t(name.slice(7)) : name;
}

function defaultFieldLabel(profile: ErpProfile, key: string, language: string, t: Translate) {
  if (key === "erpNumber") return language === "en" && profile.itemNumberEnglish ? profile.itemNumberEnglish : t(profile.itemNumber);
  if (key === "sourceNumber") return t(sourceNumberLabel);
  return t(profile.fieldLabels[key] ?? targetFields.find(field => field.key === key)?.label ?? key);
}

function targetFieldLabel(profile: ErpProfile, names: TargetFieldNames, key: string, language: string, t: Translate) {
  return names[key as TargetFieldKey] || defaultFieldLabel(profile, key, language, t);
}

function articleFieldLabel(key: string, customNames: ReadonlyMap<string, string>, standardLabel: (key: string) => string,
  t: Translate, mapping?: Mapping) {
  const name = customNames.get(key);
  if (name) return name;
  if (!isCustomTargetKey(key)) return standardLabel(key);
  const source = mapping?.[key];
  if (source) {
    const category = categoryNameForSource(source);
    return t(category === "categoryName" ? "Kategorie" : category === "subCategoryName" ? "Unterkategorie"
      : source.startsWith("user:") ? source.slice(5) : source);
  }
  return t("Benutzerdefiniertes ERP-Feld");
}

function TargetFieldName({ name, suggestion, disabled, onSave, accessibleLabel }: {
  name?: string;
  suggestion: string;
  disabled: boolean;
  onSave: (name: string) => void;
  accessibleLabel?: string;
}) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState<string | null>(null);
  return <input type="text" className="import-target-name" value={draft ?? name ?? suggestion} placeholder={suggestion}
    aria-label={accessibleLabel ?? t("ERP-Zielfeldname für {field}", { field: suggestion })} disabled={disabled}
    onChange={event => setDraft(event.currentTarget.value)}
    onBlur={() => {
      if (draft !== null) onSave(draft.trim());
      setDraft(null);
    }}
    onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />;
}

export function ImportedArticleMaster({ mode, profile, fieldNames, customFields, onImport, demoParts = [], onEditDemo, connection }: {
  mode: ImportMode;
  profile: ErpProfile;
  fieldNames: TargetFieldNames;
  customFields: CustomTargetField[];
  onImport: () => void;
  demoParts?: Part[];
  onEditDemo?: (part: Part) => void;
  connection: ErpArticleConnection;
}) {
  const { t } = useLanguage();
  const [articles, setArticles] = useState<ErpArticle[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ text: string; tone: "success" | "warning" } | null>(null);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState("");

  useEffect(() => {
    let active = true;
    readErpArticles(mode)
      .then(items => { if (active) setArticles(items); })
      .catch(reason => { if (active) setError(errorMessage(reason)); });
    return () => { active = false; };
  }, [mode]);

  const isWorkspace = profile.catalog !== null;
  const savedDemoNumbers = new Set(demoParts.filter(part => articles.some(article => article.erpNumber === part.erpNumber))
    .map(part => part.partNumber));
  const articleConnection = mode === "mock" ? {
    ...connection, reservedNumbers: connection.reservedNumbers.filter(number => !savedDemoNumbers.has(number)),
  } : connection;
  const importAction = <button type="button" className="secondary catalog-import-action" onClick={onImport}>
    {t(isWorkspace ? "Erstimport aus ELECTRIX" : "Artikelbestand aus ELECTRIX übernehmen")}
  </button>;
  const actions = <div className="erp-master-actions">
    <button type="button" className="primary" onClick={() => { setNotice(null); setCreating(true); }}>{t("Neuer Artikel")}</button>
    {importAction}
  </div>;
  function updateArticle(article: ErpArticle) {
    setArticles(current => [...current.filter(item => item.erpNumber !== article.erpNumber), article]);
    setNotice(null);
  }
  function createdArticle(article: ErpArticle, transfer?: "done" | "failed") {
    updateArticle(article);
    setNotice({ text: t(transfer === "failed" ? "Artikel {number} wurde in beiden Systemen angelegt. Übertrage die ERP-Nummer erneut unter Erstimport aus ELECTRIX."
      : transfer === "done" ? "Artikel {number} wurde in beiden Systemen angelegt und die ERP-Nummer wurde an ELECTRIX übertragen."
      : "Artikel {number} wurde in ERP und ELECTRIX angelegt.", { number: article.erpNumber }), tone: transfer === "failed" ? "warning" : "success" });
    setCreating(false);
    setCreated(article.erpNumber);
  }
  return <section className="page-stack article-import">
    <article className={isWorkspace ? "import-section catalog-workspace" : "panel import-section"}>
      {!isWorkspace && <div className="section-intro">
        <h2>{t("Lokaler ERP-Testbestand")} ({articles.length + demoParts.length})</h2>
        {actions}
      </div>}
      {error && <ResponseNotice tone="error" text={t(error)} />}
      {notice && <ResponseNotice tone={notice.tone} text={notice.text} onDismiss={() => setNotice(null)} />}
      <InventoryTable articles={articles} profile={profile} fieldNames={fieldNames} customFields={customFields} mode={mode} demoParts={demoParts} onEditDemo={onEditDemo} workspace
        toolbarAction={isWorkspace ? actions : undefined} connection={articleConnection} selectedAfterCreate={created}
        onMasterSaved={updateArticle} />
    </article>
    {creating && <CreateErpArticle connection={articleConnection} onClose={() => setCreating(false)} onSaved={createdArticle} />}
  </section>;
}

function normalizeFieldSearch(text: string) {
  return text.toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/\p{M}/gu, "");
}

function SourceFieldPicker({ targetName, fields, value, disabled, emptyLabel = "Nicht übernehmen", onSelect }: {
  targetName: string;
  fields: SourceField[];
  value: string;
  disabled: boolean;
  emptyLabel?: string;
  onSelect: (key: string) => void;
}) {
  const { t } = useLanguage();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const options = [{ key: "", text: t(emptyLabel), search: t(emptyLabel) },
    ...fields.map(field => {
      const [name, ...qualifiers] = field.label.split(" · ");
      const localized = [t(name), ...qualifiers].join(" · ");
      const text = localized === field.key ? localized : `${localized} (${field.key})`;
      return { key: field.key, text, search: text + " " + field.label };
    })];
  const selected = options.find(option => option.key === value);
  const terms = normalizeFieldSearch(query ?? "").trim().split(/\s+/).filter(Boolean);
  const matches = options.filter(option => {
    const searchable = normalizeFieldSearch(option.search);
    return terms.every(term => searchable.includes(term));
  });
  const open = query !== null && !disabled;
  const highlighted = open ? matches[active] : undefined;

  function close() {
    setQuery(null);
    setActive(-1);
  }

  function select(key: string) {
    close();
    if (key !== value) onSelect(key);
  }

  return <div className="import-source-picker">
    <input ref={inputRef} type="text" role="combobox" autoComplete="off" disabled={disabled}
      aria-label={t("ELECTRIX-Quellfeld für {field}", { field: targetName })}
      aria-expanded={open} aria-controls={open ? listId : undefined} aria-autocomplete="list"
      aria-activedescendant={highlighted ? listId + "-" + active : undefined}
      placeholder={t("ELECTRIX-Quellfeld suchen …")} value={open ? query : selected?.text ?? t("{field} · Feld nicht verfügbar", { field: value })}
      onFocus={() => setQuery("")} onBlur={close}
      onClick={() => { if (!open) setQuery(""); }}
      onChange={event => { setQuery(event.currentTarget.value); setActive(-1); }}
      onKeyDown={event => {
        if (event.key === "Escape" && open) { event.preventDefault(); close(); }
        if (event.key === "Enter" && open) {
          event.preventDefault();
          const item = highlighted ?? (terms.length ? matches[0] : undefined);
          if (item) select(item.key);
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          if (!open) setQuery("");
          if (!matches.length) return;
          const index = event.key === "ArrowDown"
            ? active + 1 >= matches.length ? 0 : active + 1
            : active <= 0 ? matches.length - 1 : active - 1;
          setActive(index);
          requestAnimationFrame(() => document.getElementById(listId + "-" + index)?.scrollIntoView({ block: "nearest" }));
        }
      }} />
    <button type="button" className="import-source-toggle" tabIndex={-1} disabled={disabled}
      aria-label={t(open ? "Quellfelder ausblenden" : "Quellfelder anzeigen")}
      onPointerDown={event => event.preventDefault()} onClick={() => {
        if (open) close();
        else { inputRef.current?.focus(); setQuery(""); }
      }}><span aria-hidden="true">⌄</span></button>
    {open && <div className="import-source-popup">
      <ul id={listId} role="listbox" aria-label={t("ELECTRIX-Quellfelder")}>
        {matches.map((option, index) => <li key={option.key} id={listId + "-" + index} role="option"
          aria-selected={highlighted ? index === active : option.key === value} onPointerDown={event => event.preventDefault()}
          onClick={() => select(option.key)}>{option.text}</li>)}
      </ul>
      {!matches.length && <p role="status">{t("Keine passenden Quellfelder gefunden.")}</p>}
    </div>}
  </div>;
}

export default function ArticleImport({ mode, address, callApi, profile, fieldNames, customFields, demoNumbers, onRenameField, onSaveCustomField, onSettings, onUseLive, onClearDemo, demoCleanupDisabled, onReset, onExportMapping, onImportMapping }: {
  mode: ImportMode;
  address: string;
  callApi: ApiCall;
  profile: ErpProfile;
  fieldNames: TargetFieldNames;
  customFields: CustomTargetField[];
  demoNumbers: readonly string[];
  onRenameField: (key: TargetFieldKey, name: string) => void;
  onSaveCustomField: (field: CustomTargetField) => void;
  onSettings: () => void;
  onUseLive: () => void;
  onClearDemo: () => Promise<void>;
  demoCleanupDisabled: boolean;
  onReset: (action: ErpResetAction, options: ErpResetOptions) => Promise<void>;
  onExportMapping: () => ArticleMappingBackup;
  onImportMapping: (backup: ArticleMappingBackup) => void;
}) {
  const { language, t } = useLanguage();
  const suggestion = (key: string) => defaultFieldLabel(profile, key, language, t);
  const customNames = new Map(customFields.map(field => [field.key, field.name]));
  const [demoSource, setDemoSource] = useState<DemoSource>("a");
  const [source, setSource] = useState<Awaited<ReturnType<typeof loadSource>> | null>(null);
  const [fileSource, setFileSource] = useState<SqliteSource | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const label = (key: string) => articleFieldLabel(key, customNames,
    field => targetFieldLabel(profile, fieldNames, field, language, t), t, mapping);
  const [newFieldName, setNewFieldName] = useState("");
  const [fieldNameError, setFieldNameError] = useState("");
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [fieldPreview, setFieldPreview] = useState<FieldSupplement | null>(null);
  const [confirmedCopy, setConfirmedCopy] = useState(false);
  const [numberTarget, setNumberTarget] = useState("");
  const [numberTransfer, setNumberTransfer] = useState<Awaited<ReturnType<typeof transferErpNumbers>> | null>(null);
  const [filter, setFilter] = useState<RowFilter>("all");
  const [limit, setLimit] = useState(20);
  const [articles, setArticles] = useState<ErpArticle[]>([]);
  const [busy, setBusy] = useState<Message | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [confirmDemoCleanup, setConfirmDemoCleanup] = useState(false);
  const [cleanupMessage, setCleanupMessage] = useState<Message | null>(null);
  const call = mode === "mock" ? demoApi(demoSource) : callApi;

  useEffect(() => {
    let active = true;
    readErpArticles(mode)
      .then(items => { if (active) setArticles(items); })
      .catch(error => { if (active) setMessage({ text: errorMessage(error), error: true }); });
    return () => { active = false; };
  }, [mode]);

  const counts = useMemo(() => {
    const result = { new: 0, existing: 0, conflict: 0, invalid: 0 };
    for (const row of rows ?? []) result[row.status]++;
    return result;
  }, [rows]);
  const displayedRows = useMemo(() => filter === "all" ? rows ?? [] :
    (rows ?? []).filter(row => row.status === filter), [rows, filter]);
  const fieldUpdates = (rows ?? []).filter(row => row.additionalValues && Object.keys(row.additionalValues).length);
  const canConfirmCopy = Boolean(source && mode === "live" && !fileSource &&
    articles.some(article => isUnlinkedSqliteCopy(article, source.database)));
  const numberTargetFields = erpNumberTargetFields(source?.userFields);
  const validNumberTarget = numberTargetFields.some(field => field.name === numberTarget);
  const numberSource = mapping.erpNumber ?? (numberTarget ? "user:" + numberTarget : "");
  const reservedNumbers = mode === "mock" ? demoNumbers : [];
  const eligibleNumbers = source && mode === "live" && !fileSource
    ? articles.filter(article => canSupplementArticle(article, source.database, { key: "erpNumber", allowSqliteCopy: confirmedCopy })) : [];

  function clearPreview() {
    setRows(null);
    setFieldPreview(null);
    setFilter("all");
    setLimit(20);
  }

  function applySource(loaded: NonNullable<typeof source>, defaults: Mapping) {
    const saved = savedArticleMapping(mode, defaults === sqliteMapping ? "" : address, loaded.database);
    setMapping({ ...defaults, ...saved });
    setSource(loaded);
  }

  function changeMapping(key: string, value: string) {
    if (!source) return;
    const updated = { ...mapping, [key]: value };
    setMapping(updated);
    setMessage(null);
    clearPreview();
    try {
      localStorage.setItem(mappingStorageKey(mode, fileSource ? "" : address, source.database), JSON.stringify(updated));
    } catch { /* The mapping remains available for this session. */ }
  }

  function mappedSource(key: string) {
    const value = mapping[key];
    return source?.fields.some(field => field.key === value && isCompatibleField(key, field)) ? value : "";
  }

  function renameCustomField(name: string, key?: CustomTargetField["key"]) {
    const normalized = name.toLocaleLowerCase(language);
    if ([...standardTargetKeys, ...customFields.map(field => field.key)].some(other =>
      other !== key && label(other).toLocaleLowerCase(language) === normalized)) {
      setFieldNameError("Dieser ERP-Zielfeldname wird bereits verwendet.");
      return false;
    }
    onSaveCustomField({ key: key ?? `custom-field:${crypto.randomUUID()}`, name });
    setFieldNameError("");
    return true;
  }

  function addTargetField(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newFieldName.trim();
    if (!name) return;
    if (renameCustomField(name)) setNewFieldName("");
  }

  async function getSource(file?: File) {
    clearPreview();
    setSource(null);
    setFileSource(null);
    setConfirmedCopy(false);
    setNumberTarget("");
    setNumberTransfer(null);
    setMessage(null);
    setFieldNameError("");
    setBusy({ text: "Quelldatenbank und Artikelstruktur werden geladen …" });
    try {
      if (file) {
        const { openSqliteFile } = await import("./open-sqlite-file");
        const loaded = await openSqliteFile(file);
        applySource(loaded, sqliteMapping);
        setFileSource(loaded);
      } else {
        const loaded = await loadSource(call);
        applySource(loaded, defaultMapping);
        if (mode === "live") setNumberTarget(erpNumberTarget(address, loaded.database));
      }
    } catch (error) {
      setMessage({ text: errorMessage(error), error: true });
    } finally { setBusy(null); }
  }

  function changeNumberTarget(field: string) {
    if (!source) return;
    setMessage(null);
    setNumberTransfer(null);
    try {
      saveErpNumberTarget(address, source.database, field);
      setNumberTarget(field);
      if (mapping.erpNumber === undefined) clearPreview();
    } catch (error) {
      setMessage({ text: errorMessage(error), error: true });
    }
  }

  async function sendNumbers() {
    if (!source || busy || !validNumberTarget || !eligibleNumbers.length) return;
    setMessage(null);
    setNumberTransfer(null);
    setBusy({ text: "ELECTRIX-Zielfeld wird geprüft …" });
    try {
      const current = await readErpArticles("live");
      setNumberTransfer(await transferErpNumbers(call, source.database, numberTarget,
        current.filter(article => canSupplementArticle(article, source.database, { key: "erpNumber", allowSqliteCopy: confirmedCopy })),
        (text, params) => setBusy({ text, params })));
    } catch (error) {
      setMessage({ text: errorMessage(error), error: true });
    } finally { setBusy(null); }
  }

  async function showPreview(field?: string) {
    if (!source) return;
    clearPreview();
    setMessage(null);
    setBusy({ text: "Quelldatenbank wird geprüft …" });
    try {
      const supplement = field ? { key: field, allowSqliteCopy: canConfirmCopy && confirmedCopy } : undefined;
      const activeMapping: Mapping = field ? { [field]: mappedSource(field) } :
        Object.fromEntries([...targetFields, ...customFields].map(({ key }) => [key, mappedSource(key)]));
      if (!field && numberSource) {
        if (!source.fields.some(item => item.key === numberSource)) {
          throw new Error("Das zugeordnete ELECTRIX-Quellfeld für die ERP-Nummer ist nicht verfügbar. Wähle im Mapping ein verfügbares Feld oder die automatische Nummernvergabe.");
        }
        activeMapping.erpNumber = numberSource;
      }
      const existing = await readErpArticles(mode);
      const selectedNumbers = supplement ? new Set(existing.filter(article =>
        canSupplementArticle(article, source.database, supplement) && needsAdditionalValue(article.values, supplement.key, supplement))
        .map(article => article.sourceNumber)) : undefined;
      const inventory = fileSource
        ? mapSqliteInventory(fileSource, activeMapping, language)
            .filter(row => !selectedNumbers || selectedNumbers.has(row.article.sourceNumber))
        : await readInventory(call, source.database, activeMapping, (text, params) => setBusy({ text, params }), language, selectedNumbers);
      setArticles(existing);
      setFieldPreview(supplement ?? null);
      setRows(previewImport(inventory, existing, supplement, reservedNumbers));
    } catch (error) {
      setMessage({ text: errorMessage(error), error: true });
    } finally { setBusy(null); }
  }

  async function importAdditionalFields() {
    if (!source || !fieldUpdates.length) return;
    setMessage(null);
    setBusy({ text: "Quelle wird vor der Übernahme erneut geprüft …" });
    try {
      if (!fileSource) await assertSource(call, source.database);
      const count = await fillAdditionalFields(mode, fieldUpdates, fieldPreview ?? undefined);
      const existing = await readErpArticles(mode);
      setArticles(existing);
      setRows(rows => rows && previewImport(rows, existing, fieldPreview ?? undefined, reservedNumbers));
      setMessage(fieldPreview
        ? { text: "Feld {field} bei {count} Artikeln ergänzt.", params: { field: label(fieldPreview.key), count } }
        : { text: "Zusätzliche Felder bei {count} Artikeln ergänzt.", params: { count } });
    } catch (error) {
      setMessage({ text: errorMessage(error), error: true });
    } finally { setBusy(null); }
  }

  async function importNew() {
    if (!source || !rows) return;
    const incoming = rows.filter(row => row.status === "new")
      .map(({ article, requestedErpNumber }) => ({ ...article, requestedErpNumber }));
    if (!incoming.length) return;
    setMessage(null);
    setBusy({ text: "Quelle wird vor der Übernahme erneut geprüft …" });
    let saved: ErpArticle[];
    try {
      if (!fileSource) await assertSource(call, source.database);
      saved = await saveNewArticles(mode, incoming, {
        reservedNumbers,
        unavailableForAllocation: rows.flatMap(row => row.requestedErpNumber ? [row.requestedErpNumber] : []),
      });
    } catch (error) {
      clearPreview();
      setMessage({ text: errorMessage(error), error: true });
      setBusy(null);
      return;
    }
    const updated = [...articles, ...saved].sort((a, b) => a.erpNumber.localeCompare(b.erpNumber));
    setArticles(updated);
    if (fieldUpdates.length || counts.conflict || counts.invalid) setRows(previewImport(rows, updated, undefined, reservedNumbers));
    else clearPreview();
    setMessage({ text: "{count} Artikel in den lokalen ERP-Testbestand übernommen.", params: { count: saved.length } });
    setBusy(null);
  }

  async function deleteDemoArticles() {
    if (busy || demoCleanupDisabled) return;
    setCleanupMessage(null);
    setBusy({ text: "Demo-Artikeldaten werden gelöscht …" });
    try {
      await onClearDemo();
      if (mode === "mock") {
        setArticles([]);
        setSource(null);
        setMessage(null);
        clearPreview();
      }
      setConfirmDemoCleanup(false);
      setCleanupMessage({ text: "Die Demo-Artikeldaten wurden aus diesem Browser gelöscht." });
    } catch (error) {
      setCleanupMessage({ text: errorMessage(error), error: true });
    } finally { setBusy(null); }
  }

  return (
    <section className="page-stack article-import">
      <div className="section-intro">
        <div><h2>{t("Artikelbestand aus ELECTRIX übernehmen")}</h2>
          <p>{t("Einmalige Erstbefüllung des ERP-Testbestands aus einer Artikeldatenbank.")}</p></div>
        <span className="direction-badge neutral">{fileSource ? t("SQLite-Datei") : mode === "mock" ? "Demo" : "ELECTRIX Live"}</span>
      </div>
      <article className="panel import-section">
        <h3>{t("Quelldatenbank")}</h3>
        <div className="import-controls">
          {mode === "mock" ? (
            <label>{t("Demo-Quelle")}
              <select value={demoSource} disabled={Boolean(busy)} onChange={event => {
                setDemoSource(event.target.value as DemoSource);
                setSource(null);
                setMessage(null);
                clearPreview();
              }}>
                <option value="a">{t("Projekt A")}</option>
                <option value="b">{t("Projekt B")}</option>
              </select>
            </label>
          ) : <p>{t("ELECTRIX unter")} <strong>{address}</strong></p>}
          <button type="button" className={mode === "mock" ? "primary" : "secondary"} disabled={Boolean(busy)} onClick={() => getSource()}>
            {t(mode === "live" ? "Quelle über API laden" : source ? "Quelle erneut laden" : "Quelle laden")}
          </button>
          {mode === "live" && <button type="button" className="secondary" disabled={Boolean(busy)} onClick={onSettings}>{t("Verbindung einstellen")}</button>}
        </div>
        {mode === "live" ? <div className="import-controls">
          <label>{t("SQLite-Datei auswählen")}
            <input type="file" accept=".db,.sqlite,.sqlite3" disabled={Boolean(busy)} onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void getSource(file);
            }} />
          </label>
          <p>{t("Eine konsistente Datenbankkopie lokal und ohne API-Verbindung importieren.")}</p>
        </div> : <button type="button" className="secondary" disabled={Boolean(busy)} onClick={onUseLive}>
          {t("Zum Import aus einer SQLite-Datei")}
        </button>}
        {source && <p className="import-source"><strong>{mode === "mock" ? displaySource(source.database.name, t) : source.database.name}</strong> · {source.database.databaseType} · {t("verfügbar")}</p>}
        {busy && <p role="status">{t(busy.text, busy.params)}</p>}
        {message && <ResponseNotice tone={message.error ? "error" : "success"} text={t(message.text, message.params)}
          onDismiss={() => setMessage(null)} />}
      </article>
      <ArticleMappingTransfer disabled={Boolean(busy)} onExport={onExportMapping} onImport={onImportMapping} />

      {source && <article className="panel import-section">
        <h3>{t("ERP-Nummer an ELECTRIX übergeben")}</h3>
        <p>{t("Die ERP-Nummer identifiziert den Artikel unternehmensweit. Sie wird vom ERP vergeben.")}</p>
        <table className="import-mapping">
          <thead><tr><th scope="col">{t("ERP-Quelle")}</th><th scope="col">{t("ELECTRIX-Zielfeld")}</th></tr></thead>
          <tbody><tr>
            <td><TargetFieldName name={fieldNames.erpNumber} suggestion={suggestion("erpNumber")} disabled={Boolean(busy)}
              accessibleLabel={t("Anzeigename der ERP-Nummer")} onSave={name => onRenameField("erpNumber", name)} /></td>
            <td>{mode === "live" && !fileSource ? <>
              <select aria-label={t("ELECTRIX-Zielfeld")} value={numberTarget} disabled={Boolean(busy)}
                onChange={event => changeNumberTarget(event.target.value)}>
                <option value="">{t("Text-Benutzerfeld auswählen")}</option>
                {numberTarget && !validNumberTarget && <option value={numberTarget} disabled>{numberTarget} · {t("Feld nicht verfügbar")}</option>}
                {numberTargetFields.map(field => <option key={field.name} value={field.name}>{field.name}</option>)}
              </select>
              {numberTargetFields.length === 0 && <p>{t("ELECTRIX meldet keine Text-Benutzerfelder.")}</p>}
            </> : t("Lade die Quelle über die Live-API, um das Zielfeld auszuwählen.")}</td>
          </tr></tbody>
        </table>
        {canConfirmCopy && <label className="import-confirm-copy"><input type="checkbox" checked={confirmedCopy} disabled={Boolean(busy)}
          onChange={event => { setConfirmedCopy(event.currentTarget.checked); setNumberTransfer(null); clearPreview(); }} />
          {t("Die aktive Datenbank {source} gehört zu meiner importierten SQLite-Kopie.", { source: source.database.name })}
        </label>}
        {mode === "live" && !fileSource && <button type="button" className="secondary"
          disabled={Boolean(busy) || !validNumberTarget || !eligibleNumbers.length} onClick={sendNumbers}>
          {t("ERP-Nummern an ELECTRIX übertragen ({count})", { count: eligibleNumbers.length })}
        </button>}
        {numberTransfer && <div>
          <ResponseNotice tone={numberTransfer.failed.length || numberTransfer.conflicts.length ? "warning" : "success"}
            text={t("{written} übertragen · {unchanged} bereits vorhanden · {conflicts} Konflikte · {failed} fehlgeschlagen", {
            written: numberTransfer.written, unchanged: numberTransfer.unchanged,
            conflicts: numberTransfer.conflicts.length, failed: numberTransfer.failed.length,
          })} />
          {numberTransfer.conflicts.length > 0 && <p>{t("ELECTRIX-Artikelnummern mit abweichender oder mehrfach verwendeter ERP-Nummer: {numbers}",
            { numbers: numberTransfer.conflicts.join(", ") })}</p>}
          {numberTransfer.failed.length > 0 && <details><summary>{t("Fehlgeschlagene Übertragungen")}</summary><ul>
            {numberTransfer.failed.map(({ number, detail }) => <li key={number}>{number}{detail && " · " + t(detail)}</li>)}
          </ul></details>}
        </div>}
      </article>}

      {source && <article className="panel import-section">
        <h3>{t("Felder zuordnen")}</h3>
        <p>{t("Eine vorhandene Nummer aus dem zugeordneten Quellfeld wird als feste ERP-Nummer übernommen. Bei leerem Feld vergibt das ERP eine neue sechsstellige Nummer.")}</p>
        <p>{t("Ändere die ERP-Zielfeldnamen links. Leere den Namen eines Standardfelds, um den Vorschlag wiederherzustellen.")}</p>
        <table className="import-mapping">
          <thead><tr><th scope="col">{t("ERP-Zielfeld")}</th><th scope="col">{t("ELECTRIX-Quellfeld")}</th></tr></thead>
          <tbody>
            <tr>
              <th scope="row">{label("erpNumber")}</th>
              <td><SourceFieldPicker targetName={label("erpNumber")} value={numberSource} disabled={Boolean(busy)}
                fields={source.fields} emptyLabel="Automatisch vergeben" onSelect={value => changeMapping("erpNumber", value)} /></td>
            </tr>
            {[...standardTargetKeys.filter(key => key !== "erpNumber"), ...customFields.map(field => field.key)].map(key => (
              <tr key={key}><td>{isCustomTargetKey(key)
                ? <TargetFieldName suggestion={label(key)} disabled={Boolean(busy)} onSave={name => { if (name) renameCustomField(name, key); }} />
                : <TargetFieldName name={fieldNames[key]} suggestion={suggestion(key)} disabled={Boolean(busy)}
                  onSave={name => onRenameField(key, name)} />}</td>
                <td>{key === "sourceNumber" ? <code>{fileSource ? "artNumber" : "number"}</code>
                  : <div className="import-mapping-actions"><SourceFieldPicker targetName={label(key)} value={mappedSource(key)} disabled={Boolean(busy)}
                    fields={source.fields.filter(field => isCompatibleField(key, field))}
                    onSelect={value => changeMapping(key, value)} />
                    {mappedSource(key) && <button type="button" className="secondary" disabled={Boolean(busy)}
                      aria-label={t("{field} gezielt ergänzen", { field: label(key) })} onClick={() => showPreview(key)}>
                      {t("Nur dieses Feld ergänzen")}</button>}
                  </div>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <form className="import-controls import-add-field" onSubmit={addTargetField}>
          <label>{t("Name des neuen ERP-Zielfelds")}
            <input type="text" className="import-target-name" value={newFieldName} disabled={Boolean(busy)} required
              onChange={event => { setNewFieldName(event.target.value); setFieldNameError(""); }} />
          </label>
          <button type="submit" className="secondary" disabled={Boolean(busy) || !newFieldName.trim()}>{t("ERP-Zielfeld hinzufügen")}</button>
        </form>
        {fieldNameError && <p role="alert">{t(fieldNameError)}</p>}
        {fileSource && <p>{t("Zusätzliche ELECTRIX-Felder und verknüpfte Artikelinformationen werden in den Artikeldetails unter ELECTRIX gespeichert.")}</p>}
        <button type="button" className="primary" disabled={Boolean(busy)} onClick={() => showPreview()}>{t("Importvorschau erstellen")}</button>
      </article>}

      {rows && <article className="panel import-section">
        <h3>{fieldPreview ? t("Vorschau für {field}", { field: label(fieldPreview.key) }) : t("Importvorschau")}</h3>
        <div className="import-controls">
          {!fieldPreview && <label>{t("Zeilen anzeigen")}
            <select value={filter} onChange={event => { setFilter(event.target.value as RowFilter); setLimit(20); }}>
              <option value="all">{t("Alle")} ({rows.length})</option>
              {(Object.keys(statuses) as (keyof typeof statuses)[]).map(key =>
                <option key={key} value={key}>{t(statuses[key])} ({counts[key]})</option>)}
            </select>
          </label>}
          {!fieldPreview && <button type="button" className="primary" disabled={Boolean(busy) || !counts.new} onClick={importNew}>
            {t("{count} neue Artikel übernehmen", { count: counts.new })}
          </button>}
          {fieldUpdates.length > 0 && <button type="button" className="secondary" disabled={Boolean(busy)} onClick={importAdditionalFields}>
            {t(fieldPreview ? "Feld bei {count} Artikeln übernehmen" : "Zusätzliche Felder bei {count} Artikeln übernehmen", { count: fieldUpdates.length })}
          </button>}
        </div>
        {fieldPreview
          ? <p>{t("Nur fehlende oder leere Werte dieses Feldes werden in vorhandenen ERP-Artikeln ergänzt.")}</p>
          : <p>{t("{new} neu · {existing} identisch · {conflict} Konflikte · {invalid} fehlerhaft.", counts)}
              {counts.conflict > 0 && " " + t("Beim Import neuer Artikel werden Zeilen mit Konflikten übersprungen.")}</p>}
        {fieldUpdates.length > 0 && <p>{t("Zusätzliche Felder werden beim Ergänzen nur mit fehlenden Werten aus derselben Quelle befüllt.")}</p>}
        <div className="import-table-scroll">
          <table>
            <thead><tr><th scope="col">{label("sourceNumber")}</th><th scope="col">{label("erpNumber")}</th><th scope="col">Status</th><th scope="col">{t("Übernahme oder Abweichung")}</th></tr></thead>
            <tbody>{(fieldPreview ? fieldUpdates : displayedRows).slice(0, limit).map(row => <tr key={row.article.sourceNumber}>
              <th scope="row">{row.article.sourceNumber}</th>
              <td>{row.erpNumber ?? (row.status === "new" ? t("Bei Übernahme") : "–")}</td>
              <td>{t(fieldPreview ? "Feld ergänzen" : statuses[row.status])}</td><td>
                {!fieldPreview && ((row.numberConflict && t(row.numberConflict.text, row.numberConflict.params)) ||
                  (row.issue && t(row.issue)) || (row.differences.length || row.detailChanges?.length ? (
                  <ul className="import-differences">{row.differences.map(change => (
                    <li key={change.field}>{label(change.field)}: ERP {formatValue(change.current, t)} · ELECTRIX {formatValue(change.incoming, t)}</li>
                  ))}{row.detailChanges?.map(section => <li key={section}>{t(sqliteDetailLabels[section] ?? section)}</li>)}</ul>
                ) : <MappedValues article={row.article} label={label} t={t} />))}
                {row.additionalValues && Object.keys(row.additionalValues).length > 0 && <div className="import-additional-values">
                  <strong>{t("Neue Feldwerte für vorhandenen Artikel")}</strong>
                  <MappedValues article={{ values: row.additionalValues }} label={label} t={t} />
                </div>}
                {row.warnings?.map(warning => <p key={warning} className="import-warning">{t(warning)}</p>)}
              </td>
            </tr>)}</tbody>
          </table>
        </div>
        {fieldPreview && !fieldUpdates.length && <p>{t("Für dieses Feld gibt es keine neuen Werte in passenden ERP-Artikeln.")}</p>}
        {!fieldPreview && !displayedRows.length && <p>{t("Keine Artikel in dieser Auswahl.")}</p>}
        {(fieldPreview ? fieldUpdates : displayedRows).length > limit && <button type="button" className="secondary" onClick={() => setLimit(limit + 20)}>{t("Weitere Artikel anzeigen")}</button>}
      </article>}

      <article className="panel import-section">
        <h3>{t("Lokaler ERP-Testbestand")} ({articles.length})</h3>
        <p>{t("Der Bestand ist in diesem Browser gespeichert. Demo und Live haben jeweils einen eigenen Testbestand.")}</p>
        <InventoryTable articles={articles} profile={profile} fieldNames={fieldNames} customFields={customFields} mode={mode} address={address} />
      </article>
      <article className="panel import-section" aria-labelledby="demo-cleanup-heading">
        <h3 id="demo-cleanup-heading">{t("Demo-Artikeldaten")}</h3>
        {confirmDemoCleanup ? <>
          <p>{t("Die Beispielartikel, selbst angelegte Demo-Artikel und Importe aus Demo-Quellen werden in diesem Browser gelöscht. Echte ELECTRIX-Importe bleiben im Live-Bestand erhalten.")}</p>
          <div className="connection-actions">
            <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => {
              setConfirmDemoCleanup(false);
              setCleanupMessage(null);
            }}>{t("Abbrechen")}</button>
            <button type="button" className="secondary" disabled={Boolean(busy) || demoCleanupDisabled} onClick={deleteDemoArticles}>
              {t("Löschen bestätigen")}
            </button>
          </div>
        </> : <button type="button" className="secondary" disabled={Boolean(busy) || demoCleanupDisabled} onClick={() => {
          setCleanupMessage(null);
          setConfirmDemoCleanup(true);
        }}>{t("Demo-Artikeldaten löschen")}</button>}
        {cleanupMessage && <ResponseNotice tone={cleanupMessage.error ? "error" : "success"} text={t(cleanupMessage.text)}
          onDismiss={() => setCleanupMessage(null)} />}
      </article>
      <ErpReset disabled={Boolean(busy) || demoCleanupDisabled} onReset={onReset} />
    </section>
  );
}

function InventoryTable({ articles, profile, fieldNames, customFields, mode, demoParts = [], onEditDemo, workspace = false, toolbarAction,
  connection, selectedAfterCreate, onMasterSaved, address = connection?.address ?? "" }: {
  articles: ErpArticle[];
  profile: ErpProfile;
  fieldNames: TargetFieldNames;
  customFields: CustomTargetField[];
  mode: ImportMode;
  demoParts?: Part[];
  onEditDemo?: (part: Part) => void;
  workspace?: boolean;
  toolbarAction?: React.ReactNode;
  connection?: ErpArticleConnection;
  selectedAfterCreate?: string;
  onMasterSaved?: (article: ErpArticle) => void;
  address?: string;
}) {
  const { language, t } = useLanguage();
  const [limit, setLimit] = useState(20);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saveResult, setSaveResult] = useState<{ erpNumber: string; response?: ArticleApiResponse } | null>(null);
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState("");
  const [detailTab, setDetailTab] = useState<"details" | "source">("details");
  const [sort, setSort] = useState<{ by: CatalogColumn; ascending: boolean }>({ by: "erpNumber", ascending: true });
  const [columnOrder, setColumnOrder] = useState<CatalogColumn[]>([]);
  const [hiddenColumns, setHiddenColumns] = useState<CatalogColumn[]>([]);
  const [shownColumns, setShownColumns] = useState<CatalogColumn[]>([]);
  const [configuringColumns, setConfiguringColumns] = useState(false);
  const [dragOverColumn, setDragOverColumn] = useState<CatalogColumn | null>(null);
  const draggedColumn = useRef<CatalogColumn | null>(null);
  const lastCreatedSelection = useRef("");
  const catalog = workspace ? profile.catalog : null;
  const [previewVisible, setPreviewVisible] = useState(true);
  const [propertiesVisible, setPropertiesVisible] = useState(true);
  const experienceQuery = useContext(ExperienceSearchContext);
  const columnStorageKey = `erp-article-columns:${profile.id}:${workspace ? "catalog" : "import"}`;
  useEffect(() => {
    let order: CatalogColumn[] = [];
    let hidden: CatalogColumn[] = [];
    let shown: CatalogColumn[] = [];
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(columnStorageKey) ?? "null");
      if (Array.isArray(saved)) order = [...new Set(saved.filter(isCatalogColumn))];
      else if (saved && typeof saved === "object") {
        const settings = saved as { order?: unknown; hidden?: unknown; shown?: unknown };
        if (Array.isArray(settings.order)) order = settings.order.filter(isCatalogColumn);
        if (Array.isArray(settings.hidden)) hidden = settings.hidden.filter(isCatalogColumn);
        if (Array.isArray(settings.shown)) shown = settings.shown.filter(isCatalogColumn);
      }
    } catch { /* Use the profile's default order. */ }
    setColumnOrder(order);
    setHiddenColumns(hidden);
    setShownColumns(shown);
    setConfiguringColumns(false);
  }, [columnStorageKey]);
  const term = query.trim().toLowerCase();
  const demoRecords = demoParts.map(part => ({
    erpNumber: part.erpNumber, sourceNumber: part.partNumber, source: null,
    values: { description: part.name, manufacturer: part.manufacturer, listPrice: part.price, currency: part.currency },
    sourceDetails: undefined,
  }));
  const savedNumbers = new Set(articles.map(article => article.erpNumber));
  const records = [...demoRecords.filter(demo => !savedNumbers.has(demo.erpNumber)), ...articles]
    .sort((a, b) => a.erpNumber.localeCompare(b.erpNumber));
  const demoRevision = new Map(demoParts.map(part => [part.erpNumber, part.revision]));
  const sourceKey = (article: typeof records[number]) => article.source ? "source:" + article.source.name : "demo";
  const sourceName = (article: typeof records[number]) => article.source
    ? (mode === "mock" ? displaySource(article.source.name, t) : article.source.name)
    : t("Beispieldaten");
  const mappingsByArticle = useMemo(() => new Map(articles.map(article =>
    [article.erpNumber, articleMapping(mode, address, article)])), [articles, mode, address]);
  const categoriesByArticle = useMemo(() => new Map(articles.map(article => {
    const mapping = mappingsByArticle.get(article.erpNumber) ?? {};
    const categoryFields = Object.entries(mapping).flatMap(([key, source]) => {
      const kind = categoryNameForSource(source);
      return kind && Object.hasOwn(article.values, key) ? [{ key, kind, value: article.values[key] }] : [];
    });
    const raw = article.sourceDetails?.article?.[0];
    const categoryIdField = categoryFields.find(field => field.kind === "categoryName");
    const categoryId = categoryIdField ? categoryIdField.value : raw?.artCategory;
    return [article.erpNumber, Object.fromEntries(categoryFields.map(({ key, kind, value }) => [
      key, electrixCategoryName(kind, categoryId, value, language),
    ]))] as const;
  })), [articles, mappingsByArticle, language]);
  function displayValue(article: typeof records[number], key: string) {
    return categoriesByArticle.get(article.erpNumber)?.[key] ?? (article.values as Record<string, ImportValue>)[key];
  }
  const customNames = new Map(customFields.map(field => [field.key, field.name]));
  const label = (key: string, mapping?: Mapping) => articleFieldLabel(key, customNames,
    field => targetFieldLabel(profile, fieldNames, field, language, t), t, mapping);
  const itemNumber = label("erpNumber");
  const columns: Record<CatalogColumn, { label: string; value: (article: typeof records[number]) => ImportValue | undefined }> = {
    erpNumber: { label: itemNumber, value: (article: typeof records[number]) => article.erpNumber },
    sourceNumber: { label: label("sourceNumber"), value: (article: typeof records[number]) => article.sourceNumber },
    description: { label: label("description"), value: (article: typeof records[number]) => displayValue(article, "description") },
    revision: { label: t("Revision"), value: (article: typeof records[number]) => demoRevision.get(article.erpNumber) },
    manufacturer: { label: label("manufacturer"), value: (article: typeof records[number]) => displayValue(article, "manufacturer") },
    source: { label: t("Quelldatenbank"), value: sourceName },
    typeName: { label: label("typeName"), value: article => displayValue(article, "typeName") },
    longDescription: { label: label("longDescription"), value: article => displayValue(article, "longDescription") },
    orderNumber: { label: label("orderNumber"), value: article => displayValue(article, "orderNumber") },
    listPrice: { label: label("listPrice"), value: article => displayValue(article, "listPrice") },
    currency: { label: label("currency"), value: article => displayValue(article, "currency") },
    note: { label: label("note"), value: article => displayValue(article, "note") },
  };
  for (const field of customFields) {
    columns[field.key] = { label: field.name, value: article => displayValue(article, field.key) };
  }
  const defaultColumns: CatalogColumn[] = catalogColumnKeys.filter(key => {
    if (key === "revision") return Boolean(catalog);
    if (key === "source" || key === "sourceNumber") return !catalog;
      return true;
  });
  defaultColumns.push(...customFields.map(field => field.key));
  const availableColumns = [...new Set<CatalogColumn>([...defaultColumns,
    ...catalogColumnKeys.filter(key => key !== "revision" || catalog), ...optionalArticleColumns])];
  const configuredOrder = [...new Set([...columnOrder, ...availableColumns])].filter(key => availableColumns.includes(key));
  const orderedColumns = configuredOrder.filter(key => key === "erpNumber" ||
    (!hiddenColumns.includes(key) && (defaultColumns.includes(key) || shownColumns.includes(key))));
  const folders = Array.from(new Map(records.map(article => [sourceKey(article), sourceName(article)])));
  const filtered = records.filter(article => {
    if (catalog && folder && sourceKey(article) !== folder) return false;
    const searchable = [article.erpNumber, article.sourceNumber, ...Object.values(article.values),
      ...Object.values(categoriesByArticle.get(article.erpNumber) ?? {})]
      .map(value => String(value ?? "").toLowerCase());
    return !term || searchable.some(value => value.includes(term));
  });
  const sortBy = orderedColumns.includes(sort.by) ? sort.by : "erpNumber";
  const collator = new Intl.Collator(language, { numeric: true, sensitivity: "base" });
  filtered.sort((a, b) => {
    const first = String(columns[sortBy].value(a) ?? "");
    const second = String(columns[sortBy].value(b) ?? "");
    if (first === "" || second === "") {
      if (first !== second) return first ? -1 : 1;
    }
    return collator.compare(first, second) * (sort.ascending ? 1 : -1) ||
      collator.compare(a.erpNumber, b.erpNumber);
  });
  const record = filtered.find(article => article.erpNumber === selected);
  const recordMapping = record && mappingsByArticle.get(record.erpNumber);
  const recordLabel = (key: string, mapping?: Mapping) => label(key, mapping ?? recordMapping);
  const demoPart = demoParts.find(part => part.erpNumber === record?.erpNumber);
  const editableArticle = record && (articles.find(article => article.erpNumber === record.erpNumber) ?? (demoPart ? {
    ...record, source: { name: "Demo · ERP", databaseType: "Sqlite", isAvailable: true as const },
    values: { ...record.values, longDescription: demoPart.description2 ?? null },
    sourceMapping: { ...defaultMapping, longDescription: "description2", note: "user:artComment" },
  } : undefined));
  const editor = editing && editableArticle && connection && onMasterSaved &&
    <EditErpArticle key={editableArticle.erpNumber} article={editableArticle} connection={connection} label={recordLabel}
      onClose={() => setEditing(false)} onSaved={(article, response) => {
        setEditing(false);
        setSaveResult({ erpNumber: article.erpNumber, response });
        onMasterSaved(article);
      }} />;
  const editAction = editableArticle && connection && <button type="button" className="secondary"
    onClick={() => { setSaveResult(null); setEditing(true); }}>{t("Eigenschaften bearbeiten")}</button>;
  const confirmation = saveResult?.erpNumber === record?.erpNumber ? saveResult : null;
  const response = confirmation?.response;
  const saveFeedback = <>
    {confirmation && <ResponseNotice tone="success" text={response
      ? t("Artikel {number} wurde im ERP gespeichert. ELECTRIX hat die Änderung bestätigt (HTTP {status}).", {
        number: confirmation.erpNumber, status: response.httpStatus === 200 ? "200 OK" : response.httpStatus,
      })
      : t("Artikel {number} wurde im Demo-Bestand gespeichert.", { number: confirmation.erpNumber })} />}
    {response && <details className="erp-save-response">
      <summary>{t("ELECTRIX-Antwort anzeigen")}</summary>
      <pre>{JSON.stringify(response.data, null, 2)}</pre>
    </details>}
  </>;

  useEffect(() => {
    if (!selectedAfterCreate || lastCreatedSelection.current === selectedAfterCreate) return;
    lastCreatedSelection.current = selectedAfterCreate;
    setQuery("");
    setFolder("");
    setLimit(current => Math.max(current, records.length));
    setSelected(selectedAfterCreate);
    setDetailTab("details");
    setEditing(false);
  }, [selectedAfterCreate, records.length]);
  useEffect(() => {
    if (!workspace || !experienceQuery) return;
    setQuery(experienceQuery.term);
    setFolder("");
    setLimit(20);
    setSelected(null);
    setEditing(false);
  }, [workspace, experienceQuery]);

  if (!records.length && !toolbarAction) return <p>{t("Noch keine Artikel übernommen.")}</p>;
  function chooseRecord(number: string) {
    setEditing(false);
    setSelected(number);
    setDetailTab("details");
  }

  function changeSort(by: CatalogColumn) {
    setSort(previous => ({ by, ascending: previous.by !== by || !previous.ascending }));
    setLimit(20);
  }

  function moveColumn(column: CatalogColumn, targetIndex: number) {
    const index = orderedColumns.indexOf(column);
    if (index === targetIndex || targetIndex < 0 || targetIndex >= orderedColumns.length) return;
    const anchor = orderedColumns[targetIndex];
    const next = configuredOrder.filter(key => key !== column);
    next.splice(next.indexOf(anchor) + (targetIndex > index ? 1 : 0), 0, column);
    saveColumnSettings(next, orderedColumns);
  }

  function saveColumnSettings(order: CatalogColumn[], visible: CatalogColumn[]) {
    const hidden = defaultColumns.filter(key => key !== "erpNumber" && !visible.includes(key));
    const shown = visible.filter(key => !defaultColumns.includes(key));
    setColumnOrder(order);
    setHiddenColumns(hidden);
    setShownColumns(shown);
    try { localStorage.setItem(columnStorageKey, JSON.stringify({ order, hidden, shown })); } catch { /* Keep the settings for this view. */ }
  }

  const panelTitle = t(catalog?.panelTitle ?? "Artikeldetails");
  const recordDetail = record && <section className="import-record-detail" aria-label={panelTitle}>
    <div className="catalog-detail-header">
      <div>
        <p>{panelTitle}</p>
        <h3>{record.erpNumber}{record.values.description ? " · " + displayValue(record, "description") : ""}</h3>
      </div>
      {!catalog && !editing && editAction}
    </div>
    {catalog && <div className="catalog-detail-tabs" role="group" aria-label={panelTitle}>
      <button type="button" aria-pressed={detailTab === "details"} onClick={() => setDetailTab("details")}>{t(catalog.details)}</button>
      <button type="button" aria-pressed={detailTab === "source"} onClick={() => setDetailTab("source")}>ELECTRIX</button>
    </div>}
    <div className="catalog-detail-section">
      {!catalog && saveFeedback}
      {!catalog && editor ? editor : detailTab === "source" && catalog ? <>
          <dl className="import-values">
            <div><dt>{label("sourceNumber")}</dt><dd>{record.sourceNumber}</dd></div>
            <div><dt>{t("Quelldatenbank")}</dt><dd>{sourceName(record)}</dd></div>
          </dl>
          {record.sourceDetails && <SourceData details={record.sourceDetails} t={t} />}
          {demoPart && onEditDemo && <button type="button" className="secondary"
            onClick={() => onEditDemo(demoPart)}>{t("ELECTRIX-Demoartikel ändern")}</button>}
        </> : <>
          {!catalog && <h4>{t("Details")}</h4>}
          <dl className="import-values">
            <div><dt>{itemNumber}</dt><dd>{record.erpNumber}</dd></div>
            {catalog && demoPart && <div><dt>{t("Revision")}</dt><dd>{demoPart.revision}</dd></div>}
            {!catalog && <>
              <div><dt>{label("sourceNumber")}</dt><dd>{record.sourceNumber}</dd></div>
              <div><dt>{t("Quelldatenbank")}</dt><dd>{sourceName(record)}</dd></div>
            </>}
          </dl>
          <MappedValues article={record} label={recordLabel} t={t} display={key => displayValue(record, key)} />
          {!catalog && record.sourceDetails && <SourceData details={record.sourceDetails} t={t} />}
          {!catalog && demoPart && onEditDemo && <button type="button" className="secondary"
            onClick={() => onEditDemo(demoPart)}>{t("ELECTRIX-Demoartikel ändern")}</button>}
        </>}
    </div>
  </section>;
  const propertiesId = `${profile.id}-item-properties`;
  const previewId = `${profile.id}-item-preview`;
  const sourceFilterId = `${profile.id}-catalog-source`;
  const grid = <div className={"catalog-grid" + (catalog ? " catalog-grid-compact" : "")}>
    <div className="catalog-toolbar">
      <div className="erp-master-actions">
        {toolbarAction}
        <button type="button" className="secondary catalog-columns-action" onClick={() => setConfiguringColumns(true)}>
          {t("Spalten anpassen")}
        </button>
      </div>
      <div className="catalog-filters">
        {catalog && <div>
          <label htmlFor={sourceFilterId}>{t("Quelldatenbank")}</label>
          <select id={sourceFilterId} value={folder} onChange={event => {
            setFolder(event.target.value);
            setSelected(null);
            setLimit(20);
          }}>
            <option value="">{t(catalog.allSourcesLabel)}</option>
            {folders.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </div>}
        <label className="import-search">{t(catalog?.searchLabel ?? "Artikelbestand durchsuchen")}
          <input type="search" value={query} onChange={event => {
            setQuery(event.target.value);
            setSelected(null);
            setLimit(20);
          }} />
        </label>
      </div>
    </div>
    <div className="import-table-scroll catalog-table-scroll"><table>
      <thead><tr>
        {orderedColumns.map((key, index) => <th key={key} scope="col" draggable
          aria-sort={sortBy === key ? (sort.ascending ? "ascending" : "descending") : undefined}
          className={dragOverColumn === key ? "catalog-column-drop" : undefined}
          onDragStart={event => {
            draggedColumn.current = key;
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/plain", key);
          }}
          onDragOver={event => {
            if (!draggedColumn.current || draggedColumn.current === key) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setDragOverColumn(key);
          }}
          onDragLeave={event => {
            if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragOverColumn(null);
          }}
          onDrop={event => {
            event.preventDefault();
            if (draggedColumn.current) moveColumn(draggedColumn.current, index);
            draggedColumn.current = null;
            setDragOverColumn(null);
          }}
          onDragEnd={() => {
            draggedColumn.current = null;
            setDragOverColumn(null);
          }}>
          <button type="button" className="catalog-sort" title={t("Klicken zum Sortieren. Ziehen oder Alt + Pfeiltaste zum Verschieben.")}
            aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight" onClick={() => changeSort(key)}
            onKeyDown={event => {
              if (!event.altKey || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
              event.preventDefault();
              moveColumn(key, index + (event.key === "ArrowLeft" ? -1 : 1));
            }}>{columns[key].label}</button>
        </th>)}
      </tr></thead>
      <tbody>{filtered.slice(0, limit).map(article => <tr key={article.erpNumber} className={article.erpNumber === selected ? "catalog-selected" : undefined}
        onClick={catalog ? () => chooseRecord(article.erpNumber) : undefined}>
        {orderedColumns.map(key => key === "erpNumber"
          ? <th key={key} scope="row"><button type="button" className="import-record" aria-pressed={article.erpNumber === selected}
            aria-label={t(catalog?.recordAction ?? "Artikeldetails anzeigen") + " " + article.erpNumber}
            onClick={catalog ? undefined : () => chooseRecord(article.erpNumber)}>
              {catalog && <span className="catalog-part-icon" aria-hidden="true" />}{article.erpNumber}
            </button></th>
          : <td key={key} className={isCustomTargetKey(key) ? "catalog-custom-value" : undefined}
            title={categoriesByArticle.get(article.erpNumber)?.[key] !== undefined
              ? t("ELECTRIX-ID {id}", { id: (article.values as Record<string, ImportValue>)[key]?.toString() ?? "—" }) : undefined}>
            {key === "revision" ? columns.revision.value(article) ?? "—" : formatValue(columns[key].value(article), t)}
          </td>)}
      </tr>)}</tbody>
    </table></div>
    {!filtered.length && <p>{t(records.length ? "Keine Artikel gefunden" : "Noch keine Artikel übernommen.")}</p>}
    {toolbarAction && <div className="catalog-list-status" aria-live="polite">{Math.min(limit, filtered.length)} / {filtered.length} {t("Artikel in dieser Ansicht")}</div>}
    {filtered.length > limit && <button type="button" className="secondary" onClick={() => setLimit(limit + 20)}>{t("Weitere gespeicherte Artikel anzeigen")}</button>}
    {configuringColumns && <ArticleColumnSettings order={configuredOrder} visible={orderedColumns} defaults={defaultColumns}
      label={key => columns[key].label} onClose={() => setConfiguringColumns(false)}
      onSave={(order, visible) => { saveColumnSettings(order, visible); setConfiguringColumns(false); }} />}
  </div>;
  if (!catalog) return <div className="item-catalog">{grid}{recordDetail}</div>;
  return <section className="article-workspace">
    <div className="article-view-controls" role="group" aria-label={t("Ansicht")}>
      <button type="button" className="secondary" aria-pressed={previewVisible} aria-controls={previewId}
        onClick={() => setPreviewVisible(visible => !visible)}>{panelTitle}</button>
      <button type="button" className="secondary" aria-pressed={propertiesVisible} aria-controls={propertiesId}
        onClick={() => {
          setPropertiesVisible(visible => !visible);
          setEditing(false);
        }}>{t("Eigenschaften")}</button>
    </div>
    <ArticlePanels profileId={profile.id} propertiesId={propertiesId} propertiesVisible={propertiesVisible}>
      <div className="article-catalog">
        {grid}
        <div id={previewId} className="article-preview" hidden={!previewVisible}>
          {recordDetail ?? <div className="catalog-preview-hint">
            <h3>{panelTitle}</h3><p>{t("Wähle einen Artikel für die Vorschau aus.")}</p>
          </div>}
        </div>
      </div>
      <aside id={propertiesId} className="article-properties" aria-labelledby={propertiesId + "-heading"} hidden={!propertiesVisible}>
        <h3 id={propertiesId + "-heading"}>{t("Eigenschaften")}</h3>
        {saveFeedback}
        {editor || (!record ? <p className="article-properties-hint">{t("Wähle einen Artikel aus, um seine Eigenschaften anzuzeigen.")}</p> : <>
          {editAction && <div className="article-property-actions">{editAction}</div>}
          <h4>{t(catalog.details)}</h4>
          <dl className="article-property-values">
            <div><dt>{itemNumber}</dt><dd>{record.erpNumber}</dd></div>
            {demoPart && <>
              <div><dt>{t("Revision")}</dt><dd>{demoPart.revision}</dd></div>
              <div><dt>{t("Status")}</dt><dd>{t(demoPart.status)}</dd></div>
              <div><dt>{t("Klassifikation")}</dt><dd>{demoPart.category}</dd></div>
              <div><dt>{t("Geändert")}</dt><dd>{t(demoPart.changedAt)}</dd></div>
            </>}
            <MappedFields article={record} label={recordLabel} t={t} display={key => displayValue(record, key)} />
          </dl>
          <h4>ELECTRIX</h4>
          <dl className="article-property-values">
            <div><dt>{label("sourceNumber")}</dt><dd>{record.sourceNumber}</dd></div>
            <div><dt>{t("Quelldatenbank")}</dt><dd>{sourceName(record)}</dd></div>
          </dl>
        </>)}
      </aside>
    </ArticlePanels>
  </section>;
}

type MappedValuesProps = {
  article: Pick<ErpArticle, "values">;
  label: (key: string) => string;
  t: Translate;
  display?: (key: string) => ImportValue | undefined;
};

function MappedFields({ article, label, t, display }: MappedValuesProps) {
  return [...targetFields.map(field => field.key), ...Object.keys(article.values).filter(isCustomTargetKey)]
    .filter(key => Object.hasOwn(article.values, key)).map(key => <div key={key}>
    <dt>{label(key)}</dt><dd>{formatValue(display ? display(key) : article.values[key], t)}</dd>
  </div>);
}

function MappedValues(props: MappedValuesProps) {
  const fields = MappedFields(props);
  return fields.length ? <dl className="import-values">{fields}</dl> : props.t("Keine weiteren Felder zugeordnet");
}

function SourceData({ details, t }: { details: NonNullable<ErpArticle["sourceDetails"]>; t: Translate }) {
  return <div className="source-details">{Object.entries(details).map(([section, records]) =>
    <details key={section}>
      <summary>{t(sqliteDetailLabels[section] ?? section)} ({records.length})</summary>
      <ul>{records.map((record, index) => <li key={index}><dl className="import-values">
        {Object.entries(record).map(([field, value]) => <div key={field}>
          <dt>{field}</dt><dd>{formatValue(value, t)}</dd>
        </div>)}
      </dl></li>)}</ul>
    </details>
  )}</div>;
}
