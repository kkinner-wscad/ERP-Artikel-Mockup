"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { initialParts, Part, projects as demoProjects } from "./mock-data";
import ArticleImport, { ImportedArticleMaster } from "./ArticleImport";
import DirectArticleActions from "./DirectArticleActions";
import { endpointRequest, readApiCatalog, type ApiEndpoint } from "./api-catalog";
import MaterialList from "./MaterialList";
import ProductStructureWidget from "./ProductStructureWidget";
import ProjectDetailsDialog from "./ProjectDetailsDialog";
import ResponseNotice from "./ResponseNotice";
import type { ApiCall, CustomTargetField, TargetFieldKey, TargetFieldNames } from "./article-import";
import { materialListServer, openElectrixProject, projectText, reportDataPath } from "./material-list";
import TerminologyHelp from "./TerminologyHelp";
import { demoNumberStart, formatErpNumber, importNumberStart } from "./erp-number";
import { clearDemoArticleData, wereDemoArticlesCleared } from "./article-import";
import { articleRequest, blankDirectForm, demoManufacturers, type DirectForm, type DirectMode } from "./part-database-actions";
import { LanguageContext, translate, useLanguage, type Language } from "./i18n";
import { erpProfiles, isProfileId, type ProfileId, type View } from "./erp-profiles";

type Environment = "mock" | "live";
type ConnectionStatus = "disconnected" | "testing" | "connected" | "error";
type Notice = { tone: "success" | "warning" | "error" | "info"; text: string } | null;
type Project = { id: string; number: string; name: string; customer: string; state: string; path?: string };

const initialDirectForm = { ...blankDirectForm, partNumber: "2904602" };
const fieldNamesStorageKey = "erp-article-field-names";
const customFieldsStorageKey = "erp-article-custom-fields";
const plannedEndpoints = ([
  ["POST", "/api/v1/parts/validate", "Artikel prüfen, ohne zu speichern"],
  ["POST", "/api/v1/parts/batch/validate", "Mehrere Artikel prüfen"],
  ["GET", "/api/v1/parts/batch/{batchId}/results", "Ergebnis einer Stapeloperation lesen"],
  ["GET", "/api/v1/parts/changes", "Änderungen über Client-Cursor abrufen"],
  ["POST", "/api/v1/parts/replacements/preview", "Artikelersetzung prüfen"],
  ["POST", "/api/v1/parts/replacements/execute", "Artikelersetzung ausführen"],
] as const).map(([method, path, summary]): ApiEndpoint => ({ method, path, summary, tag: "Parts-Erweiterung", contract: "Geplant" }));

function nextDemoErpNumber(parts: Part[]) {
  const next = parts.reduce((max, part) => Math.max(max, Number(part.erpNumber)), demoNumberStart - 1) + 1;
  if (next >= importNumberStart) throw new Error("Der ERP-Nummernkreis ist ausgeschöpft.");
  return formatErpNumber(next);
}

function statusClass(status: string) { return `status-badge ${status.toLowerCase().replaceAll(" ", "-").replace("ä", "a")}`; }
function money(value: number, language: Language) { return new Intl.NumberFormat(language === "de" ? "de-DE" : "en-GB", { style: "currency", currency: "EUR" }).format(value); }
function readItems(payload: unknown): unknown[] { if (!payload || typeof payload !== "object") return []; const root = payload as Record<string, unknown>; const data = root.data && typeof root.data === "object" ? root.data as Record<string, unknown> : root; const items = data.Items ?? data.items; return Array.isArray(items) ? items : []; }

