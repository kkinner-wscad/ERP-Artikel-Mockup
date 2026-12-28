import { erpNumberKey, formatErpNumber, importNumberStart, readErpNumber } from "./erp-number";
import { categoryNameFields, electrixCategoryName, isCategoryNameField } from "./electrix-categories";
import partDatabaseSpec from "../public/wscad-part-database.openapi.json";

export const databasePath = "/api/v1/part-database";
const batchSize = 500;

type JsonObject = Record<string, unknown>;
export type ImportValue = string | number | boolean | null;
export type ImportMode = "mock" | "live";
export type ApiCall = (path: string, method?: string, body?: unknown) => Promise<{
  httpStatus: number;
  payload: unknown;
}>;
export type SourceField = { key: string; label: string };
export type SourceDatabase = { name: string; databaseType: string; isAvailable: true };
type Source = { database: SourceDatabase; fields: SourceField[]; userFields?: unknown };
export type Mapping = Record<string, string>;
export type SourceDetails = Record<string, Record<string, ImportValue>[]>;
export type SourceArticle = {
  sourceNumber: string;
  values: Record<string, ImportValue>;
  source: SourceDatabase;
  sourceDetails?: SourceDetails;
  sourceMapping?: Mapping;
  electrixTarget?: SourceDatabase;
  demoElectrix?: Record<string, unknown>;
};
export type ErpArticle = SourceArticle & { erpNumber: string };
// Keep the existing primary key so an upgrade preserves earlier imports and their source numbers.
type StoredArticle = Omit<ErpArticle, "sourceNumber"> & { number: string };
export type ImportCandidate = { article: SourceArticle; requestedErpNumber?: string; issue?: string; warnings?: string[] };
export type ImportRow = ImportCandidate & {
  status: "new" | "existing" | "conflict" | "invalid";
  erpNumber?: string;
  numberConflict?: { text: string; params?: Record<string, string> };
  differences: { field: string; current: ImportValue | undefined; incoming: ImportValue }[];
  detailChanges?: string[];
  additionalValues?: Record<string, ImportValue>;
};
export type FieldSupplement = { key: string; allowSqliteCopy: boolean };

export const targetFields = [
  { key: "typeName", label: "Typbezeichnung" },
  { key: "description", label: "Bezeichnung" },
  { key: "longDescription", label: "Beschreibung" },
  { key: "manufacturer", label: "Hersteller" },
  { key: "orderNumber", label: "Bestellnummer" },
  { key: "listPrice", label: "Listenpreis" },
  { key: "currency", label: "Währung" },
  { key: "note", label: "ERP-Notiz" },
] as const;

export type TargetFieldKey = "erpNumber" | "sourceNumber" | typeof targetFields[number]["key"];
export type TargetFieldNames = Partial<Record<TargetFieldKey, string>>;
export type CustomTargetField = { key: `custom-field:${string}`; name: string };

export function isCustomTargetKey(key: string): key is CustomTargetField["key"] {
  return key.startsWith("custom-field:");
}

export function isCompatibleField(target: string, field: SourceField) {
  return target !== "listPrice" || field.key === "artPrice" || field.key === "pricing.price" || field.key.startsWith("user:") ||
    field.key.startsWith("attribute:") || field.key.startsWith("custom:");
}

export const defaultMapping: Mapping = {
  typeName: "typeName", description: "description1", manufacturer: "manufacturerName",
  orderNumber: "orderNumber", listPrice: "pricing.price", currency: "pricing.currency",
};

export const articleMappingStoragePrefix = "erp-electrix-import-mapping:";

export function mappingStorageKey(mode: ImportMode, address: string, database: SourceDatabase) {
  return articleMappingStoragePrefix + JSON.stringify([
    mode, mode === "live" ? address : "", database.databaseType, database.name,
  ]);
}

export function savedArticleMapping(mode: ImportMode, address: string, database: SourceDatabase): Mapping | undefined {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(mappingStorageKey(mode, address, database)) ?? "null");
    if (saved && typeof saved === "object" && !Array.isArray(saved)) {
      return Object.fromEntries(Object.entries(saved).filter(([, value]) => typeof value === "string"));
    }
  } catch { /* The defaults remain available. */ }
}

