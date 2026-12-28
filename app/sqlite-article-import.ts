import type { Database } from "sql.js";
import type { ImportCandidate, ImportValue, Mapping, SourceDatabase, SourceDetails, SourceField } from "./article-import";
import { categoryNameFields, electrixCategoryName, isCategoryNameField } from "./electrix-categories";
import { readErpNumber } from "./erp-number";

type Row = Record<string, ImportValue>;

export const sqliteMapping: Mapping = {
  description: "displayName",
  longDescription: "artBEZEICHNUNG2",
  typeName: "artTypeName",
  manufacturer: "manufacturerName",
  orderNumber: "artNumberOrder",
  listPrice: "artPrice",
  currency: "artCurrency",
  note: "artComment",
};

const fieldLabels: Record<string, string> = {
  artNumber: "ELECTRIX-Artikelnummer",
  displayName: "Bezeichnung 1, ersatzweise Typbezeichnung",
  manufacturerName: "Herstellername",
  artBEZEICHNUNG1: "Bezeichnung 1",
  artBEZEICHNUNG2: "Bezeichnung 2",
  artTypeName: "Typbezeichnung",
  artNumberOrder: "Bestellnummer",
  artPrice: "Preis",
  artCurrency: "Währung",
  artComment: "Artikelkommentar",
  artSeries: "Serie",
  artWeight: "Gewicht",
  artRevision: "ELECTRIX-Revision",
  artCategory: "Kategorie-ID",
  artSubCategory: "Unterkategorie-ID",
  cabHeight: "Höhe",
  cabWidth: "Breite",
  cabLenght: "Länge",
};
const cabinetDimensions = ["cabHeight", "cabWidth", "cabLenght"];

const excludedArticleColumns = new Set([
  "artautovalue", "artnumber", "artvendor", "artcreatedname", "artchangedname",
]);

const detailsTables = [
  { table: "articleAttribute", link: "attArticle", id: "attAutoValue" },
  { table: "articleLexicon", link: "lexArticle", id: "lexAutoValue" },
  { table: "PartSymbols", link: "ArticleId", id: "Id", internalLink: true },
  { table: "article3D", link: "a3dArticle" },
  { table: "articleCabinet", link: "cabArticle", id: "cabAutoValue" },
  { table: "articleBauform", link: "bauName", id: "bauAutoValue", formLink: true },
  { table: "articleCombi", link: "combArticle", id: "combAutoValue" },
  { table: "articleBA", link: "baaArticle", id: "baaAutoValue" },
  { table: "articleCatalog", link: "catArticle", id: "catAutoValue" },
] as const;

export const sqliteDetailLabels: Record<string, string> = {
  article: "Artikelstammdaten der Quelle",
  articleAttribute: "Zusatzattribute",
  articleLexicon: "Mehrsprachige Artikeltexte",
  PartSymbols: "Symbolreferenzen",
  article3D: "3D-Modellreferenzen",
  articleCabinet: "Schaltschrankdaten",
  articleBauform: "Bauform",
  articleCombi: "Kombiartikel-Zuordnungen",
  articleBA: "Gebäudeautomation",
  articleCatalog: "Katalogverweise",
};

type FileArticle = { number: string; fields: Row; details: SourceDetails; warnings: string[] };
export type SqliteSource = { database: SourceDatabase; fields: SourceField[]; articles: FileArticle[] };

function rows(db: Database, query: string): Row[] {
  const [result] = db.exec(query);
  return result?.values.map(values => Object.fromEntries(result.columns.map((key, index) => {
    const value = values[index];
    return [key, value instanceof Uint8Array ? null : value];
  }))) ?? [];
}

function populated(row: Row, excluded: Set<string>) {
  return Object.fromEntries(Object.entries(row)
    .filter(([key, value]) => !excluded.has(key.toLowerCase()) && value !== null && value !== ""));
}

function hasValue(value: ImportValue | undefined) {
  return value != null && (typeof value !== "string" || Boolean(value.trim()));
}

