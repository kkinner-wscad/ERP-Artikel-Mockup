import spec from "../public/wscad-part-database.openapi.json";
import { databasePath, defaultMapping, savedArticleMapping, type ApiCall, type ErpArticle, type ImportMode, type ImportValue, type Mapping } from "./article-import";
import { sqliteMapping } from "./sqlite-article-import";
import { isCategoryNameField } from "./electrix-categories";

type FieldType = "string" | "number" | "integer" | "boolean" | "array" | "object";
type SchemaField = { type?: string; $ref?: string; items?: SchemaField };
const schemas: Record<string, { properties?: Record<string, SchemaField> }> = spec.components.schemas as Record<string, { properties?: Record<string, SchemaField> }>;

const sqliteWritePaths: Record<string, string> = {
  displayName: "description1", artBEZEICHNUNG1: "description1", artBEZEICHNUNG2: "description2", artTypeName: "typeName",
  artNumberOrder: "orderNumber", artPrice: "pricing.price", artCurrency: "pricing.currency",
  artLaborCost: "pricing.laborCost", artDiscount: "pricing.discount", artInstallationTime: "pricing.installationTime",
  artComment: "user:artComment", artCategory: "categoryId", artSubCategory: "subCategoryId",
  artSeries: "series", artWeight: "mechanical.weight", artOuterDiameter: "mechanical.outerDiameter", artRevision: "revision",
  artManufacturer: "manufacturerId", artWSCADModule: "wscadModule", artSymbolSelection: "symbolSelection",
  artBETAETIGUNGSSPANNUNG: "electrical.actuationVoltage", artVoltageType: "electrical.voltageType",
  artVoltageMin: "electrical.voltageMin", artVoltageMax: "electrical.voltageMax", artVoltageOut: "electrical.voltageOut",
  artCurrentMin: "electrical.currentMin", artCurrentMax: "electrical.currentMax",
  artAmbientTempMin: "environment.ambientTempMin", artAmbientTempMax: "environment.ambientTempMax",
  artIsCombiArticle: "isCombination", artKamm: "comb", artBauform: "constructionForm",
  artChecked: "checkState", artDeliveryStatus: "deliveryStatus", artHLK: "baInfo",
  artStatus: "status", artActionFlag: "actionFlag", artSubstitution: "substitution", artRevisionSubstitution: "revisionSubstitution",
  artPowerLoss: "electrical.powerLoss", artPowerConsumptionConnected: "electrical.powerConsumptionConnected",
  artPowerConsumptionMax: "electrical.powerConsumptionMax", artOperatingFrequencyMin: "electrical.operatingFrequencyMin",
  artOperatingFrequencyMax: "electrical.operatingFrequencyMax", artContactResistance: "electrical.contactResistance",
  artKappaValue: "electrical.kappaValue", artAlphaValue: "environment.alphaValue",
  cabHeight: "cabinet.height", cabWidth: "cabinet.width", cabLength: "cabinet.length", cabLenght: "cabinet.length",
  cabFenceMedium: "cabinet.fenceMedium", cabContactPosition: "cabinet.contactPosition", cabPinPosition: "cabinet.pinPosition",
  cabSnapCenterPoint: "cabinet.snapCenterPoint", cabRasterCenterPoint: "cabinet.rasterCenterPoint",
};

function plainObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export type ArticleApiResponse = { httpStatus: number; data: Record<string, unknown> };

export async function articleResponse(call: ApiCall, path: string, method: string, body?: unknown): Promise<ArticleApiResponse> {
  const { httpStatus, payload } = await call(path, method, body);
  const data = plainObject(plainObject(payload).data);
  if (httpStatus < 200 || httpStatus >= 300) {
    const detail = data.detail ?? data.title ?? plainObject(payload).error;
    throw new Error(`HTTP ${httpStatus}${typeof detail === "string" ? " · " + detail : ""}`);
  }
  return { httpStatus, data };
}

export async function articleApi(call: ApiCall, path: string, method = "GET", body?: unknown) {
  return (await articleResponse(call, path, method, body)).data;
}

