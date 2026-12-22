"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { readErpArticles, type ApiCall, type ErpArticle, type ImportMode } from "./article-import";
import type { ErpProfile } from "./erp-profiles";
import { useLanguage } from "./i18n";
import { bomItems } from "./mock-data";
import ProjectDetailsDialog from "./ProjectDetailsDialog";
import ResponseNotice from "./ResponseNotice";
import {
  activeProjectPath, assertActiveReportProject, bomVersion, bomVersionLabel, currentBomVersion, defaultReportMapping, erpBomNumber, erpProjectNumber,
  listElectrixProjects, listMaterialReports, mapMaterialRows, materialListServer, openElectrixProject, readBomHistory,
  readActiveProject, readMaterialReport, readSavedLists, reportDataPath,
  reportFields, reportKey, saveMaterialList, setBomStatus, type BomStatusEntry, type MaterialReport, type ReportMapping, type ReportProject,
  type ReportRef, type SavedMaterialList,
} from "./material-list";
import "./article-import.css";

const demoProject = { id: "demo", name: "Demo" };
const demoRef = { name: "Materialliste", structureIdentifier: "" };
const demoColumns = ["Laufende Nummer", "Artikel", "Anzahl", "Einheit", "Bezeichnung"];
const demoReport: MaterialReport = {
  ...demoRef,
  columns: demoColumns,
  rows: bomItems.map(item => ({
    "Laufende Nummer": item.position, Artikel: item.partNumber, Anzahl: String(item.quantity),
    Einheit: item.unit, Bezeichnung: item.description,
  })),
};

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Materialliste konnte nicht geladen werden.";
}

