import { articleMappingStoragePrefix, isCustomTargetKey, mappingStorageKey, targetFields,
  type CustomTargetField, type ImportMode, type Mapping, type TargetFieldNames } from "./article-import";
import { erpNumberTargetStoragePrefix, erpNumberTargetStorageKey } from "./erp-number-transfer";
import { isProfileId, type ProfileId } from "./erp-profiles";

export const fieldNamesStorageKey = "erp-article-field-names";
export const customFieldsStorageKey = "erp-article-custom-fields";
type ProfileSetting<T> = Partial<Record<ProfileId, T>>;
type Source = { databaseType: string; databaseName: string; address: string };
type SourceMapping = Source & { mode: ImportMode; fields: Mapping };
type NumberTarget = Source & { field: string };
export type ArticleMappingBackup = {
  format: "erp-article-mapping";
  version: 1;
  sourceMappings: SourceMapping[];
  erpNumberTargets: NumberTarget[];
  fieldNames: ProfileSetting<TargetFieldNames>;
  customFields: ProfileSetting<CustomTargetField[]>;
};

const standardFields = new Set<string>(["erpNumber", "sourceNumber", ...targetFields.map(field => field.key)]);
const invalidFile = "Die Datei enthält keine gültige Artikel-Mapping-Sicherung.";

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(invalidFile);
  return value as Record<string, unknown>;
}

function text(value: unknown, allowEmpty = false): string {
  if (typeof value !== "string" || (!allowEmpty && !value.trim())) throw new Error(invalidFile);
  return value;
}

function list<T>(value: unknown, read: (entry: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new Error(invalidFile);
  return value.map(read);
}

function source(value: Record<string, unknown>): Source {
  return { databaseType: text(value.databaseType), databaseName: text(value.databaseName), address: text(value.address, true) };
}

function fields(value: unknown, custom: boolean): Record<string, string> {
  return Object.fromEntries(Object.entries(object(value)).map(([key, field]) => {
    if (!standardFields.has(key) && (!custom || !isCustomTargetKey(key) || key === "custom-field:")) throw new Error(invalidFile);
    return [key, text(field, custom)];
  }));
}

function profiles<T>(value: unknown, read: (entry: unknown) => T): ProfileSetting<T> {
  return Object.fromEntries(Object.entries(object(value)).map(([id, setting]) => {
    if (!isProfileId(id)) throw new Error(invalidFile);
    return [id, read(setting)];
  }));
}

function database(entry: Source) {
  return { name: entry.databaseName, databaseType: entry.databaseType, isAvailable: true as const };
}

function sourceKey(entry: SourceMapping) {
  return mappingStorageKey(entry.mode, entry.address, database(entry));
}

function targetKey(entry: NumberTarget) {
  return erpNumberTargetStorageKey(entry.address, database(entry));
}

export function readMappingBackup(json: string): ArticleMappingBackup {
  let value: Record<string, unknown>;
  try { value = object(JSON.parse(json)); }
  catch { throw new Error(invalidFile); }
  if (value.format !== "erp-article-mapping") throw new Error(invalidFile);
  if (value.version !== 1) throw new Error("Diese Version der Artikel-Mapping-Sicherung wird nicht unterstützt.");

  const sourceMappings = list<SourceMapping>(value.sourceMappings, entry => {
    const data = object(entry);
    if (data.mode !== "live" && data.mode !== "mock") throw new Error(invalidFile);
    const item = source(data);
    if (data.mode === "mock" && item.address) throw new Error(invalidFile);
    return { ...item, mode: data.mode, fields: fields(data.fields, true) };
  });
  const erpNumberTargets = list<NumberTarget>(value.erpNumberTargets, entry => {
    const data = object(entry);
    return { ...source(data), field: text(data.field) };
  });
  const fieldNames = profiles(value.fieldNames, entry => fields(entry, false));
  const customFields = profiles(value.customFields, entry => {
    const definitions = list(entry, item => {
      const { key, name } = object(item);
      if (typeof key !== "string" || !isCustomTargetKey(key) || key === "custom-field:") throw new Error(invalidFile);
      return { key, name: text(name) };
    });
    if (new Set(definitions.map(field => field.key)).size !== definitions.length) throw new Error(invalidFile);
    return definitions;
  });
  if (new Set(sourceMappings.map(sourceKey)).size !== sourceMappings.length ||
      new Set(erpNumberTargets.map(targetKey)).size !== erpNumberTargets.length) throw new Error(invalidFile);

  return { format: "erp-article-mapping", version: 1, sourceMappings, erpNumberTargets, fieldNames, customFields };
}

export function captureMappingBackup(storage: Storage, fieldNames: ArticleMappingBackup["fieldNames"],
  customFields: ArticleMappingBackup["customFields"]): ArticleMappingBackup {
  const sourceMappings = [];
  const erpNumberTargets = [];
  for (const key of Object.keys(storage)) {
    if (key.startsWith(articleMappingStoragePrefix)) {
      const [mode, address, databaseType, databaseName] = JSON.parse(key.slice(articleMappingStoragePrefix.length));
      sourceMappings.push({ mode, address, databaseType, databaseName, fields: JSON.parse(storage.getItem(key)!) });
    } else if (key.startsWith(erpNumberTargetStoragePrefix)) {
      const [address, databaseType, databaseName] = JSON.parse(key.slice(erpNumberTargetStoragePrefix.length));
      erpNumberTargets.push({ address, databaseType, databaseName, field: storage.getItem(key) });
    }
  }
  return readMappingBackup(JSON.stringify({ format: "erp-article-mapping", version: 1, sourceMappings, erpNumberTargets, fieldNames, customFields }));
}

export function restoreMappingBackup(storage: Storage, backup: ArticleMappingBackup,
  currentNames: ArticleMappingBackup["fieldNames"], currentFields: ArticleMappingBackup["customFields"]) {
  const fieldNames = { ...currentNames };
  const customFields = { ...currentFields };
  for (const profile of Object.keys(backup.fieldNames)) {
    if (!isProfileId(profile)) continue;
    fieldNames[profile] = { ...fieldNames[profile], ...backup.fieldNames[profile] };
  }
  for (const profile of Object.keys(backup.customFields)) {
    if (!isProfileId(profile)) continue;
    const merged = new Map((customFields[profile] ?? []).map(field => [field.key, field]));
    for (const field of backup.customFields[profile] ?? []) merged.set(field.key, field);
    customFields[profile] = [...merged.values()];
  }

  const entries = new Map<string, string>([
    ...backup.sourceMappings.map(entry => [sourceKey(entry), JSON.stringify(entry.fields)] as const),
    ...backup.erpNumberTargets.map(entry => [targetKey(entry), entry.field] as const),
    [fieldNamesStorageKey, JSON.stringify(fieldNames)],
    [customFieldsStorageKey, JSON.stringify(customFields)],
  ]);
  const previous = new Map([...entries.keys()].map(key => [key, storage.getItem(key)]));
  const written: string[] = [];
  try {
    for (const [key, value] of entries) {
      storage.setItem(key, value);
      written.push(key);
    }
  } catch {
    try {
      for (const key of written.reverse()) {
        const value = previous.get(key);
        if (value == null) storage.removeItem(key);
        else storage.setItem(key, value);
      }
    } catch { throw new Error("Die Sicherung konnte nicht gespeichert werden. Prüfe die vorhandenen Zuordnungen."); }
    throw new Error("Die Artikel-Mapping-Sicherung konnte nicht gespeichert werden.");
  }
  return { fieldNames, customFields };
}