export function articleMapping(mode: ImportMode, address: string, article: ErpArticle, target = article.electrixTarget ?? article.source) {
  const fileMapping = mode === "live" ? savedArticleMapping(mode, "", article.source) : undefined;
  const liveMapping = savedArticleMapping(mode, address, target);
  const baseline = article.sourceDetails?.article || (fileMapping && !liveMapping)
    ? { ...sqliteMapping, ...fileMapping } : defaultMapping;
  const mapping = { ...baseline, ...article.sourceMapping, ...liveMapping };
  delete mapping.erpNumber;
  return mapping;
}

function writePath(source: string, userFields: Map<string, FieldType>) {
  if (source === "manufacturerName") return "manufacturerId";
  if (source === "categoryName") return "categoryId";
  if (source === "subCategoryName") return "subCategoryId";
  if (source.startsWith("userFields.")) return "user:" + source.slice("userFields.".length);
  if (userFields.has(source) && !Object.hasOwn(sqliteWritePaths, source)) return "user:" + source;
  return sqliteWritePaths[source] ?? source;
}

function schemaProperties(ref?: string) {
  return ref ? schemas[ref.split("/").at(-1) ?? ""]?.properties : undefined;
}

function fieldType(path: string): FieldType | undefined {
  let properties = schemas.PartUpdateData.properties;
  let field: SchemaField | undefined;
  for (const segment of path.split(".")) {
    if (!segment) return;
    field = properties?.[segment[0].toUpperCase() + segment.slice(1)];
    properties = schemaProperties(field?.$ref ?? field?.items?.$ref);
  }
  const type = field?.type;
  if (type === "string" || type === "integer" || type === "number" || type === "boolean" || type === "array" || type === "object") return type;
  if (schemaProperties(field?.$ref)) return "object";
}

type EditAttribute = { id: number; name?: string; type: string };
export type EditField = {
  key: string; path: string; type: FieldType; value: string; manufacturer: boolean; readOnlyReason?: string;
  attribute?: EditAttribute; originalRows?: unknown[];
};

export function articleFields(article: ErpArticle, mapping: Mapping, part: Record<string, unknown>, mode: ImportMode,
  structure: Record<string, unknown>, reservedField: string): EditField[] {
  const userFields = writableUserFields(structure.userFields);
  const unavailable = new Set(Array.isArray(structure.unavailableProperties) ? structure.unavailableProperties
    .filter((key): key is string => typeof key === "string").map(key => key.toLowerCase()) : []);
  const attributes = new Map<string, EditAttribute>();
  const knownAttributes: unknown[] = Array.isArray(structure.attributes) ? structure.attributes : [];
  const partAttributes: unknown[] = Array.isArray(part.attributes) ? part.attributes : [];
  for (const entry of [...knownAttributes, ...partAttributes]) {
    const { id, name, type } = plainObject(entry);
    if (typeof id !== "number" || typeof type !== "string" || !Object.hasOwn(customFieldTypes, type)) continue;
    if (id === -1 && typeof name !== "string") continue;
    attributes.set(id === -1 ? "custom:" + name : "attribute:" + id, { id, name: typeof name === "string" ? name : undefined, type });
  }
  const fields: EditField[] = [];
  for (const key of new Set([...Object.keys(mapping), ...Object.keys(article.values)])) {
    const source = mapping[key];
    if (!source && !Object.hasOwn(article.values, key)) continue;
    const path = source ? writePath(source, userFields) : "";
    const attribute = attributes.get(path);
    const type = path.startsWith("user:")
      ? userFields.get(path.slice(5)) ?? (mode === "mock" ? "string" : undefined)
      : attribute ? customFieldTypes[attribute.type] : fieldType(path);
    const [section, property] = path.startsWith("user:") || attribute ? [path] : path.split(".");
    const apiSection = path.startsWith("user:") ? "userFields" : attribute ? "attributes" : section;
    const manufacturer = path === "manufacturerId" && source === "manufacturerName";
    let readOnlyReason: string | undefined;
    if (!source) readOnlyReason = "Für dieses Feld gibt es keine gespeicherte Zuordnung.";
    else if (reservedField && path === "user:" + reservedField) readOnlyReason = "Dieses ELECTRIX-Benutzerfeld ist für die feste ERP-Nummer reserviert.";
    else if (!type || (mode === "live" && (unavailable.has(path.toLowerCase()) || unavailable.has(apiSection.toLowerCase())))) {
      readOnlyReason = "Das zugeordnete Feld kann über diese ELECTRIX-API nicht geschrieben werden.";
    }
    const rows = property && Array.isArray(part[section]) ? part[section] : undefined;
    const originalRows = !readOnlyReason && rows && rows.length > 1 ? rows : undefined;
    let value: unknown;
    if (readOnlyReason || (mode === "mock" && !manufacturer && !isCategoryNameField(source) && Object.hasOwn(article.values, key))) value = article.values[key];
    else if (attribute) value = plainObject(partAttributes.find(entry => {
      const { id, name } = plainObject(entry);
      return id === attribute.id && (id !== -1 || name === attribute.name);
    })).value;
    else if (path.startsWith("user:")) value = Object.getOwnPropertyDescriptor(plainObject(part.userFields), path.slice(5))?.value;
    else if (originalRows) value = originalRows.map(row => plainObject(row)[property] ?? null);
    else if (property) value = plainObject(rows ? rows[0] : part[section])[property];
    else value = Object.getOwnPropertyDescriptor(part, path)?.value;
    if (path === "userFields" && reservedField) {
      value = Object.fromEntries(Object.entries(plainObject(value)).filter(([name]) => name !== reservedField));
    }
    if (!readOnlyReason && source === "displayName" && !value) value = part.typeName;
    fields.push({ key, path, type: originalRows ? "array" : type ?? "string", manufacturer, readOnlyReason, attribute, originalRows,
      value: value !== null && typeof value === "object" ? JSON.stringify(value, null, 2) : String(value ?? "") });
  }
  return fields;
}

