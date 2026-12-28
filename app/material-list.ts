import type { ApiCall, ErpArticle, ImportMode } from "./article-import";

type JsonRecord = Record<string, unknown>;
export type ReportRef = { name: string; structureIdentifier: string };
export type ReportProject = {
  id: string; name: string; number?: string; designation?: string; drawingNumber?: string; customer?: string;
  details?: JsonRecord;
};
export type MaterialReport = ReportRef & { columns: string[]; rows: Record<string, string>[] };

export const reportFields = [
  { key: "position", label: "Position", aliases: ["Laufende Nummer", "Position", "Pos.", "Line Number", "Item Number"] },
  { key: "articleNumber", label: "ELECTRIX-Artikelnummer", aliases: ["Artikelnummer", "Artikel-Nr.", "Artikel", "Part Number", "Article Number", "Article"] },
  { key: "quantity", label: "Menge", aliases: ["Anzahl", "Menge", "Quantity", "Qty"] },
  { key: "unit", label: "Einheit", aliases: ["Einheit", "Unit"] },
  { key: "referenceDesignation", label: "Referenzkennzeichen", aliases: ["BMK mit Strukturkennzeichen", "Referenzkennzeichen", "Reference Designation", "Reference Designator", "BMK"] },
  { key: "aok", label: "AOK", aliases: ["AOK"] },
  { key: "symbolName", label: "Symbolname", aliases: ["Symbolname", "Symbol Name"] },
  { key: "symbolText", label: "Symboltext", aliases: ["Symboltext", "Symbol Text"] },
] as const;
export type ReportMapping = Record<typeof reportFields[number]["key"], string>;

export const reportDataPath = "/api/v1/reports/data";
export const activeProjectPath = "/api/v1/projects/active";
const projectListPath = "/api/v1/projects/list";

function record(value: unknown): JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function property(value: unknown, key: string) {
  const obj = record(value);
  return obj[key] ?? obj[key.charAt(0).toUpperCase() + key.slice(1)];
}

async function request(call: ApiCall, path: string, method = "GET") {
  return responseData(await call(path, method));
}

function responseData(result: Awaited<ReturnType<ApiCall>>) {
  const wrapper = record(result.payload);
  if (result.httpStatus < 200 || result.httpStatus >= 300 || wrapper.ok === false) {
    const data = record(wrapper.data);
    const detail = [property(data, "detail"), property(data, "message"), property(data, "title"), wrapper.error,
      typeof wrapper.data === "string" ? wrapper.data : null].find(value => typeof value === "string" && value);
    throw new Error(`ELECTRIX HTTP ${wrapper.status ?? result.httpStatus}${detail ? " · " + detail : ""}`);
  }
  return wrapper.data;
}

const projectCommandRunning = "ELECTRIX führt gerade einen Befehl aus (HTTP 400). Schließe offene ELECTRIX-Dialoge, zum Beispiel die Artikeldatenbank, oder warte, bis der Befehl beendet ist. Versuche dann erneut, das Projekt zu öffnen.";

function commandRunning(value: unknown) {
  return typeof value === "string" && value.trim().replace(/\.$/, "").toLowerCase() === "a command is currently running";
}

export function projectText(value: unknown, language: string): string {
  if (typeof value === "string") return value.trim();
  const values = property(value, "values");
  const translations = Array.isArray(values) ? values : [];
  const withText = translations.filter(item => {
    const text = property(item, "value");
    return typeof text === "string" && Boolean(text.trim());
  });
  const localized = withText.find(item => property(item, "language") === language.toUpperCase()) ?? withText[0];
  const text = property(localized, "value") ?? property(value, "value") ?? property(value, "default");
  return typeof text === "string" ? text.trim() : "";
}

export async function readActiveProject(call: ApiCall, language: string): Promise<ReportProject | null> {
  const result = await call(activeProjectPath, "GET");
  if ([204, 404].includes(result.httpStatus)) return null;
  const data = responseData(result);
  const id = property(data, "id");
  if (typeof id !== "string" || !id.trim()) return null;
  const number = projectText(property(data, "projectNumber"), language);
  const designation = projectText(property(data, "designation"), language);
  const name = projectText(property(data, "projectName"), language) || designation || number || id;
  const drawingNumber = projectText(property(data, "drawingNumber"), language);
  const customerData = property(data, "customer");
  const customer = projectText(property(customerData, "name"), language) ||
    projectText(property(customerData, "number"), language) || projectText(customerData, language);
  return { id, name, number, designation, drawingNumber, customer, details: record(data) };
}