const staticFields: SourceField[] = [
  { key: "number", label: "ELECTRIX-Artikelnummer" },
  { key: "typeName", label: "Typbezeichnung" },
  { key: "description1", label: "Bezeichnung 1" },
  { key: "description2", label: "Bezeichnung 2" },
  { key: "orderNumber", label: "Bestellnummer" },
  { key: "manufacturerName", label: "Herstellername (über manufacturerId)" },
  { key: "manufacturerId", label: "Hersteller-ID in der Quelldatenbank" },
  { key: "categoryId", label: "Kategorie-ID" },
  { key: "subCategoryId", label: "Unterkategorie-ID" },
  ...categoryNameFields,
  { key: "series", label: "Serie" },
  { key: "deliveryStatus", label: "Lieferstatus" },
  { key: "pricing.price", label: "Preis" },
  { key: "pricing.currency", label: "Währung" },
  { key: "electrical.actuationVoltage", label: "Betätigungsspannung" },
  { key: "electrical.voltageMin", label: "Minimale Spannung" },
  { key: "electrical.voltageMax", label: "Maximale Spannung" },
  { key: "electrical.voltageOut", label: "Ausgangsspannung" },
  { key: "electrical.voltageType", label: "Spannungsart" },
  { key: "electrical.currentMin", label: "Minimaler Strom" },
  { key: "electrical.currentMax", label: "Maximaler Strom" },
  { key: "electrical.contactResistance", label: "Kontaktwiderstand" },
  { key: "environment.ambientTempMin", label: "Minimale Umgebungstemperatur" },
  { key: "environment.ambientTempMax", label: "Maximale Umgebungstemperatur" },
  { key: "mechanical.weight", label: "Gewicht" },
  { key: "mechanical.outerDiameter", label: "Außendurchmesser" },
  { key: "cabinet.height", label: "Höhe" },
  { key: "cabinet.width", label: "Breite" },
  { key: "cabinet.length", label: "Länge" },
];

type ArticleSchema = { type: string; properties?: Record<string, object> };
const schemas: Record<string, ArticleSchema> = partDatabaseSpec.components.schemas;

function apiSourceFields(schema: ArticleSchema, prefix = ""): SourceField[] {
  return Object.entries(schema.properties ?? {}).flatMap(([property, definition]) => {
    const key = prefix + property[0].toLowerCase() + property.slice(1);
    if (key === "vendorId") return [];
    const ref = "$ref" in definition && typeof definition.$ref === "string" ? definition.$ref : "";
    const nested = ref && schemas[ref.split("/").at(-1) ?? ""];
    return [{ key, label: key }, ...(nested ? apiSourceFields(nested, key + ".") : [])];
  });
}

const apiFields = [...new Map([...apiSourceFields(schemas.PartData), ...staticFields]
  .map(field => [field.key, field])).values()];

function object(value: unknown): JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as JsonObject : {};
}

async function request(call: ApiCall, route = "", method = "GET", body?: unknown) {
  const { httpStatus, payload } = await call(databasePath + route, method, body);
  const wrapped = object(payload);
  const data = object(wrapped.data);
  if (httpStatus < 200 || httpStatus >= 300) {
    const detail = data.detail ?? data.title ?? wrapped.error;
    if (httpStatus === 404 && !data.code) {
      throw new Error("Die neue Artikeldatenbank-API ist in diesem ELECTRIX-Build unter " +
        databasePath + route.split("?")[0] + " nicht erreichbar (HTTP 404).");
    }
    throw new Error("ELECTRIX HTTP " + httpStatus +
      (typeof data.code === "string" ? " · " + data.code : "") +
      (typeof detail === "string" ? " · " + detail : ""));
  }
  return data;
}