const customFieldTypes: Record<string, FieldType> = { Text: "string", Integer: "integer", Decimal: "number", Boolean: "boolean" };

export function writableUserFields(definitions: unknown) {
  const types = new Map<string, FieldType>();
  if (!Array.isArray(definitions)) return types;
  for (const definition of definitions) {
    const { name, dataType } = plainObject(definition);
    if (typeof name === "string" && typeof dataType === "string" && Object.hasOwn(customFieldTypes, dataType)) {
      types.set(name, customFieldTypes[dataType]);
    }
  }
  return types;
}

export function buildArticlePatch(fields: EditField[], draft: Record<string, string>, part: Record<string, unknown>) {
  const patch: Record<string, unknown> = {};
  const changed: { field: EditField; value: ImportValue }[] = [];
  const changedPaths = new Map<string, unknown>();
  for (const field of fields) {
    if (field.readOnlyReason) continue;
    const text = draft[field.key] ?? field.value;
    if (field.value === text) continue;
    const value = parseValue(field, text);
    if (changedPaths.has(field.path) && JSON.stringify(changedPaths.get(field.path)) !== JSON.stringify(value)) {
      throw new Error("Zwei ERP-Felder sind demselben ELECTRIX-Feld zugeordnet. Verwende denselben Wert.");
    }
    changedPaths.set(field.path, value);
  }
  for (const field of fields) {
    if (field.readOnlyReason || !changedPaths.has(field.path)) continue;
    const value = changedPaths.get(field.path) ?? null;
    changed.push({ field, value: typeof value === "object" && value !== null ? JSON.stringify(value) : value as ImportValue });
    if (field.attribute) {
      if (changedPaths.has("attributes")) throw new Error("Bearbeite entweder die gesamte Feldgruppe oder ihre einzelnen Felder.");
      const { id, name, type } = field.attribute;
      const entries: Record<string, unknown>[] = (patch.attributes as Record<string, unknown>[] | undefined) ?? [];
      if (!entries.some(entry => entry.id === id && (id !== -1 || entry.name === name))) entries.push({ id, name, type, value });
      patch.attributes = entries;
      continue;
    }
    if (field.path.startsWith("user:")) {
      if (changedPaths.has("userFields")) throw new Error("Bearbeite entweder die gesamte Feldgruppe oder ihre einzelnen Felder.");
      patch.userFields = { ...plainObject(patch.userFields), [field.path.slice(5)]: value };
      continue;
    }
    const [section, property] = field.path.split(".");
    if (property && changedPaths.has(section)) throw new Error("Bearbeite entweder die gesamte Feldgruppe oder ihre einzelnen Felder.");
    if (!property) patch[section] = value;
    else if (fieldType(section) === "array") {
      const rows = Array.isArray(part[section]) ? part[section] : [];
      const current = Array.isArray(patch[section]) ? patch[section] : rows;
      if (field.originalRows) {
        if (JSON.stringify(rows) !== JSON.stringify(field.originalRows)) {
          throw new Error("Die ELECTRIX-Feldgruppe hat sich geändert. Öffne den Artikel erneut.");
        }
        if (!Array.isArray(value) || value.length !== rows.length) {
          throw new Error("Gib für jede vorhandene Zeile genau einen Wert ein.");
        }
        patch[section] = current.map((row, index) => ({ ...plainObject(row), [property]: value[index] }));
      } else {
        if (rows.length > 1) throw new Error("Die ELECTRIX-Feldgruppe hat sich geändert. Öffne den Artikel erneut.");
        patch[section] = [{ ...plainObject(current[0]), [property]: value }];
      }
    } else {
      const current = plainObject(part[section]);
      patch[section] = { ...current, ...plainObject(patch[section]), [property]: value };
    }
  }
  return { patch, changed };
}

