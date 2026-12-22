import { databasePath, type ApiCall } from "./article-import";
import { initialParts } from "./mock-data";

export type DirectMode = "check" | "create" | "update";
export type DirectForm = {
  partNumber: string;
  name: string;
  description: string;
  manufacturerId: string;
  price: string;
  currency: string;
};

export type PartChanges = {
  description1?: string;
  description2?: string;
  manufacturerId?: number;
  pricing?: { price?: number; currency?: string };
};

export const blankDirectForm: DirectForm = {
  partNumber: "", name: "", description: "", manufacturerId: "", price: "", currency: "",
};

export const demoManufacturers = [...new Set(initialParts.map(part => part.manufacturer))]
  .map((name, index) => ({ id: index + 1, name }));

export async function searchManufacturers(call: ApiCall, value: string) {
  const query = new URLSearchParams({ value, pagenumber: "1", pagesize: "20" });
  const { httpStatus, payload } = await call(`${databasePath}/manufacturers/search?${query}`);
  if (httpStatus !== 200) throw new Error("Die Herstellersuche ist fehlgeschlagen.");
  const result = payload as { data?: { items?: unknown; totalCount?: number } } | null;
  const data = result?.data;
  if (!Array.isArray(data?.items)) throw new Error("Die API hat keine verwertbare Herstellerliste geliefert.");
  const items = data.items.flatMap((entry: unknown) => {
    const item = entry as { id?: unknown; name?: unknown; abbreviation?: unknown } | null;
    if (!item || typeof item.id !== "number") return [];
    const name = typeof item.name === "string" && item.name ? item.name
      : typeof item.abbreviation === "string" ? item.abbreviation : "";
    return [{ id: item.id, name }];
  });
  return { items, total: data.totalCount ?? items.length };
}

export function articleRoute(mode: DirectMode, number: string) {
  return mode === "create" ? `${databasePath}/parts`
    : `${databasePath}/parts/item?number=${encodeURIComponent(number)}`;
}

export function articleMethod(mode: DirectMode) {
  return { check: "GET", create: "POST", update: "PATCH" }[mode];
}

export function articleRequest(mode: DirectMode, form: DirectForm) {
  const number = form.partNumber.trim();
  if (!number) throw new Error("Die Artikelnummer ist erforderlich.");
  const path = articleRoute(mode, number);
  const method = articleMethod(mode);
  const changes: PartChanges = {};
  if (mode === "check") return { number, path, method, changes };

  const description1 = form.name.trim();
  if (description1) changes.description1 = description1;
  const description2 = form.description.trim();
  if (description2) changes.description2 = description2;

  if (form.manufacturerId) {
    const id = Number(form.manufacturerId);
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new Error("Die Hersteller-ID muss eine positive ganze Zahl sein.");
    changes.manufacturerId = id;
  }

  const currency = form.currency.trim();
  if (form.price.trim() || currency) {
    const price = form.price.trim() ? Number(form.price) : undefined;
    if (price !== undefined && !Number.isFinite(price)) throw new Error("Der Preis muss eine gültige Zahl sein.");
    changes.pricing = { price, currency: currency || undefined };
  }
  if (mode === "update" && !Object.keys(changes).length) throw new Error("Gib mindestens ein Feld zum Ändern an.");

  const body = mode === "create" ? { number, ...changes } : changes;
  return { number, path, method, changes, body };
}