export async function readDatabase(call: ApiCall): Promise<SourceDatabase> {
  const data = await request(call);
  if (data.isAvailable === false) throw new Error("Die gemeldete ELECTRIX-Artikeldatenbank ist nicht verfügbar.");
  if (data.isAvailable !== true || typeof data.name !== "string" || !data.name ||
      typeof data.databaseType !== "string" || !data.databaseType) {
    throw new Error("ELECTRIX hat keine eindeutig benannte Artikeldatenbank gemeldet.");
  }
  return { name: data.name, databaseType: data.databaseType, isAvailable: true };
}

export async function assertSource(call: ApiCall, source: SourceDatabase,
  message = "Die aktive Artikeldatenbank hat gewechselt. Bitte die Quelle erneut laden und die Vorschau neu erstellen.") {
  const current = await readDatabase(call);
  if (current.name !== source.name || current.databaseType !== source.databaseType) {
    throw new Error(message);
  }
}

export async function loadSource(call: ApiCall): Promise<Source> {
  const database = await readDatabase(call);
  const structure = await request(call, "/parts/structure");
  if (!Array.isArray(structure.userFields) || !Array.isArray(structure.attributes) ||
      !Array.isArray(structure.unavailableProperties)) {
    throw new Error("Die API hat keine verwertbare Artikelstruktur geliefert.");
  }
  await assertSource(call, database);
  const unavailable = new Set(structure.unavailableProperties.filter((key): key is string => typeof key === "string")
    .map(key => key.toLowerCase()));
  const fields = apiFields.filter(({ key }) =>
    !unavailable.has(key.toLowerCase()) && !unavailable.has(key.split(".")[0].toLowerCase()) &&
    (!isCategoryNameField(key) || (!unavailable.has("categoryid") &&
      (key !== "subCategoryName" || !unavailable.has("subcategoryid")))) &&
    (key !== "manufacturerName" || !unavailable.has("manufacturerid")));
  for (const entry of structure.userFields) {
    const { name } = object(entry);
    if (typeof name === "string" && name) fields.push({ key: "user:" + name, label: "Benutzerfeld · " + name });
  }
  for (const entry of structure.attributes) {
    const { id, name } = object(entry);
    if (typeof name !== "string" || !name || typeof id !== "number") continue;
    fields.push({ key: id === -1 ? "custom:" + name : "attribute:" + id, label: "Attribut · " + name });
  }
  return { database, fields: Array.from(new Map(fields.map(field => [field.key, field])).values()), userFields: structure.userFields };
}

async function readPages(call: ApiCall, route: string, signal?: AbortSignal) {
  const items: unknown[] = [];
  let totalCount = 0;
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page++) {
    signal?.throwIfAborted();
    const data = await request(call, route + "?pageNumber=" + page + "&pageSize=" + batchSize);
    const count = data.totalCount;
    const pages = data.totalPages;
    if (!Array.isArray(data.items) || typeof count !== "number" || !Number.isSafeInteger(count) ||
        count < 0 || typeof pages !== "number" || pages !== Math.ceil(count / batchSize) ||
        data.items.length !== Math.max(0, Math.min(batchSize, count - (page - 1) * batchSize))) {
      throw new Error("ELECTRIX hat eine unvollständige oder ungültige Bestandsliste geliefert.");
    }
    if (page === 1) {
      totalCount = count;
      totalPages = pages;
    } else if (count !== totalCount || pages !== totalPages) {
      throw new Error("Der Bestand hat sich während des Lesens geändert. Bitte die Vorschau neu erstellen.");
    }
    for (const item of data.items) items.push(item);
  }
  return items;
}

function readValue(part: JsonObject, key: string, manufacturers: Map<number, string>, language: "de" | "en") {
  if (isCategoryNameField(key)) return electrixCategoryName(key, part.categoryId, part.subCategoryId, language);
  let value: unknown;
  if (key === "manufacturerName") {
    const id = part.manufacturerId;
    if (typeof id === "number" && manufacturers.has(id)) return manufacturers.get(id)!;
    if (id == null) return null;
    throw new Error("Hersteller-ID " + String(id) + " konnte in der Quelldatenbank nicht aufgelöst werden.");
  }
  if (key.startsWith("user:")) {
    value = Object.getOwnPropertyDescriptor(object(part.userFields), key.slice(5))?.value;
  } else if (key.startsWith("attribute:") || key.startsWith("custom:")) {
    const attributes = Array.isArray(part.attributes) ? part.attributes.map(object) : [];
    value = (key.startsWith("attribute:")
      ? attributes.find(attribute => attribute.id === Number(key.slice(10)))
      : attributes.find(attribute => attribute.id === -1 && attribute.name === key.slice(7)))?.value;
  } else {
    value = key.split(".").reduce<unknown>((current, segment) => {
      if (!Array.isArray(current)) return object(current)[segment];
      if (current.length <= 1) return object(current[0])[segment];
      return current.map(row => object(row)[segment] ?? null);
    }, part);
  }
  return value;
}

