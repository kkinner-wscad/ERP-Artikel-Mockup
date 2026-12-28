import { assertSource, databasePath, readInventory, type ApiCall, type ErpArticle, type SourceDatabase } from "./article-import";
import { articleApi } from "./erp-article-fields";
import { erpNumberKey } from "./erp-number";

type UserField = { name: string; maxLength?: number };

export function erpNumberTargetFields(definitions: unknown): UserField[] {
  if (!Array.isArray(definitions)) return [];
  return definitions.flatMap((definition: unknown) => {
    if (!definition || typeof definition !== "object") return [];
    const { name, dataType, maxLength } = definition as Record<string, unknown>;
    if (dataType !== "Text" || typeof name !== "string" || !name) return [];
    return [{ name, maxLength: typeof maxLength === "number" && maxLength > 0 ? maxLength : undefined }];
  });
}

export const erpNumberTargetStoragePrefix = "erp-electrix-number-target:";

export function erpNumberTargetStorageKey(address: string, database: SourceDatabase) {
  return erpNumberTargetStoragePrefix + JSON.stringify([address.trim().replace(/\/+$/, ""), database.databaseType, database.name]);
}

export function erpNumberTarget(address: string, database: SourceDatabase) {
  return localStorage.getItem(erpNumberTargetStorageKey(address, database)) ?? "";
}

export function saveErpNumberTarget(address: string, database: SourceDatabase, field: string) {
  const key = erpNumberTargetStorageKey(address, database);
  if (field) localStorage.setItem(key, field);
  else localStorage.removeItem(key);
}

type TransferResult = {
  written: number;
  unchanged: number;
  conflicts: string[];
  failed: { number: string; detail?: string }[];
};

export async function transferErpNumbers(call: ApiCall, source: SourceDatabase, field: string,
  articles: ErpArticle[], progress: (message: string, params?: Record<string, number>) => void): Promise<TransferResult> {
  await assertSource(call, source);
  const structure = await articleApi(call, databasePath + "/parts/structure");
  const definition = erpNumberTargetFields(structure.userFields).find(item => item.name === field);
  if (!definition) throw new Error("Das gewählte ELECTRIX-Textfeld ist nicht mehr verfügbar. Lade die Quelle und wähle das Zielfeld erneut.");

  const inventory = await readInventory(call, source, { identity: "user:" + field }, progress);
  const current = new Map(inventory.map(row => [row.article.sourceNumber, row]));
  const owner = new Map<string, Set<string>>();
  for (const { article, issue } of inventory) {
    const value = article.values.identity;
    if (issue) throw new Error("Das ELECTRIX-Zielfeld konnte nicht für alle Artikel geprüft werden.");
    if (typeof value !== "string" || !value.trim()) continue;
    const key = erpNumberKey(value);
    const numbers = owner.get(key) ?? new Set<string>();
    numbers.add(article.sourceNumber);
    owner.set(key, numbers);
  }

  const result: TransferResult = { written: 0, unchanged: 0, conflicts: [], failed: [] };
  const changes = [];
  for (const { sourceNumber: number, erpNumber } of articles) {
    const row = current.get(number);
    if (!row) {
      result.failed.push({ number, detail: "Der Artikel wurde in der aktiven ELECTRIX-Datenbank nicht gefunden." });
      continue;
    }
    if (definition.maxLength !== undefined && erpNumber.length > definition.maxLength) {
      result.failed.push({ number, detail: "Das ELECTRIX-Zielfeld ist für die ERP-Nummer zu kurz." });
      continue;
    }
    const existing = row.article.values.identity;
    const key = erpNumberKey(erpNumber);
    const numbers = owner.get(key);
    const currentKey = typeof existing === "string" ? erpNumberKey(existing) : "";
    if ((existing != null && typeof existing !== "string") || (currentKey && currentKey !== key) ||
        (numbers && (numbers.size > 1 || !numbers.has(number)))) {
      result.conflicts.push(number);
    } else if (currentKey === key) {
      result.unchanged++;
    } else {
      changes.push({ number, createIfMissing: false, changes: { userFields: { [field]: erpNumber } } });
    }
  }

  const batchSize = 100;
  for (let offset = 0; offset < changes.length; offset += batchSize) {
    const batch = changes.slice(offset, offset + batchSize);
    progress("ERP-Nummern werden übertragen ({done} / {total}) …", { done: offset, total: changes.length });
    try { await assertSource(call, source); }
    catch (error) {
      const detail = error instanceof Error ? error.message : undefined;
      result.failed.push(...changes.slice(offset).map(({ number }) => ({ number, detail })));
      break;
    }
    const { httpStatus, payload } = await call(databasePath + "/parts/bulk", "POST", batch).catch(() => ({
      httpStatus: 0, payload: null,
    }));
    const data = (payload as { data?: unknown } | null)?.data;
    if (httpStatus < 200 || httpStatus >= 300 || !Array.isArray(data)) {
      const detail = httpStatus ? "HTTP " + httpStatus : "ELECTRIX hat die Übertragung nicht bestätigt.";
      result.failed.push(...changes.slice(offset).map(({ number }) => ({ number, detail })));
      break;
    }
    const replies = new Map(data.filter(item => item && typeof item.number === "string")
      .map(item => [item.number, item]));
    for (const { number } of batch) {
      const reply = replies.get(number);
      if (data.length === batch.length && replies.size === batch.length && reply?.succeeded === true && reply.created === false) {
        result.written++;
      } else {
        const detail = Array.isArray(reply?.errors) && typeof reply.errors[0]?.message === "string"
          ? reply.errors[0].message : "ELECTRIX hat die Übertragung nicht bestätigt.";
        result.failed.push({ number, detail });
      }
    }
  }
  return result;
}