export default function Home() {
  const [language, setLanguage] = useState<Language>("de");
  const t = (text: string, params?: Record<string, string | number>) => translate(language, text, params);
  const [profileId, setProfileId] = useState<ProfileId>("plm");
  const [fieldNamesByProfile, setFieldNamesByProfile] = useState<Partial<Record<ProfileId, TargetFieldNames>>>({});
  const [customFieldsByProfile, setCustomFieldsByProfile] = useState<Partial<Record<ProfileId, CustomTargetField[]>>>({});
  const [view, setView] = useState<View>("parts");
  useEffect(() => {
    try {
      const savedProfile = localStorage.getItem("erp-interface-profile");
      if (isProfileId(savedProfile)) setProfileId(savedProfile);
      if (savedProfile === "erp") setView("dashboard");
      if (localStorage.getItem("erp-interface-language") === "en") setLanguage("en");
      const savedFieldNames = JSON.parse(localStorage.getItem(fieldNamesStorageKey) ?? "null");
      if (savedFieldNames && typeof savedFieldNames === "object") setFieldNamesByProfile(savedFieldNames);
    } catch { /* The selected profile can still be used in this session. */ }
    try {
      const savedCustomFields = JSON.parse(localStorage.getItem(customFieldsStorageKey) ?? "null");
      if (savedCustomFields && typeof savedCustomFields === "object") setCustomFieldsByProfile(savedCustomFields);
    } catch { /* The profile can be used without custom fields. */ }
  }, []);

  function changeProfile(id: ProfileId) {
    setProfileId(id);
    try { localStorage.setItem("erp-interface-profile", id); } catch { /* Browser storage is optional. */ }
  }

  function renameField(key: TargetFieldKey, name: string) {
    const names = { ...fieldNamesByProfile[profileId] };
    if (name) names[key] = name;
    else delete names[key];
    const next = { ...fieldNamesByProfile, [profileId]: names };
    setFieldNamesByProfile(next);
    try { localStorage.setItem(fieldNamesStorageKey, JSON.stringify(next)); } catch { /* Keep the names for this session. */ }
  }

  function saveCustomField(field: CustomTargetField) {
    const fields = customFieldsByProfile[profileId] ?? [];
    const updated = fields.some(current => current.key === field.key)
      ? fields.map(current => current.key === field.key ? field : current)
      : [...fields, field];
    const next = { ...customFieldsByProfile, [profileId]: updated };
    setCustomFieldsByProfile(next);
    try { localStorage.setItem(customFieldsStorageKey, JSON.stringify(next)); } catch { /* Keep the fields for this session. */ }
  }
  useEffect(() => { document.documentElement.lang = language; }, [language]);

  function changeLanguage(value: Language) {
    setLanguage(value);
    try { localStorage.setItem("erp-interface-language", value); } catch { /* Optional preference storage. */ }
  }
  const [environment, setEnvironmentState] = useState<Environment>("mock"); const [query, setQuery] = useState(""); const [statusFilter, setStatusFilter] = useState("Alle Status"); const [notice, setNotice] = useState<Notice>(null);
  const [parts, setParts] = useState<Part[]>([]);
  const [demoReady, setDemoReady] = useState(false);
  const [directMode, setDirectMode] = useState<DirectMode>("check"); const [directForm, setDirectForm] = useState<DirectForm>(initialDirectForm); const [directBusy, setDirectBusy] = useState(false); const [directResponse, setDirectResponse] = useState("Noch kein direkter Aufruf ausgeführt.");
  const [projects, setProjects] = useState<Project[]>(demoProjects); const [projectBusy, setProjectBusy] = useState(false); const [projectId, setProjectId] = useState(demoProjects[0].id); const [projectResponse, setProjectResponse] = useState("Im Demo-Modus stehen Beispielprojekte bereit.");
  const [projectListEnvironment, setProjectListEnvironment] = useState<Environment>("mock");
  const [apiEndpoints, setApiEndpoints] = useState<ApiEndpoint[]>(plannedEndpoints); const [apiEndpoint, setApiEndpoint] = useState(0); const [apiPath, setApiPath] = useState(plannedEndpoints[0].path); const [apiBody, setApiBody] = useState("{}"); const [apiResponse, setApiResponse] = useState("Noch kein Request ausgeführt."); const [apiBusy, setApiBusy] = useState(false); const [apiSearch, setApiSearch] = useState("");
  const [baseUrl, setBaseUrl] = useState("http://localhost:10384"); const [tokenName, setTokenName] = useState(""); const [token, setToken] = useState(""); const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("disconnected");

  useEffect(() => {
    let active = true;
    async function loadCatalog(url: string) {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`OpenAPI HTTP ${response.status}`);
      return readApiCatalog(await response.json());
    }
    void Promise.allSettled([loadCatalog("/wscad-openapi.json"), loadCatalog("/wscad-part-database.openapi.json")]).then(results => {
      if (!active) return;
      const existing = new Map<string, ApiEndpoint>();
      for (const result of results) if (result.status === "fulfilled") {
        for (const endpoint of result.value) existing.set(`${endpoint.method} ${endpoint.path}`, endpoint);
      }
      const available = [...existing.values()].sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
      const endpoints = [...available, ...plannedEndpoints.filter(endpoint => !existing.has(`${endpoint.method} ${endpoint.path}`))];
      const request = endpointRequest(endpoints[0]);
      setApiEndpoints(endpoints);
      setApiEndpoint(0);
      setApiPath(request.path);
      setApiBody(request.body);
      if (results.some(result => result.status === "rejected")) {
        setNotice({ tone: "warning", text: "Mindestens ein mitgelieferter OpenAPI-Katalog konnte nicht geladen werden." });
      }
    });
    return () => { active = false; };
  }, []);
  useEffect(() => { setBaseUrl(localStorage.getItem("erp-electrix-base-url") || "http://localhost:10384"); setTokenName(localStorage.getItem("erp-electrix-token-name") || ""); setToken(sessionStorage.getItem("erp-electrix-token") || ""); }, []);

  useEffect(() => {
    let active = true;
    wereDemoArticlesCleared().then(cleared => {
      if (!active) return;
      if (cleared) setDirectForm(current => current === initialDirectForm ? blankDirectForm : current);
      else setParts(initialParts);
    }).catch(() => {
      if (active) setDirectForm(current => current === initialDirectForm ? blankDirectForm : current);
    }).finally(() => {
      if (active) setDemoReady(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    try {
      if (localStorage.getItem("erp-electrix-environment") === "live") setEnvironmentState("live");
    } catch { /* Environment selection is still available for the session. */ }
  }, []);

  function setEnvironment(value: Environment) {
    if (value !== environment) {
      setDirectForm({ ...blankDirectForm });
      setDirectResponse("Noch kein direkter Aufruf ausgeführt.");
    }
    setEnvironmentState(value);
    try { localStorage.setItem("erp-electrix-environment", value); } catch { /* Optional preference storage. */ }
  }

  const filteredParts = useMemo(() => parts.filter((part) => { const term = query.trim().toLowerCase(); return (!term || [part.partNumber, part.erpNumber, part.name, part.manufacturer].some((value) => value.toLowerCase().includes(term))) && (statusFilter === "Alle Status" || part.status === statusFilter); }), [parts, query, statusFilter]);
  const filteredEndpoints = useMemo(() => apiEndpoints.map((endpoint, index) => ({ endpoint, index })).filter(({ endpoint }) => !apiSearch.trim() || `${endpoint.method} ${endpoint.path} ${endpoint.tag}`.toLowerCase().includes(apiSearch.toLowerCase())), [apiEndpoints, apiSearch]);
  const activeEndpoint = apiEndpoints[apiEndpoint] ?? plannedEndpoints[0];

  function go(next: View) { setView(next); setNotice(null); }
  const callWscad = useCallback<ApiCall>(async (path, method = "GET", body) => {
    const requestBody = JSON.stringify({ baseUrl, token, path, method, body });
    const response = await fetch("/api/wscad", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: requestBody,
    }).catch(() => {
      throw new Error("Der Browser erreicht das lokale ERP-Mockup nicht. Prüfe, ob es läuft, und versuche es erneut.");
    });
    if (response.status === 401) {
      setConnectionStatus("error");
      throw new Error(token.trim()
        ? "Der ELECTRIX API-Zugriffstoken ist ungültig oder abgelaufen."
        : "Diese ELECTRIX API verlangt einen Zugriffstoken. Bitte einen Token eintragen oder den INI-Schalter prüfen.");
    }
    const payload: unknown = await response.json().catch(() => {
      throw new Error("Das lokale ERP-Mockup hat keine lesbare API-Antwort geliefert.");
    });
    const upstreamStatus = payload && typeof payload === "object" && "status" in payload ? payload.status : undefined;
    return { httpStatus: typeof upstreamStatus === "number" ? upstreamStatus : response.status, payload };
  }, [baseUrl, token]);
  function openCreate() { setDirectMode("create"); setDirectForm(blankDirectForm); setDirectResponse("Artikelnummer und Stammdaten eingeben. Der POST wird unmittelbar ausgeführt."); go("actions"); }
  function openUpdate(part: Part) {
    setDirectMode("update");
    setDirectForm({ ...blankDirectForm, partNumber: part.partNumber });
    setDirectResponse("Der PATCH-Aufruf ändert den gewählten Artikel unmittelbar.");
    go("actions");
  }

  function changeDirectMode(mode: DirectMode) {
    setDirectMode(mode);
    setDirectForm(current => ({ ...blankDirectForm, partNumber: current.partNumber }));
    setDirectResponse("Noch kein direkter Aufruf ausgeführt.");
    setNotice(null);
  }

  function runDemoArticle(request: ReturnType<typeof articleRequest>, mode: DirectMode) {
    const sameNumber = (part: Part) => part.partNumber.trim().toLowerCase() === request.number.toLowerCase();
    const existing = parts.find(sameNumber);
    const responseFor = (httpStatus: number, data: unknown) => ({ httpStatus, payload: { ok: httpStatus < 400, status: httpStatus, data } });
    if (mode === "create" && existing) return responseFor(409, { code: "PartNumberAlreadyExists", number: request.number });
    if (mode !== "create" && !existing) return responseFor(404, { code: "PartNotFound", number: request.number });

    const changes = request.changes;
    const manufacturer = demoManufacturers.find(item => item.id === changes.manufacturerId);
    const current = existing ?? { id: Date.now(), partNumber: request.number, erpNumber: nextDemoErpNumber(parts), name: "",
      manufacturer: "", category: "Ohne Klassifikation", price: 0, currency: "EUR", revision: "A", status: "Freigabe ausstehend" as const, changedAt: "Gerade eben" };
    const saved: Part = mode === "check" ? current : {
      ...current, name: changes.description1 ?? current.name, description2: changes.description2 ?? current.description2,
      manufacturer: manufacturer?.name ?? current.manufacturer, price: changes.pricing?.price ?? current.price,
      currency: changes.pricing?.currency ?? current.currency, changedAt: "Gerade eben",
    };
    if (mode === "create") setParts(items => [saved, ...items]);
    if (mode === "update") setParts(items => items.map(part => sameNumber(part) ? saved : part));
    return responseFor(mode === "create" ? 201 : 200, {
      number: saved.partNumber, description1: saved.name, description2: saved.description2,
      manufacturerId: demoManufacturers.find(item => item.name === saved.manufacturer)?.id ?? null,
      pricing: { price: saved.price, currency: saved.currency }, revision: saved.revision,
    });
  }

  async function runDirect(event: FormEvent) {
    event.preventDefault();
    if (directBusy || (environment === "mock" && !demoReady)) return;
    setDirectBusy(true);
    setNotice(null);
    try {
      const request = articleRequest(directMode, directForm);
      const { method, path, body, number } = request;
      const result = environment === "mock" ? runDemoArticle(request, directMode) : await callWscad(path, method, body);
      setDirectResponse(JSON.stringify({ requested: { method, path, body }, response: result }, null, 2));
      const status = result.httpStatus;
      const problem = (result.payload as { data?: { code?: string } } | null)?.data?.code;
      const duplicate = status === 409 && directMode === "create" &&
        (problem === "PartNumberAlreadyExists" || problem === "DuplicatePartNumber");
      const text = duplicate
        ? "409 Conflict: Die Artikelnummer ist bereits vorhanden. Es wurde nichts gespeichert."
        : status === 404 ? t("404: Artikel {number} wurde nicht gefunden.", { number })
        : status === 201 && directMode === "create" ? t("201 Created: Artikel {number} wurde direkt angelegt.", { number })
        : status === 200 && directMode === "update" ? t("200 OK: Artikel {number} wurde direkt geändert.", { number })
        : status === 200 && directMode === "check" ? t("200 OK: Artikel {number} wurde gefunden.", { number })
        : t("ELECTRIX antwortet mit HTTP {status}.", { status });
      setNotice({ tone: status >= 200 && status < 300 ? "success" : "error", text });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Der direkte API-Aufruf ist fehlgeschlagen.";
      setDirectResponse(JSON.stringify({ error: t(message) }, null, 2));
      setNotice({ tone: "error", text: message });
    } finally { setDirectBusy(false); }
  }

  async function loadProjects() {
    setProjectBusy(true);
    try {
      if (environment === "mock") {
        setProjects(demoProjects);
        setProjectListEnvironment("mock");
        setProjectId(demoProjects[0].id);
        setProjectResponse(JSON.stringify({ httpStatus: 200, mode: "demo", Items: demoProjects }, null, 2));
        return;
      }

      const result = await callWscad("/api/v1/projects?pagenumber=1&pagesize=100");
      const normalized = readItems(result.payload).map(item => {
        const value = item as Record<string, unknown>;
        const id = String(value.Id ?? value.id ?? "");
        const number = projectText(value.ProjectNumber ?? value.projectNumber, language);
        const name = projectText(value.ProjectName ?? value.projectName, language) ||
          projectText(value.Designation ?? value.designation, language) || number || id;
        const customer = value.Customer ?? value.customer;
        const customerName = customer && typeof customer === "object" ? customer as Record<string, unknown> : {};
        return {
          id, number, name, state: "Verfügbar",
          customer: projectText(customerName.name ?? customerName.Name ?? customer, language) || "–",
          path: projectText(value.ProjectPath ?? value.projectPath, language),
        };
      }).filter(project => project.id);
      setProjects(normalized);
      setProjectListEnvironment("live");
      setProjectId(normalized[0]?.id ?? "");
      setProjectResponse(JSON.stringify(result, null, 2));
      setNotice({ tone: result.httpStatus < 400 ? "success" : "error", text: result.httpStatus < 400
        ? t("{count} echte ELECTRIX-Projekte geladen.", { count: normalized.length })
        : t("Projektabfrage fehlgeschlagen (HTTP {status}).", { status: result.httpStatus }) });
    } catch (error) {
      setProjectResponse(JSON.stringify({ error: error instanceof Error ? error.message : "Projektabfrage fehlgeschlagen" }, null, 2));
    } finally { setProjectBusy(false); }
  }
  async function openProject(id: string) {
    setProjectBusy(true);
    setNotice(null);
    let response: Awaited<ReturnType<ApiCall>> | undefined;
    try {
      const call: ApiCall = async (path, method, body) => {
        const result = await callWscad(path, method, body);
        if (method === "POST") response = result;
        return result;
      };
      const project = environment === "mock"
        ? { mock: true, state: "Opened", projectId: id }
        : await openElectrixProject(call, language, id);
      setProjectResponse(JSON.stringify(response ?? project, null, 2));
      setNotice({ tone: "success", text: "Projekt wurde in ELECTRIX geöffnet." });
    } catch (reason) {
      const error = reason instanceof Error ? reason.message : "Das Projekt konnte nicht in ELECTRIX geöffnet werden.";
      setProjectResponse(JSON.stringify(response ?? { error: t(error) }, null, 2));
      setNotice({ tone: "error", text: error });
    } finally { setProjectBusy(false); }
  }

  async function runApi() {
    setApiBusy(true);
    setNotice(null);
    setApiResponse("Request läuft …");
    try {
      if (/\{[^}]+\}/.test(apiPath)) throw new Error(t("Ersetze die Platzhalter im Anfragepfad."));
      const { method, contract } = activeEndpoint;
      const parsedBody = ["GET", "DELETE"].includes(method) || apiPath.split("?", 1)[0] === reportDataPath
        ? undefined : JSON.parse(apiBody || "{}");
      const request = { method, path: apiPath, body: parsedBody };
      if (environment === "mock") {
        setApiResponse(JSON.stringify({ mock: true, request, httpStatus: 200, contract, data: { accepted: true } }, null, 2));
        setNotice({ tone: "success", text: "Demo-Request abgeschlossen (HTTP 200)." });
      } else {
        const result = await callWscad(apiPath, method, parsedBody);
        setApiResponse(JSON.stringify({ request, response: result }, null, 2));
        setNotice({ tone: result.httpStatus >= 200 && result.httpStatus < 300 ? "success" : "error",
          text: t("ELECTRIX antwortet mit HTTP {status}.", { status: result.httpStatus }) });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Request fehlgeschlagen";
      setApiResponse(JSON.stringify({ error: message }, null, 2));
      setNotice({ tone: "error", text: message });
    } finally { setApiBusy(false); }
  }
  async function testConnection() { if (!baseUrl.trim()) { setConnectionStatus("error"); setNotice({ tone: "error", text: "Die Serveradresse ist erforderlich." }); return; } setConnectionStatus("testing"); setNotice({ tone: "info", text: "Die Verbindung wird geprüft …" }); try { const result = await callWscad("/api/v1/projects?pagenumber=1&pagesize=1"); if (result.httpStatus >= 400) { setConnectionStatus("error"); setNotice({ tone: "error", text: t("Verbindung fehlgeschlagen (HTTP {status}).", { status: result.httpStatus }) }); return; } const normalizedToken = token.trim().replace(/^Bearer\s+/i, "").trim(); localStorage.setItem("erp-electrix-base-url", baseUrl.trim()); localStorage.setItem("erp-electrix-token-name", tokenName.trim()); if (normalizedToken) sessionStorage.setItem("erp-electrix-token", normalizedToken); else sessionStorage.removeItem("erp-electrix-token"); setToken(normalizedToken); setEnvironment("live"); setConnectionStatus("connected"); setNotice({ tone: "success", text: normalizedToken ? "Die ELECTRIX API ist mit Token verbunden." : "Die ELECTRIX API ist ohne Token verbunden." }); } catch (error) { setConnectionStatus("error"); setNotice({ tone: "error", text: error instanceof Error ? error.message : "Die lokale ELECTRIX API ist nicht erreichbar." }); } }
  function logout() { sessionStorage.removeItem("erp-electrix-token"); setToken(""); setConnectionStatus("disconnected"); setEnvironment("mock"); setNotice({ tone: "info", text: "Die API-Sitzung wurde beendet. Der Token wurde aus dem Browser entfernt." }); }

  async function clearDemoArticles() {
    await clearDemoArticleData();
    setParts([]);
    if (environment === "mock") {
      setDirectForm(blankDirectForm);
      setDirectMode("check");
      setDirectResponse("Noch kein direkter Aufruf ausgeführt.");
    } else {
      setDirectForm(current => current === initialDirectForm ? blankDirectForm : current);
    }
  }

  const profile = erpProfiles[profileId];
  const fieldNames = fieldNamesByProfile[profileId] ?? {};
  const customFields = customFieldsByProfile[profileId] ?? [];
  const Shell = profile.Shell;
  const experienceDashboard = profileId === "experience" && (view === "dashboard" || view === "parts");
  const bomServer = materialListServer(environment, baseUrl);
  const articleMaster = <ImportedArticleMaster key={environment} mode={environment} profile={profile} fieldNames={fieldNames} customFields={customFields} onImport={() => go("import")}
    connection={{ mode: environment, address: baseUrl, callApi: callWscad, reservedNumbers: parts.map(part => part.partNumber) }}
    demoParts={environment === "mock" && profile.id !== "erp" ? parts : undefined} onEditDemo={openUpdate} />;
  return (
    <LanguageContext.Provider value={language}>
    <Shell profile={profile} view={view} onNavigate={go} onProfileChange={changeProfile} onLanguageChange={changeLanguage}
      connectionLabel={environment === "mock" ? "Demo" : connectionStatus === "connected" ? t("Live verbunden") : t("Live · Verbindung prüfen")}
      onToggleConnection={() => {
        if (environment === "live") setEnvironment("mock");
        else if (connectionStatus === "connected") setEnvironment("live");
        else go("settings");
      }}>
      {notice && <ResponseNotice tone={notice.tone} text={t(notice.text)} onDismiss={() => setNotice(null)} />}
      {view === "dashboard" && !experienceDashboard && <ProfileHome profile={profile} go={go} />}
      {view === "integration" && <Dashboard go={go} parts={parts}
        endpointCount={apiEndpoints.filter(endpoint => endpoint.contract === "Vorhanden").length} />}
      {view === "import" && <ArticleImport key={`${environment}:${baseUrl}`} mode={environment} address={baseUrl}
        callApi={callWscad} profile={profile} fieldNames={fieldNames} customFields={customFields} onRenameField={renameField} onSaveCustomField={saveCustomField}
        onSettings={() => go("settings")} onUseLive={() => setEnvironment("live")} onClearDemo={clearDemoArticles}
        demoCleanupDisabled={!demoReady || directBusy} />}
      {experienceDashboard ? <div className="experience-dashboard-stack">
        {articleMaster}
        <ProductStructureWidget key={`${environment}:${bomServer}`} mode={environment} server={bomServer} onManage={() => go("erp-bom")} />
      </div> : view === "parts" && <>
        {articleMaster}
        {environment === "mock" && profile.id === "erp" && <PartsView numberLabel={profile.itemNumber} parts={filteredParts} query={query} setQuery={setQuery} statusFilter={statusFilter} setStatusFilter={setStatusFilter} onEdit={openUpdate} onCreate={openCreate} />}
      </>}
      {view === "help" && <TerminologyHelp activeProfile={profileId} />}
      {view === "actions" && <DirectArticleActions mode={directMode} setMode={changeDirectMode} form={directForm} setForm={setDirectForm}
        response={directResponse} busy={directBusy || (environment === "mock" && !demoReady)} run={runDirect} environment={environment}
        callApi={callWscad} />}
      {view === "projects" && <ProjectsView
        projects={projectListEnvironment === environment ? projects : []}
        selectedId={projectListEnvironment === environment ? projectId : ""}
        setSelectedId={setProjectId} response={projectListEnvironment === environment ? projectResponse : ""}
        busy={projectBusy} load={loadProjects} open={openProject} environment={environment} callApi={callWscad} />}
      {(view === "bom" || view === "erp-bom") && <MaterialList key={`${view}:${environment}:${baseUrl}`} mode={environment} address={baseUrl}
        callApi={callWscad} onLive={() => setEnvironment("live")}
        profileId={profile.id}
        workspace={view === "erp-bom" ? profile : undefined}
        demoArticles={environment === "mock" ? parts.map(part => ({ sourceNumber: part.partNumber, erpNumber: part.erpNumber })) : []} />}
      {view === "api" && <ApiView endpoints={apiEndpoints} filtered={filteredEndpoints} selected={apiEndpoint} select={(index) => {
        const request = endpointRequest(apiEndpoints[index]);
        setApiEndpoint(index);
        setApiPath(request.path);
        setApiBody(request.body);
      }} path={apiPath} setPath={setApiPath} search={apiSearch} setSearch={setApiSearch} body={apiBody} setBody={setApiBody} response={apiResponse} run={runApi} busy={apiBusy} />}
      {view === "settings" && <Settings environment={environment} setEnvironment={setEnvironment} baseUrl={baseUrl} setBaseUrl={(value) => { setBaseUrl(value); setConnectionStatus("disconnected"); }} tokenName={tokenName} setTokenName={setTokenName} token={token} setToken={(value) => { setToken(value); setConnectionStatus("disconnected"); }} status={connectionStatus} test={testConnection} logout={logout} />}
    </Shell>
    </LanguageContext.Provider>
  );
}

function Dashboard({ go, parts, endpointCount }: { go: (view: View) => void; parts: Part[]; endpointCount: number }) { const { t } = useLanguage(); const metrics = [{ label: t("ERP-Artikel"), value: "12.486", note: t("ERP ist führend"), tone: "blue" }, { label: t("Direkte API-Aktionen"), value: "3", note: t("Prüfen · Anlegen · Ändern"), tone: "green" }, { label: t("Vorhandene Endpoints"), value: String(endpointCount), note: t("Aus ELECTRIX OpenAPI"), tone: "amber" }, { label: t("Offene Konflikte"), value: String(parts.filter((part) => part.status === "Konflikt").length), note: t("HTTP 409 prüfen"), tone: "red" }]; return <><section className="hero-card"><div><span className="pill">{t("POC / MVP · GitHub-Test")}</span><h2>{t("Jede ERP-Aktion wird unmittelbar über die ELECTRIX API ausgeführt.")}</h2><p>{t("Keine Zwischendatenbank und kein Synchronisationslauf: prüfen, anlegen, ändern und die Antwort sofort auswerten.")}</p></div><div className="flow"><div><span>ERP</span><small>{t("führt Aktion aus")}</small></div><b>→</b><div><span>API</span><small>{t("Transaktion")}</small></div><b>→</b><div><span>ELECTRIX</span><small>{t("antwortet direkt")}</small></div></div></section><section className="metric-grid">{metrics.map((metric) => <article className={`metric ${metric.tone}`} key={metric.label}><p>{metric.label}</p><strong>{metric.value}</strong><small>{metric.note}</small></article>)}</section><section className="content-grid"><article className="panel"><PanelHeading eyebrow={t("Arbeitsbereich")} title={t("Schnellaktionen")} tag="MVP" /><div className="quick-grid"><Quick code="GET" title={t("Artikel prüfen")} text={t("Existenz über Artikelnummer abfragen")} onClick={() => go("actions")} /><Quick code="POST" title={t("Artikel direkt anlegen")} text={t("Sofort speichern oder 409 erhalten")} onClick={() => go("actions")} /><Quick code="PRJ" title={t("Echte Projekte")} text={t("ELECTRIX-Projekte laden und öffnen")} onClick={() => go("projects")} /><Quick code="BOM" title={t("Materialliste")} text={t("Report als ERP-Stückliste übernehmen")} onClick={() => go("bom")} /></div></article><article className="panel"><PanelHeading eyebrow={t("Fehlermodell")} title={t("Klare HTTP-Antworten")} /><div className="definition-list"><div><span>201 Created</span><strong>{t("Artikel angelegt")}</strong></div><div><span>200 OK</span><strong>{t("Abfrage oder Änderung erfolgreich")}</strong></div><div><span>409 Conflict</span><strong>{t("Artikelnummer bereits vorhanden")}</strong></div><div><span>401 Unauthorized</span><strong>{t("Anmeldung fehlt oder ist ungültig")}</strong></div><div><span>422 Unprocessable Entity</span><strong>{t("Fachliche Validierung fehlgeschlagen")}</strong></div></div></article></section></>; }

function PartsView({ numberLabel, parts, query, setQuery, statusFilter, setStatusFilter, onEdit, onCreate }: { numberLabel: string; parts: Part[]; query: string; setQuery: (value: string) => void; statusFilter: string; setStatusFilter: (value: string) => void; onEdit: (part: Part) => void; onCreate: () => void }) { const { t, language } = useLanguage(); return <section className="page-stack"><div className="section-intro"><div><h2>{t("Demo-Artikelaktionen")}</h2><p>{t("ERP-Sicht auf Artikel. Änderungen werden als einzelne API-Aktion ausgeführt.")}</p></div><button className="primary" onClick={onCreate}>{t("+ Artikel direkt anlegen")}</button></div><div className="toolbar"><label className="search-field"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("ERP-Nummer, ELECTRIX-Artikelnummer oder Hersteller suchen")} /></label><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="Alle Status">{t("Alle Status")}</option><option value="Aktiv">{t("Aktiv")}</option><option value="Freigabe ausstehend">{t("Freigabe ausstehend")}</option><option value="Abgekündigt">{t("Abgekündigt")}</option><option value="Konflikt">{t("Konflikt")}</option></select></div><div className="table-card"><table><thead><tr><th>{t(numberLabel)}</th><th>{t("ELECTRIX-Artikelnummer")}</th><th>{t("Bezeichnung")}</th><th>{t("Hersteller")}</th><th>{t("Preis")}</th><th>Rev.</th><th>Status</th><th>{t("Geändert")}</th><th /></tr></thead><tbody>{parts.map((part) => <tr key={part.id}><td><strong>{part.erpNumber}</strong></td><td>{part.partNumber}</td><td>{part.name}<small>{part.category}</small></td><td>{part.manufacturer}</td><td>{money(part.price, language)}</td><td>{part.revision}</td><td><span className={statusClass(part.status)}>{t(part.status)}</span></td><td>{t(part.changedAt)}</td><td><button className="row-action" onClick={() => onEdit(part)}>{t("Direkt ändern")}</button></td></tr>)}</tbody></table>{parts.length === 0 && <div className="empty-state"><strong>{t("Keine Artikel gefunden")}</strong></div>}<footer className="table-footer"><span>{parts.length} {t("Artikel in dieser Ansicht")}</span></footer></div></section>; }