function importValue(value: unknown, key: string): ImportValue {
  if (value == null) return null;
  if (typeof value === "string" || typeof value === "boolean" ||
      (typeof value === "number" && Number.isFinite(value))) return value;
  if (typeof value === "object") return JSON.stringify(value);
  throw new Error("Der Wert des Feldes " + key + " hat einen unerwarteten Datentyp.");
}

async function readArticleNumbers(call: ApiCall, signal?: AbortSignal) {
  const numbers = await readPages(call, "/parts", signal);
  if (!numbers.every((item): item is string => typeof item === "string" && Boolean(item.trim())) ||
      new Set(numbers).size !== numbers.length) {
    throw new Error("Die Artikelliste enthält leere oder doppelte Artikelnummern.");
  }
  return numbers;
}

async function readArticleDetails(call: ApiCall, numbers: string[]) {
  const result = await request(call, "/parts/details", "POST", { numbers });
  if (!Array.isArray(result.parts) || !Array.isArray(result.notFound)) {
    throw new Error("ELECTRIX hat ein unerwartetes Format für Artikeldetails geliefert.");
  }
  const found = new Map(result.parts.map(part => [object(part).number, object(part)] as const));
  const missing = new Set(result.notFound);
  const requested = new Set<unknown>(numbers);
  if (found.size !== result.parts.length ||
      [...found.keys(), ...missing].some(number => !requested.has(number)) ||
      numbers.some(number => found.has(number) === missing.has(number))) {
    throw new Error("Die Artikeldetails lassen sich nicht eindeutig der Anfrage zuordnen.");
  }
  return found;
}

export async function readManufacturerArticles(call: ApiCall, source: SourceDatabase, manufacturerId: number,
  progress: (done: number, total: number) => void, signal: AbortSignal, sourceChanged: string) {
  await assertSource(call, source, sourceChanged);
  const numbers = await readArticleNumbers(call, signal);
  const matches: { number: string; description: string }[] = [];
  for (let offset = 0; offset < numbers.length; offset += batchSize) {
    signal.throwIfAborted();
    progress(offset, numbers.length);
    await assertSource(call, source, sourceChanged);
    signal.throwIfAborted();
    const batch = numbers.slice(offset, offset + batchSize);
    const found = await readArticleDetails(call, batch);
    for (const number of batch) {
      const part = found.get(number);
      if (!part || (part.manufacturerId !== null && !Number.isInteger(part.manufacturerId))) {
        throw new Error("ELECTRIX hat keine vollständigen Angaben zur Herstellerzuordnung geliefert.");
      }
      if (part.manufacturerId !== manufacturerId) continue;
      const description = part.description1 || part.typeName;
      matches.push({ number, description: typeof description === "string" ? description : "" });
    }
  }
  signal.throwIfAborted();
  await assertSource(call, source, sourceChanged);
  return matches;
}