function parseValue(field: EditField, input: string): unknown {
  if (input === "") return null;
  if (field.type === "boolean") return input === "true";
  if (field.type === "array" || field.type === "object") {
    let value: unknown;
    try { value = JSON.parse(input); } catch { /* The same message also covers the wrong JSON shape. */ }
    if (field.type === "array" ? !Array.isArray(value) : value === null || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Die Feldgruppe enthält kein gültiges JSON im erwarteten Format.");
    }
    if (field.originalRows && Array.isArray(value)) {
      const type = fieldType(field.path);
      const valid = value.every(item => item === null || (type === "integer"
        ? Number.isInteger(item) && item >= -2147483648 && item <= 2147483647 : typeof item === type));
      if (!valid) throw new Error("Die Feldgruppe enthält kein gültiges JSON im erwarteten Format.");
    }
    return value;
  }
  if (field.type === "number" || field.type === "integer") {
    const value = Number(input);
    if (!Number.isFinite(value) || (field.type === "integer" &&
      (!Number.isInteger(value) || value < -2147483648 || value > 2147483647)) ||
      (field.manufacturer && value < 1)) throw new Error("Ein eingegebenes Zahlenfeld enthält einen ungültigen Wert.");
    return value;
  }
  return input;
}

export function demoArticleData(article: ErpArticle, manufacturerId?: number) {
  return article.demoElectrix ?? {
    number: article.sourceNumber, manufacturerId,
    description1: article.values.description, description2: article.values.longDescription,
    pricing: { price: article.values.listPrice, currency: article.values.currency },
    userFields: { artComment: article.values.note },
  };
}

export function updateDemoArticle(part: Record<string, unknown>, patch: Record<string, unknown>) {
  const updated = { ...part, ...patch, userFields: { ...plainObject(part.userFields), ...plainObject(patch.userFields) } };
  if (!Array.isArray(patch.attributes)) return updated;
  const attributes: unknown[] = Array.isArray(part.attributes) ? [...part.attributes] : [];
  for (const change of patch.attributes) {
    const { id, name, remove } = plainObject(change);
    const index = attributes.findIndex(row => {
      const current = plainObject(row);
      return current.id === id && (id !== -1 || current.name === name);
    });
    if (index >= 0) attributes.splice(index, 1);
    if (!remove) attributes.push(change);
  }
  return { ...updated, attributes };
}

export async function manufacturerName(call: ApiCall, id: ImportValue) {
  if (id === null) return null;
  const result = await articleApi(call, `${databasePath}/manufacturers/${id}`);
  return typeof result.name === "string" && result.name ? result.name : String(id);
}