export default function MaterialList({ mode, address, callApi, onLive, demoArticles, workspace, profileId }: {
  mode: ImportMode; address: string; callApi: ApiCall; onLive: () => void;
  profileId: string;
  demoArticles: Pick<ErpArticle, "sourceNumber" | "erpNumber">[];
  workspace?: ErpProfile;
}) {
  const { language, t } = useLanguage();
  const reportSelectionName = useId();
  const statusHeadingId = useId();
  const statusDialog = useRef<HTMLDialogElement>(null);
  const [project, setProject] = useState<ReportProject | null>(null);
  const [activeElectrixProject, setActiveElectrixProject] = useState<ReportProject | null>(null);
  const [activeProjectError, setActiveProjectError] = useState("");
  const [activeProjectLoading, setActiveProjectLoading] = useState(mode === "live");
  const activeRequest = useRef(0);
  const [electrixProjects, setElectrixProjects] = useState<ReportProject[] | null>(null);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const [projectSearch, setProjectSearch] = useState("");
  const [reports, setReports] = useState<ReportRef[]>([]);
  const [reportsLoaded, setReportsLoaded] = useState(false);
  const [selected, setSelected] = useState("");
  const [report, setReport] = useState<MaterialReport | null>(null);
  const [comment, setComment] = useState("");
  const [updateLocalReport, setUpdateLocalReport] = useState(true);
  const [mapping, setMapping] = useState<ReportMapping>(() => defaultReportMapping([]));
  const [articles, setArticles] = useState<ErpArticle[]>([]);
  const [savedLists, setSavedLists] = useState<SavedMaterialList[]>([]);
  const [savedPreview, setSavedPreview] = useState<SavedMaterialList | null>(null);
  const [history, setHistory] = useState<SavedMaterialList[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [statusTarget, setStatusTarget] = useState<"list" | "version">("list");
  const [statusReason, setStatusReason] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [importing, setImporting] = useState(false);
  const [listsLoaded, setListsLoaded] = useState(false);
  const [listsError, setListsError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [limit, setLimit] = useState(25);
  const server = materialListServer(mode, address);
  const hasWorkspace = Boolean(workspace);
  const activeElectrixProjectId = activeElectrixProject?.id;

  useEffect(() => {
    if (!hasWorkspace || mode !== "live") return;
    let active = true;
    function refreshActiveProject() {
      const request = ++activeRequest.current;
      setActiveProjectLoading(true);
      setActiveProjectError("");
      readActiveProject(callApi, language).then(data => {
        if (active && request === activeRequest.current) setActiveElectrixProject(data);
      }).catch(reason => {
        if (!active || request !== activeRequest.current) return;
        setActiveElectrixProject(null);
        setActiveProjectError(errorText(reason));
      }).finally(() => {
        if (active && request === activeRequest.current) setActiveProjectLoading(false);
      });
    }
    refreshActiveProject();
    window.addEventListener("focus", refreshActiveProject);
    return () => {
      active = false;
      window.removeEventListener("focus", refreshActiveProject);
    };
  }, [callApi, hasWorkspace, language, mode]);

  useEffect(() => {
    let active = true;
    readSavedLists(mode, server).then(lists => {
      if (active) setSavedLists(lists);
    }).catch(reason => {
      if (active) setListsError(errorText(reason));
    }).finally(() => {
      if (active) setListsLoaded(true);
    });
    return () => { active = false; };
  }, [mode, server]);

  useEffect(() => {
    if (!savedPreview) return;
    let active = true;
    readBomHistory(savedPreview.id).then(result => {
      if (active) {
        setHistory(result);
        setHistoryLoaded(true);
      }
    })
      .catch(reason => { if (active) setHistoryError(errorText(reason)); });
    return () => { active = false; };
  }, [savedPreview]);

  const versionLabel = profileId === "vault" ? "Revision" : "Version";
  const increment = profileId === "vault" ? "revision" : "iteration";
  const versions = savedPreview ? [savedPreview, ...history] : [];
  const currentVersion = savedPreview && currentBomVersion(savedPreview, history);
  const savedVersion = versions.find(item => bomVersion(item).sequence === selectedVersion) ?? currentVersion ?? savedPreview;
  const addStatusReason = statusTarget === "list" ? !savedPreview?.archived : !savedVersion?.rejected;
  const statusPrompt = statusTarget === "list"
    ? addStatusReason ? "Stückliste archivieren? Alle Stände bleiben erhalten." : "Stückliste wieder aktivieren?"
    : addStatusReason ? "Diesen Stand verwerfen? Er bleibt im Verlauf sichtbar." : "Diesen Stand wiederherstellen?";
  const statusAction = statusTarget === "list"
    ? addStatusReason ? "Stückliste archivieren" : "Stückliste wieder aktivieren"
    : addStatusReason ? "Stand verwerfen" : "Stand wiederherstellen";
  const positions = useMemo(() => report
    ? mapMaterialRows(report, mapping, [...demoArticles, ...articles]) : [], [report, mapping, demoArticles, articles]);
  const selectedRef = reports.find(ref => reportKey(ref) === selected);
  const displayedReport = savedVersion?.report ?? report;
  const displayedMapping = savedVersion?.mapping ?? mapping;
  const displayedPositions = savedVersion?.positions ?? positions;
  const withoutNumber = displayedPositions.filter(row => !row.articleNumber.trim()).length;
  const unmatched = displayedPositions.filter(row => row.articleNumber.trim() && !row.erpNumber).length;
  const projects = new Map<number, ReportProject>();
  for (const list of savedLists) {
    if (!projects.has(list.projectId)) projects.set(list.projectId, list.project);
  }
  const displayedLists = savedLists.filter(list =>
    (showArchived || !list.archived) && (!projectFilter || String(list.projectId) === projectFilter));
  const projectTerm = projectSearch.trim().toLocaleLowerCase(language);
  const matchingProjects = electrixProjects?.filter(item => item.name.toLocaleLowerCase(language).includes(projectTerm));
  const matchedProject = project && savedLists.find(list => list.project.id === project.id);
  const matchedReport = matchedProject && selectedRef && savedLists.find(list =>
    list.projectId === matchedProject.projectId && reportKey(list.report) === reportKey(selectedRef));
  const erpNumberLabel = workspace
    ? language === "en" && workspace.itemNumberEnglish ? workspace.itemNumberEnglish : t(workspace.itemNumber)
    : t("ERP-Teilenummer");

  function resetResult() {
    setReport(null);
    setSavedPreview(null);
    setSelectedVersion(null);
    setHistory([]);
    setHistoryLoaded(false);
    setHistoryError("");
    setError("");
    setMessage("");
    setLimit(25);
  }

  function resetReportSource() {
    resetResult();
    setComment("");
    setProject(null);
    setReports([]);
    setReportsLoaded(false);
    setSelected("");
  }

  function showActiveProject(active: ReportProject | null) {
    activeRequest.current++;
    setActiveProjectLoading(false);
    setActiveProjectError("");
    setActiveElectrixProject(active);
  }

  async function loadElectrixProjects() {
    setImporting(true);
    setProjectPickerOpen(true);
    setProjectSearch("");
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const [available, active] = await Promise.all([listElectrixProjects(callApi), readActiveProject(callApi, language)]);
      setElectrixProjects(available);
      showActiveProject(active);
      if (project?.id !== active?.id) {
        resetReportSource();
        setProject(active);
      }
    }
    catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  async function openProject(projectId: string) {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const opened = await openElectrixProject(callApi, language, projectId);
      resetReportSource();
      setProject(opened);
      showActiveProject(opened);
      setProjectPickerOpen(false);
      setMessage("Projekt in ELECTRIX geöffnet. Die Reports können jetzt geladen werden.");
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  async function loadReports() {
    setImporting(true);
    resetReportSource();
    setBusy(true);
    try {
      const source = mode === "mock" ? { project: demoProject, reports: [demoRef] } : await listMaterialReports(callApi, language);
      setProject(source.project);
      showActiveProject(source.project);
      setReports(source.reports);
      setReportsLoaded(true);
      setProjectPickerOpen(false);
      if (source.reports.length === 1) setSelected(reportKey(source.reports[0]));
      if (source.reports.length) setMessage(source.reports.length === 1 ? "Eine Materialliste gefunden." : "{count} Materiallisten gefunden.");
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  async function loadReport() {
    if (!project || !selectedRef) return;
    resetResult();
    setBusy(true);
    const updateInElectrix = mode === "live" && updateLocalReport;
    try {
      const loaded = mode === "mock" ? demoReport : await readMaterialReport(callApi, language, project, selectedRef, updateInElectrix);
      const existing = await readErpArticles(mode);
      const previous = savedLists.find(list => list.project.id === project.id && reportKey(list.report) === reportKey(loaded));
      const defaults = defaultReportMapping(loaded.columns);
      for (const { key } of reportFields) {
        const previousColumn = previous?.mapping[key];
        if (previousColumn === "" || (previousColumn && loaded.columns.includes(previousColumn))) defaults[key] = previousColumn;
      }
      setArticles(existing);
      setMapping(defaults);
      setReport(loaded);
      setMessage(updateInElectrix ? "Materialliste geladen und Report in ELECTRIX aktualisiert." : "Materialliste geladen. Die Vorschau ist verfügbar.");
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  async function save() {
    if (!project || !report || matchedReport?.archived || !mapping.articleNumber || !mapping.quantity || !positions.some(row => row.articleNumber.trim())) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const currentProject = mode === "live" ? await assertActiveReportProject(callApi, language, project.id) : project;
      const list = await saveMaterialList({
        mode, server, project: currentProject, report, mapping, positions,
        savedAt: new Date().toISOString(), comment: comment.trim() || undefined,
      }, increment);
      setSavedLists(current => [list, ...current.filter(item => item.id !== list.id).map(item =>
        item.projectId === list.projectId ? { ...item, project: list.project } : item)]);
      if (workspace) {
        setProjectFilter(String(list.projectId));
        setImporting(false);
      }
      setHistory([]);
      setHistoryLoaded(false);
      setHistoryError("");
      setSelectedVersion(null);
      setReport(null);
      setSavedPreview(list);
      setComment("");
      setMessage("Stückliste im lokalen ERP-Bestand gespeichert.");
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  function confirmStatus(target: "list" | "version") {
    setStatusTarget(target);
    setStatusReason("");
    statusDialog.current?.showModal();
  }

  async function changeStatus() {
    if (!savedPreview || !savedVersion) return;
    const target = statusTarget;
    const archived = !savedPreview.archived;
    const rejected = !savedVersion.rejected;
    const reason = addStatusReason ? statusReason : undefined;
    statusDialog.current?.close();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const sequence = bomVersion(savedVersion).sequence;
      await setBomStatus(savedPreview.id, target === "list" ? { archived, reason } : { sequence, rejected, reason });
      const lists = await readSavedLists(mode, server);
      setSavedLists(lists);
      setHistory([]);
      setHistoryLoaded(false);
      setHistoryError("");
      setSavedPreview(target === "list" && archived && !showArchived ? null : lists.find(list => list.id === savedPreview.id) ?? null);
      setSelectedVersion(target === "version" && !rejected ? sequence : null);
      setMessage(target === "list" ? archived ? "Stückliste archiviert." : "Stückliste wieder aktiviert."
        : rejected ? "Stand verworfen." : "Stand wiederhergestellt.");
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  const archiveFilter = <label className="material-archive-filter">
    <input type="checkbox" checked={showArchived} disabled={busy} onChange={event => {
      setShowArchived(event.target.checked);
      if (!event.target.checked && savedPreview?.archived) resetResult();
    }} />
    {t("Archivierte Stücklisten anzeigen")}
  </label>;

  return <section className="page-stack article-import">
    <dialog ref={statusDialog} className="project-details-dialog material-status-dialog" aria-labelledby={statusHeadingId}>
      <form className="project-details-body" onSubmit={event => {
        event.preventDefault();
        void changeStatus();
      }}>
        <h3 id={statusHeadingId}>{t(statusAction)}</h3>
        <p>{t(statusPrompt)}</p>
        {addStatusReason && <label>{t("Grund (optional)")}
          <textarea value={statusReason} rows={3} maxLength={500} onChange={event => setStatusReason(event.target.value)} />
        </label>}
        <div className="import-controls">
          <button type="button" className="secondary" onClick={() => statusDialog.current?.close()}>{t("Abbrechen")}</button>
          <button type="submit" className="primary" disabled={busy}>{t(statusAction)}</button>
        </div>
      </form>
    </dialog>
    {workspace && <article className="panel import-section">
      {mode === "live" && <div className="material-active-project">
        <div role="status">
          <strong>{t("Aktuell geöffnetes ELECTRIX-Projekt")}</strong>
          {activeElectrixProject ? <p>{activeElectrixProject.name}
            {activeElectrixProject.number && activeElectrixProject.number !== activeElectrixProject.name && ` · ${activeElectrixProject.number}`}
          </p> : activeProjectLoading
            ? <p>{t("Projektdaten werden geladen …")}</p>
            : <p>{t(activeProjectError || "In ELECTRIX ist kein Projekt geöffnet.")}</p>}
        </div>
        {activeElectrixProject && <ProjectDetailsDialog key={activeElectrixProject.id} project={activeElectrixProject} callApi={callApi} />}
      </div>}
      <div className="import-controls">
        <button type="button" className="primary" disabled={busy} onClick={loadReports}>
          {t(mode === "live" ? "Aus ELECTRIX importieren" : "Demo-Stückliste importieren")}
        </button>
        {mode === "live" && <button type="button" className="secondary" disabled={busy} onClick={loadElectrixProjects}>
          {t("ELECTRIX-Projekte laden")}
        </button>}
        {mode === "mock" && <button type="button" className="secondary" disabled={busy} onClick={onLive}>
          {t("Zum geöffneten ELECTRIX-Projekt")}
        </button>}
        {!!projects.size && <label>{t("Projektfilter")}<select value={projectFilter} disabled={busy} onChange={event => {
          setProjectFilter(event.target.value);
          if (savedPreview && event.target.value && String(savedPreview.projectId) !== event.target.value) resetResult();
        }}>
          <option value="">{t("Alle Projekte")}</option>
          {[...projects].map(([id, item]) => <option key={id} value={id}>{projectLabel(id, item)}</option>)}
        </select></label>}
        {!!savedLists.length && archiveFilter}
      </div>
      {listsError && <p role="alert">{t(listsError)}</p>}
      {listsLoaded && !listsError && !savedLists.length && <p>{t("Für diese Umgebung sind noch keine Projektstücklisten gespeichert.")}</p>}
      {!!displayedLists.length && <SavedLists lists={displayedLists} busy={busy} selected={savedPreview} profileId={profileId} versionLabel={versionLabel} onSelect={list => {
        resetResult();
        setImporting(false);
        setSavedPreview(list);
      }} />}
    </article>}
    {(!workspace || importing) && <article className="panel import-section">
      <h2>{t("Materialliste aus dem geöffneten Projekt")}</h2>
      {workspace && electrixProjects && <details open={projectPickerOpen} onToggle={event => {
        setProjectPickerOpen(event.currentTarget.open);
      }}>
        <summary>{t("Verfügbare ELECTRIX-Projekte")}</summary>
        <div className="page-stack">
          <label className="import-search">{t("ELECTRIX-Projekte suchen")}
            <input type="search" value={projectSearch} onChange={event => setProjectSearch(event.target.value)} />
          </label>
          {!!matchingProjects?.length && <div className="import-table-scroll"><table>
            <thead><tr><th scope="col">{t("Projektname")}</th><th scope="col">{t("Aktionen")}</th></tr></thead>
            <tbody>{matchingProjects.map(item => <tr key={item.id}>
              <th scope="row">{item.name}{item.id === activeElectrixProjectId && <>
                {" "}<span className="status-badge aktiv">{t("In ELECTRIX geöffnet")}</span>
              </>}</th>
              <td><div className="import-controls">
                <ProjectDetailsDialog project={item} callApi={callApi} />
                <button type="button" className="secondary" disabled={busy}
                  aria-label={t(item.id === activeElectrixProjectId ? "{project} für den Import verwenden" : "{project} in ELECTRIX öffnen", { project: item.name })}
                  onClick={() => openProject(item.id)}>
                  {t(item.id === activeElectrixProjectId ? "Für Import verwenden" : "Projekt öffnen")}
                </button>
              </div></td>
            </tr>)}</tbody>
          </table></div>}
          {!matchingProjects?.length && <p>{t("Keine passenden ELECTRIX-Projekte gefunden.")}</p>}
        </div>
      </details>}
      <div className="import-controls">
        <button type="button" className="secondary" disabled={busy} onClick={loadReports}>
          {t(workspace && reportsLoaded ? "Projekt und Reports neu laden" : mode === "mock" ? "Demo-Report auswählen" : "Reports des geöffneten Projekts laden")}
        </button>
        {!workspace && mode === "mock" && <button type="button" className="secondary" disabled={busy} onClick={onLive}>
          {t("Zum geöffneten ELECTRIX-Projekt")}
        </button>}
        {workspace && <button type="button" className="secondary" disabled={busy} onClick={() => {
          resetReportSource();
          setImporting(false);
        }}>{t("Abbrechen")}</button>}
      </div>
      {project && <ProjectDetails project={project} projectId={matchedProject?.projectId} listId={matchedReport?.id}
        callApi={mode === "live" ? callApi : undefined} pending />}
      {project && reportsLoaded && !reports.length && <p>{t("Im geöffneten Projekt wurde keine Materialliste gefunden.")}</p>}
      {!!reports.length && <>
        <div className="import-table-scroll"><table>
          <caption>{t("Verfügbare Materiallisten")}</caption>
          <thead><tr>
            <th scope="col">{t("Materiallisten-Report")}</th>
            <th scope="col">{t("Strukturkennzeichen")}</th>
          </tr></thead>
          <tbody>{reports.map(item => {
            const key = reportKey(item);
            const structure = item.structureIdentifier || t("Hauptprojekt");
            return <tr key={key} className={selected === key ? "material-report-selected" : undefined}>
              <th scope="row"><label className="material-report-option">
                <input type="radio" name={reportSelectionName} checked={selected === key} disabled={busy}
                  aria-label={`${item.name} · ${structure}`} onChange={() => {
                    setSelected(key);
                    resetResult();
                    setComment("");
                  }} />
                {item.name}
              </label></th>
              <td>{item.structureIdentifier ? <code>{item.structureIdentifier}</code> : structure}</td>
            </tr>;
          })}</tbody>
        </table></div>
        <div className="import-controls">
          <button type="button" className="primary" disabled={busy || !selectedRef} onClick={loadReport}>
            {t("Materialliste als JSON laden")}
          </button>
          {mode === "live" && <label className="material-report-update">
            <input type="checkbox" checked={updateLocalReport} disabled={busy || !selectedRef}
              onChange={event => setUpdateLocalReport(event.currentTarget.checked)} />
            {t("Report in ELECTRIX aktualisieren")}
          </label>}
          <label className="material-import-comment">{t("Importkommentar (optional)")}
            <input type="text" value={comment} disabled={busy || !selectedRef} maxLength={500}
              onChange={event => setComment(event.target.value)} />
          </label>
        </div>
      </>}
      {!workspace && mode === "live" && <p><code>GET {activeProjectPath}</code> · <code>POST {reportDataPath}</code></p>}
    </article>}
    {busy && <p role="status">{t("Vorgang läuft …")}</p>}
    {(error || (!workspace && listsError)) && <ResponseNotice tone="error" text={t(error || listsError)}
      onDismiss={() => { setError(""); setListsError(""); }} />}
    {message && <ResponseNotice tone="success" text={t(message, { count: reports.length })} onDismiss={() => setMessage("")} />}
    {displayedReport && <article className="panel import-section">
      <h3>{t(savedPreview ? "Gespeicherte Stückliste" : "ERP-Stückliste · Vorschau")} · {displayedReport.name}</h3>
      <p>{t("Strukturkennzeichen")} <strong>{displayedReport.structureIdentifier || t("Hauptprojekt")}</strong></p>
      {savedVersion && savedPreview && <>
        <ProjectDetails project={savedVersion.project} projectId={savedVersion.projectId} listId={savedVersion.id}
          callApi={mode === "live" ? callApi : undefined} />
        <div className="import-controls">
          <label>{t(profileId === "vault" ? "Revisionsverlauf" : "Versionsverlauf")}
            <select value={bomVersion(savedVersion).sequence} disabled={busy || !historyLoaded} onChange={event => {
              setSelectedVersion(Number(event.target.value));
              setLimit(25);
            }}>
              {versions.map(item => <option key={bomVersion(item).sequence} value={bomVersion(item).sequence}>
                {bomVersionLabel(item, profileId)} · {item.rejected ? t("Verworfen") : item === currentVersion ? t("Aktueller Stand") : new Date(item.savedAt).toLocaleString(language)}
                {item.comment && " · " + item.comment}
              </option>)}
            </select>
          </label>
          <p>{new Date(savedVersion.savedAt).toLocaleString(language)}</p>
        </div>
        <div className="import-controls">
          <button type="button" className="secondary" disabled={busy} onClick={() => confirmStatus("version")}>
            {t(savedVersion.rejected ? "Stand wiederherstellen" : "Stand verwerfen")}
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => confirmStatus("list")}>
            {t(savedPreview.archived ? "Stückliste wieder aktivieren" : "Stückliste archivieren")}
          </button>
        </div>
        {savedPreview.archived && <p className="import-warning">{t("Archiviert")}</p>}
        {savedVersion.rejected && <p className="import-warning">{t("Verworfen")}</p>}
        {historyLoaded && !savedPreview.archived && !currentVersion && <p>{t("Für diese Stückliste gibt es keinen aktiven Stand.")}</p>}
        {savedVersion.comment && <p><strong>{t("Importkommentar")}</strong> {savedVersion.comment}</p>}
        <StatusHistory title="Stücklistenstatus · Verlauf" entries={savedPreview.archiveHistory} />
        <StatusHistory title="Status dieses Stands · Verlauf" entries={savedVersion.rejectionHistory} />
        {historyError && <p role="alert">{t(historyError)}</p>}
      </>}
      <p>{t("{count} Reportzeilen", { count: displayedPositions.length })}</p>
      {withoutNumber > 0 && <p className="import-warning">{t("{count} Zeilen ohne ELECTRIX-Artikelnummer.", { count: withoutNumber })}</p>}
      {unmatched > 0 && <p className="import-warning">{t("{count} Zeilen ohne Zuordnung zum ERP-Artikelstamm.", { count: unmatched })}</p>}
      {!savedPreview && <details>
        <summary>{t("Reportspalten zuordnen")}</summary>
        <div className="import-controls">{reportFields.map(({ key, label }) => <label key={key}>{t(label)}
          <select value={mapping[key]} disabled={busy} onChange={event => {
            setMapping(current => ({ ...current, [key]: event.target.value }));
            setMessage("");
          }}>
            <option value="">{t("Nicht zugeordnet")}</option>
            {displayedReport.columns.map(column => <option key={column} value={column}>{column}</option>)}
          </select>
        </label>)}</div>
      </details>}
      <div className="import-table-scroll"><table>
        <thead><tr>{reportFields.filter(field => displayedMapping[field.key]).map(field =>
          <th key={field.key} scope="col">{t(field.label)}</th>)}<th scope="col">{erpNumberLabel}</th></tr></thead>
        <tbody>{displayedPositions.slice(0, limit).map((row, index) => <tr key={index}>
          {reportFields.filter(field => displayedMapping[field.key]).map(field => <td key={field.key}>{row[field.key] || "–"}</td>)}
          <td>{row.erpNumber || "–"}</td>
        </tr>)}</tbody>
      </table></div>
      <details>
        <summary>{t("Originalspalten aus ELECTRIX")}</summary>
        <div className="import-table-scroll"><table>
          <thead><tr>{displayedReport.columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
          <tbody>{displayedReport.rows.slice(0, limit).map((row, index) => <tr key={index}>
            {displayedReport.columns.map(column => <td key={column}>{row[column]}</td>)}
          </tr>)}</tbody>
        </table></div>
      </details>
      {displayedPositions.length > limit && <button type="button" className="secondary" onClick={() => setLimit(value => value + 25)}>{t("Weitere Zeilen anzeigen")}</button>}
      {!savedPreview && <>
        {matchedReport?.archived && <p className="import-warning">{t("Die Stückliste ist archiviert. Reaktiviere sie vor einem erneuten Import.")}</p>}
        <p>{t(matchedReport
          ? increment === "revision" ? "Die Übernahme legt eine neue Revision an. Frühere Stände bleiben im Revisionsverlauf verfügbar."
            : "Die Übernahme legt eine neue Iteration an. Frühere Stände bleiben im Versionsverlauf verfügbar."
          : "Die Übernahme speichert Originalzeilen und Zuordnungen im lokalen ERP-Bestand.")}</p>
        <button type="button" className="primary" disabled={busy || Boolean(message) || matchedReport?.archived || !mapping.articleNumber || !mapping.quantity || !positions.some(row => row.articleNumber.trim())} onClick={save}>
          {t(matchedReport ? increment === "revision" ? "Als neue Revision übernehmen" : "Als neue Iteration übernehmen" : "Als ERP-Stückliste übernehmen")}
        </button>
      </>}
    </article>}
    {!workspace && !!savedLists.length && <article className="panel import-section">
      <h3>{t("Gespeicherte ERP-Stücklisten")}</h3>
      {archiveFilter}
      <div className="import-controls">{displayedLists.map(list =>
        <button type="button" className="secondary" key={list.id} disabled={busy}
          onClick={() => { resetResult(); setSavedPreview(list); }}>
          {erpBomNumber(list.id)} · {bomVersionLabel(list, profileId)} · {projectLabel(list.projectId, list.project)} · {list.report.name}
          {list.report.structureIdentifier && " · " + list.report.structureIdentifier}
          {list.archived ? " · " + t("Archiviert") : list.rejected ? " · " + t("Letzter Import verworfen") : ""}
        </button>
      )}</div>
    </article>}
  </section>;
}

const statusLabels: Record<BomStatusEntry["action"], string> = {
  archived: "Archiviert", reactivated: "Wieder aktiviert", rejected: "Verworfen", restored: "Wiederhergestellt",
};

function StatusHistory({ title, entries }: { title: string; entries?: BomStatusEntry[] }) {
  const { t, language } = useLanguage();
  if (!entries?.length) return null;
  return <details className="material-status-history">
    <summary>{t(title)}</summary>
    <ul>{entries.slice().reverse().map(({ action, at, reason }, index) => <li key={index}>
      <strong>{t(statusLabels[action])}</strong> · <time dateTime={at}>{new Date(at).toLocaleString(language)}</time>
      {reason && <p>{reason}</p>}
    </li>)}</ul>
  </details>;
}

function projectLabel(projectId: number, project: ReportProject) {
  return `${erpProjectNumber(projectId)} · ${project.name}`;
}

function ProjectDetails({ project, projectId, listId, callApi, pending = false }: {
  project: ReportProject; projectId?: number; listId?: number; callApi?: ApiCall; pending?: boolean;
}) {
  const { t } = useLanguage();
  const fields: [string, string | undefined][] = [
    ["ERP-Projektnummer", projectId === undefined ? (pending ? t("Wird beim Import vergeben") : undefined) : erpProjectNumber(projectId)],
    ["ERP-Stücklistennummer", listId === undefined ? (pending ? t("Wird beim Import vergeben") : undefined) : erpBomNumber(listId)],
    ["Projektname", project.name],
    ["ELECTRIX-Projektnummer", project.number],
    ["Projektbezeichnung", project.designation],
    ["Zeichnungsnummer", project.drawingNumber],
    ["Kunde", project.customer],
    ["ELECTRIX-Projekt-ID", project.id],
  ];
  return <div className="project-summary-details">
    <dl className="import-values">{fields.filter(([, value]) => value).map(([label, value]) =>
      <div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl>
    <ProjectDetailsDialog key={project.id} project={project} callApi={callApi} saved={!pending} />
  </div>;
}

function SavedLists({ lists, busy, selected, onSelect, profileId, versionLabel }: {
  lists: SavedMaterialList[]; busy: boolean; selected: SavedMaterialList | null; onSelect: (list: SavedMaterialList) => void;
  profileId: string; versionLabel: string;
}) {
  const { t } = useLanguage();
  return <div className="import-table-scroll"><table>
    <thead><tr>
      <th scope="col">{t("Projekt")}</th>
      <th scope="col">{t("ERP-Stücklistennummer")}</th>
      <th scope="col">{t(versionLabel)}</th>
      <th scope="col">{t("Materiallisten-Report")}</th>
      <th scope="col">{t("Strukturkennzeichen")}</th>
      <th scope="col">{t("Positionen")}</th>
    </tr></thead>
    <tbody>{lists.map(list => <tr key={list.id}>
      <td>{projectLabel(list.projectId, list.project)}</td>
      <th scope="row"><button type="button" className="import-record" disabled={busy} aria-pressed={selected?.id === list.id} onClick={() => onSelect(list)}>
        {erpBomNumber(list.id)}
      </button></th>
      <td>{bomVersionLabel(list, profileId)}{list.archived ? " · " + t("Archiviert") : list.rejected ? " · " + t("Letzter Import verworfen") : ""}</td>
      <td>{list.report.name}</td>
      <td>{list.report.structureIdentifier || t("Hauptprojekt")}</td>
      <td>{list.positions.length}</td>
    </tr>)}</tbody>
  </table></div>;
}