export async function readInventory(call: ApiCall, source: SourceDatabase, mapping: Mapping,
  progress: (message: string, params?: Record<string, number>) => void, language: "de" | "en" = "de",
  selectedNumbers?: ReadonlySet<string>) {
  await assertSource(call, source);
  progress("Artikelnummern werden geladen …");
  const numbers = await readArticleNumbers(call);
  const items = selectedNumbers ? numbers.filter(number => selectedNumbers.has(number)) : numbers;

  const manufacturers = new Map<number, string>();
  const { erpNumber: numberField, ...sourceMapping } = mapping;
  const mappedFields = Object.entries(sourceMapping).filter(([, key]) => key);
  if (items.length && Object.values(mapping).includes("manufacturerName")) {
    progress("Hersteller werden geladen …");
    for (const entry of await readPages(call, "/manufacturers")) {
      const row = object(entry);
      if (typeof row.id === "number" && typeof row.name === "string") manufacturers.set(row.id, row.name);
    }
  }

  const rows: ImportCandidate[] = [];
  for (let offset = 0; offset < items.length; offset += batchSize) {
    const numbers = items.slice(offset, offset + batchSize);
    progress("Artikeldetails werden geladen ({done} / {total}) …", { done: offset, total: items.length });
    await assertSource(call, source);
    const found = await readArticleDetails(call, numbers);
    for (const number of numbers) {
      const article: SourceArticle = { sourceNumber: number, values: {}, source, sourceMapping };
      const part = found.get(number);
      let requestedErpNumber: string | undefined;
      try {
        if (!part) throw new Error("ELECTRIX hat zu dieser Nummer keine Artikeldetails geliefert.");
        if (numberField) requestedErpNumber = readErpNumber(readValue(part, numberField, manufacturers, language));
        for (const [target, key] of mappedFields) {
          const value = importValue(readValue(part, key, manufacturers, language), key);
          if (target === "listPrice" && value !== null && typeof value !== "number") {
            throw new Error("Der zugeordnete Wert für Listenpreis ist keine Zahl.");
          }
          article.values[target] = value;
        }
        rows.push({ article, requestedErpNumber });
      } catch (error) {
        rows.push({ article, requestedErpNumber, issue: error instanceof Error ? error.message : "Artikel konnte nicht zugeordnet werden." });
      }
    }
  }
  await assertSource(call, source);
  return rows;
}

export function isUnlinkedSqliteCopy(article: Pick<ErpArticle, "source" | "sourceDetails" | "electrixTarget">, source: SourceDatabase) {
  if (article.electrixTarget || !article.sourceDetails?.article || article.source.databaseType !== source.databaseType) return false;
  const fileName = (name: string) => name.split(/[\\/]/).at(-1)?.toLowerCase();
  return !sameSource(article.source, source) && fileName(article.source.name) === fileName(source.name);
}

export function canSupplementArticle(article: Pick<ErpArticle, "source" | "sourceDetails" | "electrixTarget">,
  source: SourceDatabase, supplement?: FieldSupplement) {
  if (!supplement) return sameSource(article.source, source);
  if (article.electrixTarget) return sameSource(article.electrixTarget, source);
  return sameSource(article.source, source) || (supplement.allowSqliteCopy && isUnlinkedSqliteCopy(article, source));
}

export function needsAdditionalValue(values: ErpArticle["values"], key: string, supplement?: FieldSupplement) {
  return !Object.hasOwn(values, key) || (supplement?.key === key && (values[key] === null || values[key] === ""));
}