export function readSqliteSource(db: Database, name: string): SqliteSource {
  db.run("PRAGMA query_only=ON; PRAGMA trusted_schema=OFF");
  if (rows(db, "PRAGMA quick_check")[0]?.quick_check !== "ok") {
    throw new Error("Die SQLite-Datei ist beschädigt oder unvollständig.");
  }
  const tables = new Set(rows(db, "PRAGMA main.table_list").filter(row => row.type === "table").map(row => row.name));
  const columns = rows(db, 'PRAGMA main.table_info("article")').map(row => String(row.name));
  if (!tables.has("article") || !columns.includes("artNumber")) {
    throw new Error("Die Datei enthält keine unterstützte ELECTRIX-Artikeltabelle.");
  }

  const manufacturers = new Map(tables.has("adress") && columns.includes("artManufacturer")
    ? rows(db, 'SELECT adrAutoValue, adrName FROM main."adress"').map(row => [row.adrAutoValue, row.adrName] as const)
    : []);
  const grouped = detailsTables.filter(({ table }) => tables.has(table)).map(definition => {
    const { table, link } = definition;
    const excluded = new Set([link, "id" in definition ? definition.id : ""].map(key => key.toLowerCase()));
    const byArticle = new Map<ImportValue, Row[]>();
    for (const row of rows(db, `SELECT * FROM main."${table}"`)) {
      const key = row[link];
      if (!hasValue(key)) continue;
      const records = byArticle.get(key) ?? [];
      records.push(populated(row, excluded));
      byArticle.set(key, records);
    }
    return { definition, byArticle };
  });

  const numbers = new Set<string>();
  const articles = rows(db, 'SELECT * FROM main."article" ORDER BY artNumber COLLATE BINARY').map(row => {
    const number = row.artNumber;
    if (typeof number !== "string" || !number.trim() || numbers.has(number)) {
      throw new Error("Die Artikelliste enthält leere oder doppelte Artikelnummern.");
    }
    numbers.add(number);
    const masterData = populated(row, excludedArticleColumns);
    const manufacturer = manufacturers.get(row.artManufacturer);
    const fields = {
      ...masterData,
      displayName: hasValue(row.artBEZEICHNUNG1) ? row.artBEZEICHNUNG1 : row.artTypeName,
      manufacturerName: manufacturer ?? null,
    };
    const details: SourceDetails = { article: [masterData] };
    for (const { definition, byArticle } of grouped) {
      const key = "internalLink" in definition ? row.artAutoValue : "formLink" in definition ? row.artBauform : number;
      const records = byArticle.get(key);
      if (records?.length) details[definition.table] = records;
    }
    const warnings: string[] = [];
    if (typeof row.artPrice === "number" && row.artPrice > 0 && !hasValue(row.artCurrency)) {
      warnings.push("Positiver Quellpreis ohne Währung.");
    }
    if (hasValue(row.artManufacturer) && row.artManufacturer !== 0 && !hasValue(manufacturer)) {
      warnings.push("Hersteller konnte in der Adresstabelle nicht aufgelöst werden.");
    }
    return { number, fields, details, warnings };
  });

  const fields = ["artNumber", "displayName", "manufacturerName", ...columns.filter(key => !excludedArticleColumns.has(key.toLowerCase()))]
    .map(key => ({ key, label: Object.hasOwn(fieldLabels, key) ? fieldLabels[key] : key }));
  if (columns.includes("artCategory")) fields.push(categoryNameFields[0]);
  if (columns.includes("artCategory") && columns.includes("artSubCategory")) fields.push(categoryNameFields[1]);
  if (tables.has("articleCabinet")) {
    const cabinetColumns = new Set(rows(db, 'PRAGMA main.table_info("articleCabinet")').map(row => row.name));
    fields.push(...cabinetDimensions.filter(key => cabinetColumns.has(key) && !columns.includes(key))
      .map(key => ({ key, label: fieldLabels[key] })));
  }
  fields.push(...grouped.map(({ definition }) => ({
    key: "details:" + definition.table, label: sqliteDetailLabels[definition.table],
  })));
  return { database: { name, databaseType: "Sqlite", isAvailable: true }, fields, articles };
}

export function mapSqliteInventory(source: SqliteSource, mapping: Mapping, language: "de" | "en" = "de"): ImportCandidate[] {
  const { erpNumber: numberField, ...sourceMapping } = mapping;
  const mappedFields = Object.entries(sourceMapping).filter(([, key]) => key);
  return source.articles.map(({ number, fields, details, warnings }) => {
    function sourceValue(key: string) {
      if (key === "artNumber") return number;
      if (isCategoryNameField(key)) return electrixCategoryName(key, fields.artCategory, fields.artSubCategory, language);
      if (cabinetDimensions.includes(key) && !Object.hasOwn(fields, key)) {
        const cabinet = details.articleCabinet ?? [];
        return cabinet.length > 1 ? cabinet.map(row => row[key] ?? null) : cabinet[0]?.[key] ?? null;
      }
      return key.startsWith("details:") ? details[key.slice(8)] ?? null : fields[key] ?? null;
    }

    const values = Object.fromEntries(mappedFields.map(([field, key]) => {
      const value = sourceValue(key);
      return [field, value !== null && typeof value === "object" ? JSON.stringify(value) : value];
    }));
    const article = { sourceNumber: number, values, source: source.database, sourceDetails: details, sourceMapping };
    let requestedErpNumber: string | undefined;
    try {
      if (numberField) requestedErpNumber = readErpNumber(sourceValue(numberField));
    } catch (error) {
      return { article, issue: (error as Error).message, warnings };
    }
    const issue = values.listPrice != null && typeof values.listPrice !== "number"
      ? "Der zugeordnete Wert für Listenpreis ist keine Zahl." : undefined;
    return { article, requestedErpNumber, issue, warnings };
  });
}
