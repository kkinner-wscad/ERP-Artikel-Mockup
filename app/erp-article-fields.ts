import spec from "../public/wscad-part-database.openapi.json";
import { databasePath, defaultMapping, savedArticleMapping, type ApiCall, type ErpArticle, type ImportMode, type ImportValue, type Mapping } from "./article-import";
import { sqliteMapping } from "./sqlite-article-import";

type FieldType = "string" | "number" | "integer" | "boolean";
type SchemaField = { type?: string; $ref?: string };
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

export function articleMapping(mode: ImportMode, address: string, article: ErpArticle) {
  if (article.sourceMapping) return article.sourceMapping;
  const fileMapping = savedArticleMapping(mode, "", article.source);
  const liveMapping = savedArticleMapping(mode, address, article.source);
  if (article.sourceDetails?.article || (mode === "live" && fileMapping && !liveMapping)) {
    return { ...sqliteMapping, ...fileMapping };
  }
  return { ...defaultMapping, ...liveMapping };
}

function writePath(source: string) {
  if (source === "manufacturerName") return "manufacturerId";
  return sqliteWritePaths[source] ?? source;
}

function fieldType(path: string): FieldType | undefined {
  let properties = schemas.PartUpdateData.properties;
  let field: SchemaField | undefined;
  for (const segment of path.split(".")) {
    if (!segment) return;
    field = properties?.[segment[0].toUpperCase() + segment.slice(1)];
    properties = field?.$ref ? schemas[field.$ref.split("/").at(-1) ?? ""]?.properties : undefined;
  }
  const type = field?.type;
  if (type === "string" || type === "integer" || type === "number" || type === "boolean") return type;
}

export type EditField = { key: string; path: string; type: FieldType; value: string; manufacturer: boolean };

export function articleFields(article: ErpArticle, mapping: Mapping, part: Record<string, unknown>, mode: ImportMode,
  userFields: Map<string, FieldType>, unavailable: Set<string>): EditField[] {
  const fields: EditField[] = [];
  for (const [key, source] of Object.entries(mapping)) {
    if (!source) continue;
    const path = writePath(source);
    const type = path.startsWith("user:")
      ? userFields.get(path.slice(5)) ?? (mode === "mock" ? "string" : undefined) : fieldType(path);
    if (!type || unavailable.has(path.toLowerCase()) || unavailable.has(path.split(".")[0].toLowerCase())) continue;
    const value = article.values[key];
    const manufacturer = source === "manufacturerName";
    fields.push({ key, path, type, manufacturer, value: String((manufacturer ? part.manufacturerId : value) ?? "") });
  }
  return fields;
}

export function writableUserFields(definitions: unknown) {
  const types = new Map<string, FieldType>();
  if (!Array.isArray(definitions)) return types;
  for (const definition of definitions) {
    const { name, dataType } = plainObject(definition);
    if (typeof name !== "string") continue;
    switch (dataType) {
      case "Text": types.set(name, "string"); break;
      case "Integer": types.set(name, "integer"); break;
      case "Decimal": types.set(name, "number"); break;
      case "Boolean": types.set(name, "boolean"); break;
    }
  }
  return types;
}

export function buildArticlePatch(fields: EditField[], draft: Record<string, string>, part: Record<string, unknown>) {
  const patch: Record<string, unknown> = {};
  const changed: { field: EditField; value: ImportValue }[] = [];
  const changedPaths = new Map<string, ImportValue>();
  for (const field of fields) {
    const text = draft[field.key] ?? field.value;
    if (field.value === text) continue;
    const value = parseValue(field, text);
    if (changedPaths.has(field.path) && changedPaths.get(field.path) !== value) {
      throw new Error("Zwei ERP-Felder sind demselben ELECTRIX-Feld zugeordnet. Verwende denselben Wert.");
    }
    changedPaths.set(field.path, value);
  }
  for (const field of fields) {
    if (!changedPaths.has(field.path)) continue;
    const value = changedPaths.get(field.path) ?? null;
    changed.push({ field, value });
    const [section, property] = field.path.startsWith("user:")
      ? ["userFields", field.path.slice(5)] : field.path.split(".");
    if (!property) patch[section] = value;
    else {
      const current = section === "userFields" ? {} : plainObject(part[section]);
      patch[section] = { ...current, ...plainObject(patch[section]), [property]: value };
    }
  }
  return { patch, changed };
}

function parseValue(field: EditField, input: string): ImportValue {
  if (input === "") return null;
  if (field.type === "boolean") return input === "true";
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
  return { ...part, ...patch, userFields: { ...plainObject(part.userFields), ...plainObject(patch.userFields) } };
}

export async function manufacturerName(call: ApiCall, id: ImportValue) {
  if (id === null) return null;
  const result = await articleApi(call, `${databasePath}/manufacturers/${id}`);
  return typeof result.name === "string" && result.name ? result.name : String(id);
}