export function previewImport(inventory: ImportCandidate[], existing: ErpArticle[], supplement?: FieldSupplement,
  reservedNumbers: readonly string[] = []): ImportRow[] {
  const stored = new Map(existing.map(article => [article.sourceNumber, article]));
  const storedNumbers = new Map(existing.map(article => [erpNumberKey(article.erpNumber), article.sourceNumber]));
  const reserved = new Set(reservedNumbers.map(erpNumberKey));
  const sourceCounts = new Map<string, number>();
  for (const { requestedErpNumber } of inventory) {
    if (!requestedErpNumber) continue;
    const key = erpNumberKey(requestedErpNumber);
    sourceCounts.set(key, (sourceCounts.get(key) ?? 0) + 1);
  }
  return inventory.map(({ article, requestedErpNumber, issue, warnings }) => {
    const candidate = { article, requestedErpNumber, issue, warnings };
    const previous = stored.get(article.sourceNumber);
    if (requestedErpNumber) {
      const key = erpNumberKey(requestedErpNumber);
      const owner = storedNumbers.get(key);
      const conflict = { ...candidate, erpNumber: requestedErpNumber, differences: [], status: "conflict" as const };
      if ((sourceCounts.get(key) ?? 0) > 1) return {
        ...conflict, numberConflict: { text: "Diese ERP-Nummer kommt in der Quelle mehrfach vor." },
      };
      if (owner !== undefined && owner !== article.sourceNumber) return {
        ...conflict, numberConflict: { text: "Diese ERP-Nummer gehört bereits zum ELECTRIX-Artikel {number}.", params: { number: owner } },
      };
      if (!previous && reserved.has(key)) return {
        ...conflict, numberConflict: { text: "Diese ERP-Nummer ist im ERP-Bestand bereits vergeben." },
      };
      if (previous && erpNumberKey(previous.erpNumber) !== key) return {
        ...conflict, numberConflict: { text: "Dieser Artikel hat bereits die feste ERP-Nummer {number}.", params: { number: previous.erpNumber } },
      };
    }
    if (issue) return { ...candidate, erpNumber: requestedErpNumber, differences: [], status: "invalid" };
    if (!previous) return { ...candidate, erpNumber: requestedErpNumber, differences: [], status: "new" };
    const canAddFields = canSupplementArticle(previous, article.source, supplement);
    const valuesToAdd = Object.entries(article.values).filter(([field, value]) =>
      canAddFields && (supplement ? field === supplement.key : isCustomTargetKey(field)) &&
      needsAdditionalValue(previous.values, field, supplement) && value !== null && value !== "");
    const additionalValues = Object.fromEntries(valuesToAdd);
    const differences = Object.entries(article.values).filter(([field, value]) =>
      !Object.hasOwn(additionalValues, field) && previous.values[field] !== value &&
      !(isCustomTargetKey(field) && !Object.hasOwn(previous.values, field) && (value === null || value === "")))
      .map(([field, incoming]) => ({ field, current: previous.values[field], incoming }));
    const detailChanges = Object.entries(article.sourceDetails ?? {}).filter(([section, records]) =>
      detailSignature(records) !== detailSignature(previous.sourceDetails?.[section] ?? [])).map(([section]) => section);
    return { ...candidate, erpNumber: previous.erpNumber, differences, detailChanges, additionalValues,
      status: differences.length || detailChanges.length ? "conflict" : "existing" };
  });
}

function sameSource(first: SourceDatabase, second: SourceDatabase) {
  return first.name === second.name && first.databaseType === second.databaseType;
}

function detailSignature(records: Record<string, ImportValue>[]) {
  return JSON.stringify(records.map(record =>
    JSON.stringify(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)))).sort());
}

function fromStorage({ number, ...article }: StoredArticle): ErpArticle {
  return { ...article, sourceNumber: number };
}

function openStore() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("erp-electrix-article-master", 3);
    request.onupgradeneeded = ({ oldVersion }) => {
      request.result.createObjectStore("preferences");
      if (oldVersion >= 2) return;
      for (const mode of ["mock", "live"]) {
        const store = oldVersion === 0
          ? request.result.createObjectStore(mode, { keyPath: "number" })
          : request.transaction!.objectStore(mode);
        store.createIndex("erpNumber", "erpNumber", { unique: true });
        if (oldVersion === 0) continue;

        let next = importNumberStart;
        const scan = store.openCursor();
        scan.onsuccess = () => {
          const cursor = scan.result;
          if (!cursor) return;
          cursor.update({ ...cursor.value, erpNumber: formatErpNumber(next++) });
          cursor.continue();
        };
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(new Error("Der lokale ERP-Testbestand konnte nicht geöffnet werden."));
    request.onblocked = () => reject(new Error("Bitte weitere offene Instanzen des ERP-Mockups schließen."));
  });
}

export async function wereDemoArticlesCleared(): Promise<boolean> {
  const db = await openStore();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction("preferences").objectStore("preferences").get("demoArticlesCleared");
      request.onsuccess = () => resolve(request.result === true);
      request.onerror = () => reject(new Error("Der Status der Demo-Artikeldaten konnte nicht gelesen werden."));
    });
  } finally { db.close(); }
}