function ProjectsView({ projects, selectedId, setSelectedId, response, busy, load, open, environment, callApi }: {
  projects: Project[]; selectedId: string; setSelectedId: (id: string) => void; response: string; busy: boolean;
  load: () => void; open: (id: string) => void; environment: Environment; callApi: ApiCall;
}) {
  const { t } = useLanguage();
  return <section className="page-stack">
    <div className="section-intro">
      <div><h2>{t("ELECTRIX-Projekte")}</h2><p><code>GET /api/v1/projects</code> {t("lädt in der Live-Umgebung echte Projekte.")}</p></div>
      <button className="primary" onClick={load} disabled={busy}>
        {t(busy ? "API-Aufruf läuft …" : environment === "live" ? "Echte Projekte laden" : "Demo-Projekte laden")}
      </button>
    </div>
    <div className="project-layout">
      <article className="panel project-list">
        <PanelHeading eyebrow={t("Auswahl")} title={`${projects.length} ${t("Projekte")}`} />
        {projects.map(project => <div className="project-list-row" key={project.id}>
          <button type="button" className={selectedId === project.id ? "project-list-select active" : "project-list-select"}
            aria-pressed={selectedId === project.id} onClick={() => setSelectedId(project.id)}>
            <span className="project-monogram">P</span>
            <div><strong>{project.number || project.name}</strong><small>{project.name}</small><small>{project.path || project.customer}</small></div>
            <span className="status-badge aktiv">{t(project.state)}</span>
          </button>
          <ProjectDetailsDialog project={project}
            callApi={environment === "live" ? callApi : undefined} />
        </div>)}
        {projects.length === 0 && <div className="empty-state"><strong>{t("Keine Projekte geliefert")}</strong>
          <p>{t("Prüfe Verbindung, laufendes ELECTRIX und gegebenenfalls den Token.")}</p></div>}
      </article>
      <article className="panel">
        <PanelHeading eyebrow={t("Aktion")} title={t("Projekt in ELECTRIX öffnen")} />
        <p className="panel-copy">{t("Der bestehende Endpoint wird direkt aufgerufen. Das geöffnete Projekt ist anschließend die Quelle für den Materiallisten-Report.")}</p>
        <code className="endpoint-label">POST /api/v1/projects/{selectedId || "{id}"}/open</code>
        <button className="primary full" disabled={!selectedId || busy} onClick={() => open(selectedId)}>{t("Ausgewähltes Projekt öffnen")}</button>
        <div className="response-box"><div><strong>Response</strong></div><pre>{t(response)}</pre></div>
      </article>
    </div>
  </section>;
}