export async function readProjectDetails(call: ApiCall, projectId: string): Promise<JsonRecord> {
  const data = await request(call, `/api/v1/projects/${encodeURIComponent(projectId)}`);
  if (property(data, "id") !== projectId) throw new Error("Die Projektdaten passen nicht zum ausgewählten Projekt.");
  return record(data);
}

export async function listElectrixProjects(call: ApiCall): Promise<ReportProject[]> {
  const data = await request(call, projectListPath);
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("ELECTRIX hat keine verwertbare Projektliste geliefert.");
  }
  const projects = new Map<string, ReportProject>();
  for (const [name, id] of Object.entries(data)) {
    if (typeof id !== "string" || !id.trim()) throw new Error("ELECTRIX hat keine verwertbare Projektliste geliefert.");
    if (!projects.has(id)) projects.set(id, { id, name: name.trim() || id });
  }
  return [...projects.values()];
}

export async function openElectrixProject(call: ApiCall, language: string, projectId: string): Promise<ReportProject> {
  const active = await readActiveProject(call, language);
  if (active?.id === projectId) return active;

  const opening = await call(`/api/v1/projects/${encodeURIComponent(projectId)}/open`, "POST");
  const openingData = record(opening.payload).data;
  const commandWasRunning = opening.httpStatus === 400 &&
    [openingData, property(openingData, "message"), property(openingData, "detail")].some(commandRunning);
  if (opening.httpStatus === 400 || property(openingData, "state") === "Failed") {
    const nowActive = await readActiveProject(call, language).catch(() => null);
    if (nowActive?.id === projectId) return nowActive;
    if (commandWasRunning) throw new Error(projectCommandRunning);
  }
  let task = responseData(opening);
  const taskId = property(task, "id");
  for (let attempt = 0; ; attempt++) {
    const state = property(task, "state");
    if (state === "Completed") return assertActiveReportProject(call, language, projectId);
    if (state === "Failed") {
      const detail = property(task, "errorMessage");
      throw new Error(typeof detail === "string" && detail ? detail : "Das Projekt konnte nicht in ELECTRIX geöffnet werden.");
    }
    if (state !== "Running" || typeof taskId !== "string" || !taskId) {
      throw new Error("ELECTRIX hat keinen gültigen Status zum Öffnen geliefert.");
    }
    if (attempt === 30) throw new Error("ELECTRIX hat das Öffnen des Projekts noch nicht bestätigt.");
    await new Promise(resolve => setTimeout(resolve, 750));
    task = await request(call, `/api/v1/tasks/${encodeURIComponent(taskId)}`);
  }
}

export async function assertActiveReportProject(call: ApiCall, language: string, projectId: string): Promise<ReportProject> {
  const project = await activeProject(call, language);
  if (project.id !== projectId) throw new Error("Das aktive Projekt hat gewechselt. Bitte die Reportliste neu laden.");
  return project;
}

async function activeProject(call: ApiCall, language: string): Promise<ReportProject> {
  const project = await readActiveProject(call, language);
  if (!project) throw new Error("In ELECTRIX ist kein Projekt geöffnet.");
  return project;
}

function identity(value: unknown): ReportRef | null {
  const name = property(value, "name");
  const structure = property(value, "structureIdentifier");
  if (property(value, "reportType") !== "MaterialList" || typeof name !== "string" || !name.trim() ||
      (structure != null && typeof structure !== "string")) return null;
  return { name, structureIdentifier: structure ?? "" };
}

export function reportKey(report: ReportRef) {
  return JSON.stringify([report.structureIdentifier, report.name]);
}

