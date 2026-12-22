import catalog from "./electrix-category-catalog.json";

type LocalizedName = readonly (string | null)[];
type Category = { names: LocalizedName; subcategories: Record<string, LocalizedName> };
const categories: Record<string, Category> = catalog.categories;

export const categoryNameFields = [
  { key: "categoryName", label: "Kategoriename" },
  { key: "subCategoryName", label: "Unterkategoriename" },
] as const;

type CategoryNameKey = typeof categoryNameFields[number]["key"];

export function isCategoryNameField(key: string): key is CategoryNameKey {
  return key === "categoryName" || key === "subCategoryName";
}

export function categoryNameForSource(source: string): CategoryNameKey | undefined {
  if (source === "categoryId" || source === "artCategory") return "categoryName";
  if (source === "subCategoryId" || source === "artSubCategory") return "subCategoryName";
}

function configuredId(value: unknown) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^-?\d+$/.test(value.trim()))) return undefined;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? String(id) : undefined;
}

export function electrixCategoryName(key: CategoryNameKey, categoryId: unknown, subCategoryId: unknown, language: "de" | "en") {
  const index = language === "en" ? 1 : 0;
  const categoryKey = configuredId(categoryId);
  const subCategoryKey = configuredId(subCategoryId);
  const category = categoryKey === undefined ? undefined : categories[categoryKey];
  const names = key === "categoryName" ? category?.names
    : subCategoryKey === undefined ? undefined : category?.subcategories[subCategoryKey];
  return names?.[index] ?? names?.[1 - index] ?? (language === "en" ? "Unknown" : "Unbekannt");
}