export async function clearDemoArticleData(): Promise<void> {
  await clearArticleData(false);
}

export async function clearAllArticleData(): Promise<void> {
  await clearArticleData(true);
}

async function clearArticleData(includeLive: boolean): Promise<void> {
  const db = await openStore();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(includeLive ? ["mock", "live", "preferences"] : ["mock", "preferences"], "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(new Error(includeLive
        ? "Der ERP-Artikelbestand konnte nicht geleert werden." : "Die Demo-Artikeldaten konnten nicht gelöscht werden."));
      transaction.objectStore("mock").clear();
      if (includeLive) transaction.objectStore("live").clear();
      transaction.objectStore("preferences").put(true, "demoArticlesCleared");
    });
  } finally { db.close(); }
}

export async function clearStoredArticleMappings(): Promise<void> {
  const db = await openStore();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(["mock", "live"], "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(new Error("Die Zuordnungen gespeicherter Artikel konnten nicht entfernt werden."));
      for (const mode of ["mock", "live"]) {
        const scan = transaction.objectStore(mode).openCursor();
        scan.onsuccess = () => {
          const cursor = scan.result;
          if (!cursor) return;
          if (Object.hasOwn(cursor.value, "sourceMapping")) {
            const article: StoredArticle = cursor.value;
            delete article.sourceMapping;
            cursor.update(article);
          }
          cursor.continue();
        };
      }
    });
  } finally { db.close(); }
}

export async function readErpArticles(mode: ImportMode): Promise<ErpArticle[]> {
  const db = await openStore();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(mode).objectStore(mode).getAll();
      request.onsuccess = () => resolve((request.result as StoredArticle[]).map(fromStorage)
        .sort((a, b) => a.erpNumber.localeCompare(b.erpNumber)));
      request.onerror = () => reject(new Error("Der lokale ERP-Testbestand konnte nicht gelesen werden."));
    });
  } finally { db.close(); }
}

export async function saveNewArticles(mode: ImportMode, articles: (SourceArticle & { requestedErpNumber?: string })[],
  { reservedNumbers = [], unavailableForAllocation = [] }: {
    reservedNumbers?: readonly string[];
    unavailableForAllocation?: readonly string[];
  } = {}) {
  const db = await openStore();
  try {
    return await new Promise<ErpArticle[]>((resolve, reject) => {
      const transaction = db.transaction(mode, "readwrite");
      const saved: ErpArticle[] = [];
      let allocationError: unknown;
      transaction.oncomplete = () => resolve(saved);
      transaction.onabort = () => reject(allocationError ?? new Error(transaction.error?.name === "ConstraintError"
        ? "Der ERP-Bestand wurde zwischenzeitlich geändert. Bitte die Vorschau neu erstellen."
        : "Der Import konnte nicht im lokalen ERP-Testbestand gespeichert werden."));
      const store = transaction.objectStore(mode);
      const used = new Set(reservedNumbers.map(erpNumberKey));
      const scan = store.index("erpNumber").openKeyCursor();
      scan.onsuccess = () => {
        const cursor = scan.result;
        if (cursor) {
          used.add(erpNumberKey(String(cursor.key)));
          cursor.continue();
          return;
        }
        try {
          for (const { requestedErpNumber } of articles) {
            if (!requestedErpNumber) continue;
            const key = erpNumberKey(requestedErpNumber);
            if (used.has(key)) throw new Error("Der ERP-Bestand wurde zwischenzeitlich geändert. Bitte die Vorschau neu erstellen.");
            used.add(key);
          }
          for (const number of unavailableForAllocation) used.add(erpNumberKey(number));
          let next = importNumberStart;
          function allocate() {
            while (used.has(String(next))) next++;
            return formatErpNumber(next++);
          }
          for (const { sourceNumber, requestedErpNumber, ...article } of articles) {
            const erpNumber = requestedErpNumber ?? allocate();
            store.add({ ...article, erpNumber, number: sourceNumber } satisfies StoredArticle);
            saved.push({ ...article, erpNumber, sourceNumber });
          }
        } catch (error) {
          allocationError = error;
          transaction.abort();
        }
      };
    });
  } finally { db.close(); }
}