export async function listMaterialReports(call: ApiCall, language: string) {
  const project = await activeProject(call, language);
  const data = await request(call, `/api/v1/projects/${encodeURIComponent(project.id)}/reports`);
  if (!Array.isArray(data)) throw new Error("ELECTRIX hat keine verwertbare Reportliste geliefert.");
  const reports = new Map<string, ReportRef>();
  const ambiguous = new Set<string>();
  for (const entry of data) {
    const ref = identity(entry);
    if (!ref) continue;
    const key = reportKey(ref);
    if (reports.has(key)) ambiguous.add(key);
    reports.set(key, ref);
  }
  if (ambiguous.size) throw new Error("Materiallisten sind nach Name und Strukturkennzeichen nicht eindeutig.");
  return { project, reports: [...reports.values()] };
}

export async function readMaterialReport(call: ApiCall, language: string, project: ReportProject, report: ReportRef,
  updateLocalReport: boolean): Promise<MaterialReport> {
  await assertActiveReportProject(call, language, project.id);
  const parameters = new URLSearchParams({
    reporttype: "MaterialList", structureidentifier: report.structureIdentifier, name: report.name,
    updatelocalreport: String(updateLocalReport),
  });
  const data = await request(call, `${reportDataPath}?${parameters}`, "POST");
  await assertActiveReportProject(call, language, project.id);
  const ref = identity(data);
  const columns = property(data, "columns");
  const rows = property(data, "rows");
  if (!ref || reportKey(ref) !== reportKey(report) || !Array.isArray(columns) || !columns.length ||
      !columns.every((column): column is string => typeof column === "string" && Boolean(column)) ||
      new Set(columns).size !== columns.length || !Array.isArray(rows) ||
      rows.some(row => columns.some(column => !Object.hasOwn(record(row), column) || typeof row[column] !== "string"))) {
    throw new Error("Die JSON-Antwort passt nicht zum ausgewählten Materiallisten-Report.");
  }
  return { ...ref, columns, rows };
}

export function defaultReportMapping(columns: string[]): ReportMapping {
  return Object.fromEntries(reportFields.map(({ key, aliases }) => [key,
    aliases.map(alias => columns.find(column => column.trim().toLowerCase() === alias.toLowerCase())).find(Boolean) ?? "",
  ])) as ReportMapping;
}

export function mapMaterialRows(report: MaterialReport, mapping: ReportMapping,
  articles: Pick<ErpArticle, "sourceNumber" | "erpNumber">[]) {
  const numbers = new Map(articles.map(article => [article.sourceNumber, article.erpNumber]));
  return report.rows.map(row => {
    const values = Object.fromEntries(reportFields.map(({ key }) =>
      [key, mapping[key] && Object.hasOwn(row, mapping[key]) ? row[mapping[key]] : ""])) as ReportMapping;
    return { ...values, erpNumber: numbers.get(values.articleNumber) ?? "" };
  });
}

type MaterialListImport = {
  mode: ImportMode; server: string; project: ReportProject; report: MaterialReport; mapping: ReportMapping;
  positions: ReturnType<typeof mapMaterialRows>; savedAt: string; comment?: string;
};

type BomVersion = { sequence: number; revision: number; iteration: number };
export type BomStatusEntry = { action: "archived" | "reactivated" | "rejected" | "restored"; at: string; reason?: string };
export type SavedMaterialList = MaterialListImport & {
  id: number; projectId: number; version?: BomVersion; archived?: boolean; rejected?: boolean;
  archiveHistory?: BomStatusEntry[]; rejectionHistory?: BomStatusEntry[];
};
type ErpProject = { id: number; mode: ImportMode; server: string; source: ReportProject };
const initialVersion: BomVersion = { sequence: 1, revision: 1, iteration: 1 };

export function bomVersion(list: SavedMaterialList) {
  return list.version ?? initialVersion;
}

export function currentBomVersion(list: SavedMaterialList, history: SavedMaterialList[]) {
  if (list.archived) return undefined;
  return list.rejected ? history.find(version => !version.rejected) : list;
}

export function materialListServer(mode: ImportMode, address: string) {
  return mode === "live" ? address.trim().replace(/\/+$/, "") : "";
}

export function bomVersionLabel(list: SavedMaterialList, profileId: string) {
  const { revision, iteration } = bomVersion(list);
  let letters = "";
  for (let number = revision; number > 0; number = Math.floor((number - 1) / 26)) {
    letters = String.fromCharCode(65 + (number - 1) % 26) + letters;
  }
  return profileId === "vault" && iteration === 1 ? letters : `${letters}.${iteration}`;
}