function ApiView({ endpoints, filtered, selected, select, path, setPath, search, setSearch, body, setBody, response, run, busy }: { endpoints: ApiEndpoint[]; filtered: { endpoint: ApiEndpoint; index: number }[]; selected: number; select: (value: number) => void; path: string; setPath: (value: string) => void; search: string; setSearch: (value: string) => void; body: string; setBody: (value: string) => void; response: string; run: () => void; busy: boolean }) { const { t } = useLanguage(); const endpoint = endpoints[selected] ?? plannedEndpoints[0]; return <section className="page-stack"><div className="section-intro"><div><h2>{t("Vollständige API-Konsole")}</h2><p>{t("OpenAPI-Operationen und geplante Parts-Erweiterungen auswählen und ausführen.")}</p></div><span className="direction-badge neutral">{endpoints.filter((item) => item.contract === "Vorhanden").length} {t("vorhanden")} · {endpoints.filter((item) => item.contract === "Geplant").length} {t("geplant")}</span></div><label className="search-field api-search"><span>⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Endpoint, Methode oder Bereich filtern")} /></label><div className="api-layout"><aside className="endpoint-list">{filtered.map(({ endpoint: item, index }) => <button key={`${item.method}-${item.path}-${index}`} className={selected === index ? "active" : ""} onClick={() => select(index)}><span className={`method ${item.method.toLowerCase()}`}>{item.method}</span><div><strong>{item.path}</strong><small>{t(item.tag)} · {t(item.contract)}</small></div></button>)}</aside><article className="api-workbench"><header><div><span className={`method ${endpoint.method.toLowerCase()}`}>{endpoint.method}</span><code>{endpoint.path}</code></div><span className={endpoint.contract === "Vorhanden" ? "contract existing" : "contract planned"}>{t(endpoint.contract)}</span></header><p>{t(endpoint.summary)}</p><label>{t("Request-Pfad inklusive Query-Parameter")}<input value={path} onChange={(event) => setPath(event.target.value)} /></label>{!["GET", "DELETE"].includes(endpoint.method) && path.split("?", 1)[0] !== reportDataPath && <label>Request Body<textarea spellCheck={false} value={body} onChange={(event) => setBody(event.target.value)} /></label>}<button className="primary" onClick={run} disabled={busy}>{busy ? t("Wird ausgeführt …") : t("Request direkt ausführen")}</button><div className="response-box"><div><strong>Response</strong><button onClick={() => navigator.clipboard?.writeText(response)}>{t("Kopieren")}</button></div><pre>{t(response)}</pre></div></article></div></section>; }

function Settings({ environment, setEnvironment, baseUrl, setBaseUrl, tokenName, setTokenName, token, setToken, status, test, logout }: { environment: Environment; setEnvironment: (value: Environment) => void; baseUrl: string; setBaseUrl: (value: string) => void; tokenName: string; setTokenName: (value: string) => void; token: string; setToken: (value: string) => void; status: ConnectionStatus; test: () => void; logout: () => void }) { const { t } = useLanguage(); return <section className="page-stack"><div className="section-intro"><div><h2>{t("Verbindung zur ELECTRIX API")}</h2><p>{t("Die lokale API kann mit dem entsprechenden ELECTRIX INI-Schalter ohne Token verwendet werden. Falls der Ziel-Build eine Anmeldung verlangt, kann optional ein API-Zugriffstoken eingetragen werden.")}</p></div><span className={`login-state ${status}`}>{status === "connected" ? t("Verbunden") : status === "testing" ? t("Wird geprüft …") : status === "error" ? t("Nicht verbunden") : t("Getrennt")}</span></div><div className="settings-grid"><article className="panel"><PanelHeading eyebrow={t("Betriebsart")} title={t("Umgebung")} /><div className="mode-cards"><button className={environment === "mock" ? "active" : ""} onClick={() => setEnvironment("mock")}><span>DEMO</span><strong>{t("Simulation")}</strong><small>{t("Fachliche Antworten inklusive 409 testen.")}</small></button><button className={environment === "live" ? "active" : ""} onClick={() => setEnvironment("live")}><span>LIVE</span><strong>{t("Lokale ELECTRIX API")}</strong><small>{t("Endpoints direkt mit oder ohne Token aufrufen.")}</small></button></div><div className="auth-explainer"><strong>{t("So funktioniert die Verbindung")}</strong><ol><li>{t("Serveradresse der lokalen ELECTRIX API eintragen.")}</li><li>{t("Token leer lassen, wenn der INI-Schalter den tokenlosen Zugriff erlaubt.")}</li><li>{t("Optional einen Token eintragen und „Verbindung prüfen“ ausführen.")}</li></ol></div></article><article className="panel connection-form"><PanelHeading eyebrow={t("Lokale ELECTRIX API")} title={t("Verbinden")} /><label>{t("Serveradresse")}<input value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="http://localhost:10384" /></label><label>{t("Tokenname")} <small>{t("(optional, nur zur Anzeige)")}</small><input value={tokenName} onChange={(event) => setTokenName(event.target.value)} placeholder={t("z. B. ERP Testclient")} /></label><label>{t("API-Zugriffstoken")} <small>(optional)</small><input type="password" value={token} onChange={(event) => setToken(event.target.value)} placeholder={t("Leer lassen für tokenlosen Zugriff")} autoComplete="off" /></label><div className="connection-actions"><button className="primary" onClick={test} disabled={status === "testing"}>{status === "testing" ? t("Verbindung wird geprüft …") : t("Verbindung prüfen")}</button>{token && <button className="secondary" onClick={logout}>{t("Token entfernen")}</button>}</div><p className="security-note">{t("Ist ein Token eingetragen, wird er nur im Sitzungsspeicher dieses Browsers gehalten und als")} <code>Authorization: Bearer …</code> {t("übertragen. Ohne Token wird kein Authorization-Header gesendet. Der lokale Proxy erlaubt ausschließlich localhost, 127.0.0.1 und ::1 mit Pfaden unter /api/v1/.")}</p></article></div></section>; }

function ProfileHome({ profile, go }: { profile: typeof erpProfiles[ProfileId]; go: (view: View) => void }) {
  const { t } = useLanguage();
  return <section className="panel">
    <div className="quick-grid">
      {profile.navigation.filter(item => item.view !== "dashboard").map(item => (
        <button type="button" className="secondary" key={item.view} onClick={() => go(item.view)}>
          <strong>{t(item.label)}</strong>
        </button>
      ))}
    </div>
  </section>;
}

function PanelHeading({ eyebrow, title, tag }: { eyebrow: string; title: string; tag?: string }) { return <div className="panel-heading"><div><p className="eyebrow">{eyebrow}</p><h3>{title}</h3></div>{tag && <span>{tag}</span>}</div>; }
function Quick({ code, title, text, onClick }: { code: string; title: string; text: string; onClick: () => void }) { return <button onClick={onClick}><span>{code}</span><strong>{title}</strong><small>{text}</small></button>; }