export async function saveArticleChanges(mode: ImportMode, article: ErpArticle, values: ErpArticle["values"], mapping: Mapping,
  electrixTarget?: SourceDatabase, demoElectrix?: ErpArticle["demoElectrix"], demoNumber = article.sourceNumber) {
  const db = await openStore();
  try {
    return await new Promise<ErpArticle>((resolve, reject) => {
      const transaction = db.transaction(mode, "readwrite");
      const store = transaction.objectStore(mode);
      const request = store.get(article.sourceNumber);
      let updated: ErpArticle | undefined;
      let changeError: Error | undefined;
      transaction.oncomplete = () => {
        if (updated) resolve(updated);
        else reject(new Error("Der Artikel hat sich im lokalen ERP-Bestand geändert. Bitte öffne ihn erneut."));
      };
      transaction.onabort = () => reject(changeError ?? new Error("Der Artikel konnte im lokalen ERP-Bestand nicht gespeichert werden."));
      request.onsuccess = () => {
        const stored = request.result as StoredArticle | undefined;
        if (stored && (stored.erpNumber !== article.erpNumber || !sameSource(stored.source, article.source))) return;
        if (!stored && (mode !== "mock" || Number(article.erpNumber) >= importNumberStart)) return;
        const current = stored ? fromStorage(stored) : article;
        const sourceNumber = mode === "mock" ? demoNumber : current.sourceNumber;
        const save = () => {
          updated = { ...current, sourceNumber, values: { ...current.values, ...values },
            sourceMapping: { ...current.sourceMapping, ...mapping }, electrixTarget: electrixTarget ?? current.electrixTarget,
            demoElectrix: demoElectrix ?? current.demoElectrix };
          const { sourceNumber: number, ...saved } = updated;
          store.put({ ...saved, number } satisfies StoredArticle);
        };
        if (sourceNumber === current.sourceNumber) { save(); return; }
        const numbers = store.getAllKeys();
        numbers.onsuccess = () => {
          if (numbers.result.some(key => key !== current.sourceNumber && typeof key === "string" &&
            key.toLowerCase() === sourceNumber.toLowerCase())) {
            changeError = new Error("Die Artikelnummer ist bereits vorhanden.");
            transaction.abort();
            return;
          }
          if (stored) store.delete(current.sourceNumber);
          save();
        };
      };
    });
  } finally { db.close(); }
}

export async function fillAdditionalFields(mode: ImportMode, rows: ImportRow[], supplement?: FieldSupplement) {
  const db = await openStore();
  try {
    return await new Promise<number>((resolve, reject) => {
      const transaction = db.transaction(mode, "readwrite");
      const store = transaction.objectStore(mode);
      let updated = 0;
      transaction.oncomplete = () => resolve(updated);
      transaction.onabort = () => reject(new Error("Die zusätzlichen ERP-Felder konnten nicht gespeichert werden."));
      for (const row of rows) {
        const request = store.get(row.article.sourceNumber);
        request.onsuccess = () => {
          const article = request.result as StoredArticle | undefined;
          if (!article || article.erpNumber !== row.erpNumber || !canSupplementArticle(article, row.article.source, supplement)) return;
          const missing = Object.entries(row.additionalValues ?? {}).filter(([key]) =>
            (!supplement || key === supplement.key) && needsAdditionalValue(article.values, key, supplement));
          if (!missing.length) return;
          const mappings = Object.fromEntries(missing.flatMap(([key]) =>
            row.article.sourceMapping?.[key] ? [[key, row.article.sourceMapping[key]]] : []));
          const electrixTarget = supplement?.allowSqliteCopy && isUnlinkedSqliteCopy(article, row.article.source)
            ? row.article.source : article.electrixTarget;
          store.put({ ...article, values: { ...article.values, ...Object.fromEntries(missing) }, electrixTarget,
            sourceMapping: { ...article.sourceMapping, ...mappings } });
          updated++;
        };
      }
    });
  } finally { db.close(); }
}