export function erpProjectNumber(id: number) {
  return "PRJ-" + String(id).padStart(6, "0");
}

export function erpBomNumber(id: number) {
  return "BOM-" + String(id).padStart(6, "0");
}

function openLists() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("erp-electrix-material-lists", 3);
    request.onupgradeneeded = event => {
      const db = request.result;
      const history = db.createObjectStore("bomHistory", { keyPath: ["id", "version.sequence"] });
      history.createIndex("bom", "id");
      if (event.oldVersion >= 2) return;
      const projects = db.createObjectStore("projects", { keyPath: "id", autoIncrement: true });
      projects.createIndex("source", ["mode", "server", "source.id"], { unique: true });
      projects.createIndex("environment", ["mode", "server"]);
      const lists = db.createObjectStore("erpLists", { keyPath: "id", autoIncrement: true });
      lists.createIndex("source", ["projectId", "report.structureIdentifier", "report.name"], { unique: true });
      lists.createIndex("environment", ["mode", "server"]);

      if (event.oldVersion !== 1) return;
      const legacy = request.transaction!.objectStore("lists").getAll();
      legacy.onsuccess = () => {
        const byProject = new Map<string, MaterialListImport[]>();
        const records = (legacy.result as MaterialListImport[]).sort((a, b) => a.savedAt.localeCompare(b.savedAt));
        for (const list of records) {
          const key = JSON.stringify([list.mode, list.server, list.project.id]);
          const group = byProject.get(key) ?? [];
          group.push(list);
          byProject.set(key, group);
        }
        for (const group of byProject.values()) {
          const { mode, server, project } = group[group.length - 1];
          const created = projects.add({ mode, server, source: project });
          created.onsuccess = () => {
            for (const list of group) lists.add({ ...list, projectId: created.result });
          };
        }
        db.deleteObjectStore("lists");
      };
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(new Error("Der lokale Stücklistenspeicher konnte nicht geöffnet werden."));
    request.onblocked = () => reject(new Error("Bitte weitere offene Instanzen des ERP-Mockups schließen."));
  });
}

export async function readSavedLists(mode: ImportMode, server: string): Promise<SavedMaterialList[]> {
  const db = await openLists();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(["erpLists", "projects"]);
      const lists = transaction.objectStore("erpLists").index("environment").getAll([mode, server]);
      const projects = transaction.objectStore("projects").index("environment").getAll([mode, server]);
      transaction.oncomplete = () => {
        const byId = new Map((projects.result as ErpProject[]).map(project => [project.id, project.source]));
        resolve((lists.result as SavedMaterialList[]).map(list => ({ ...list, project: byId.get(list.projectId) ?? list.project }))
          .sort((a, b) => b.savedAt.localeCompare(a.savedAt)));
      };
      transaction.onabort = () => reject(new Error("Gespeicherte Stücklisten konnten nicht gelesen werden."));
    });
  } finally { db.close(); }
}

export async function clearSavedProjectData(includeProjects: boolean): Promise<void> {
  const db = await openLists();
  try {
    await new Promise<void>((resolve, reject) => {
      const stores = includeProjects ? ["erpLists", "projects", "bomHistory"] : ["erpLists", "bomHistory"];
      const transaction = db.transaction(stores, "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(new Error(includeProjects
        ? "Die lokalen Projekte und Stücklisten konnten nicht gelöscht werden."
        : "Die lokalen Projektstücklisten und ihre Historie konnten nicht gelöscht werden."));
      for (const store of stores) transaction.objectStore(store).clear();
    });
  } finally { db.close(); }
}

export async function readBomHistory(id: number): Promise<SavedMaterialList[]> {
  const db = await openLists();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction("bomHistory").objectStore("bomHistory").index("bom").getAll(id);
      request.onsuccess = () => resolve((request.result as SavedMaterialList[]).reverse());
      request.onerror = () => reject(new Error("Die Stücklistenhistorie konnte nicht geladen werden."));
    });
  } finally { db.close(); }
}

export async function setBomStatus(id: number, change: { archived: boolean; reason?: string } |
  { sequence: number; rejected: boolean; reason?: string }) {
  const db = await openLists();
  try {
    return await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(["erpLists", "bomHistory"], "readwrite");
      const lists = transaction.objectStore("erpLists");
      const history = transaction.objectStore("bomHistory");
      let error = "Der Stücklistenstatus konnte nicht gespeichert werden.";
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(new Error(error));

      const reason = change.reason?.trim().slice(0, 500) || undefined;
      function entry(action: BomStatusEntry["action"]): BomStatusEntry {
        return { action, at: new Date().toISOString(), reason };
      }

      function updateVersion(store: IDBObjectStore, list: SavedMaterialList, rejected: boolean) {
        if (Boolean(list.rejected) === rejected) return;
        store.put({ ...list, rejected, rejectionHistory: [...(list.rejectionHistory ?? []), entry(rejected ? "rejected" : "restored")] });
      }

      const latest = lists.get(id);
      latest.onsuccess = () => {
        const list = latest.result as SavedMaterialList | undefined;
        if (!list) {
          error = "Die Stückliste wurde nicht gefunden.";
          transaction.abort();
          return;
        }
        if ("archived" in change) {
          if (Boolean(list.archived) === change.archived) return;
          lists.put({ ...list, archived: change.archived,
            archiveHistory: [...(list.archiveHistory ?? []), entry(change.archived ? "archived" : "reactivated")] });
        } else if (bomVersion(list).sequence === change.sequence) updateVersion(lists, list, change.rejected);
        else {
          const previous = history.get([id, change.sequence]);
          previous.onsuccess = () => {
            if (previous.result) updateVersion(history, previous.result as SavedMaterialList, change.rejected);
            else {
              error = "Der Stücklistenstand wurde nicht gefunden.";
              transaction.abort();
            }
          };
        }
      };
    });
  } finally { db.close(); }
}

function putWithErpId(store: IDBObjectStore, entry: object, id: number | undefined, onSaved: (id: number) => void) {
  function write(nextId: number) {
    const request = store.put({ ...entry, id: nextId });
    request.onsuccess = () => onSaved(nextId);
  }
  if (id !== undefined) { write(id); return; }
  const latest = store.openKeyCursor(null, "prev");
  latest.onsuccess = () => write(latest.result ? Number(latest.result.primaryKey) + 1 : 1);
}

export async function saveMaterialList(list: MaterialListImport, increment: "revision" | "iteration"): Promise<SavedMaterialList> {
  const db = await openLists();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(["projects", "erpLists", "bomHistory"], "readwrite");
      const projects = transaction.objectStore("projects");
      const lists = transaction.objectStore("erpLists");
      const history = transaction.objectStore("bomHistory");
      const project = { mode: list.mode, server: list.server, source: list.project };
      let saved: SavedMaterialList;
      let error = "Die Stückliste konnte nicht gespeichert werden.";
      transaction.oncomplete = () => resolve(saved);
      transaction.onabort = () => reject(new Error(error));

      const existingProject = projects.index("source").getKey([project.mode, project.server, project.source.id]);
      existingProject.onsuccess = () => {
        const id = existingProject.result as number | undefined;
        putWithErpId(projects, project, id, projectId => {
          const existingList = lists.index("source").get([projectId, list.report.structureIdentifier, list.report.name]);
          existingList.onsuccess = () => {
            const previous = existingList.result as SavedMaterialList | undefined;
            if (previous?.archived) {
              error = "Die Stückliste ist archiviert. Reaktiviere sie vor einem erneuten Import.";
              transaction.abort();
              return;
            }
            let version = initialVersion;
            if (previous) {
              const prior = bomVersion(previous);
              history.add({ ...previous, version: prior, archiveHistory: undefined });
              version = {
                sequence: prior.sequence + 1,
                revision: prior.revision + (increment === "revision" ? 1 : 0),
                iteration: increment === "revision" ? 1 : prior.iteration + 1,
              };
            }
            const entry = { ...list, projectId, version, archiveHistory: previous?.archiveHistory };
            putWithErpId(lists, entry, previous?.id, listId => { saved = { ...entry, id: listId }; });
          };
        });
      };
    });
  } finally { db.close(); }
}
