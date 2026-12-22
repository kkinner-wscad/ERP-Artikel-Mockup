import { databasePath } from "./article-import";

type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE" | "PUT";
export type ApiEndpoint = {
  method: HttpMethod;
  path: string;
  summary: string;
  tag: string;
  contract: "Vorhanden" | "Geplant";
};

const examples: Record<string, [summary: string, suffix?: string, body?: unknown]> = {
  "GET ": ["Aktive Artikeldatenbank lesen"],
  "GET /parts/structure": ["Artikelstruktur lesen"],
  "GET /parts": ["Artikelnummern auflisten", "?pagenumber=1&pagesize=20"],
  "POST /parts": ["Neuen Artikel direkt anlegen", "", { number: "QA-ART-001", description1: "Testartikel" }],
  "GET /parts/search": ["Artikelnummern nach Feld oder Attribut suchen", "?field=number&value=QA-ART-001&pagenumber=1&pagesize=20"],
  "GET /parts/item": ["Vollständigen Artikel lesen", "?number={number}"],
  "PATCH /parts/item": ["Ausgewählte Artikelbereiche ändern", "?number={number}", { description1: "Neue Bezeichnung" }],
  "DELETE /parts/item": ["Artikel anhand der Artikelnummer löschen", "?number={number}"],
  "POST /parts/details": ["Artikeldetails gesammelt lesen", "", { numbers: ["QA-ART-001"], select: { description1: {} } }],
  "POST /parts/item/copy": ["Artikel unter neuer Artikelnummer kopieren", "?number={number}", { targetNumber: "QA-ART-002" }],
  "POST /parts/bulk": ["Mehrere Artikel in einem Aufruf anlegen oder ändern", "", [{ number: "QA-ART-001", createIfMissing: true, changes: { description1: "Testartikel" } }]],
  "GET /manufacturers": ["Hersteller auflisten", "?pagenumber=1&pagesize=20"],
  "GET /manufacturers/search": ["Hersteller suchen", "?value=Siemens&pagenumber=1&pagesize=20"],
  "GET /manufacturers/{id}": ["Hersteller anhand der Hersteller-ID lesen"],
  "POST /manufacturers": ["Hersteller anlegen", "", { name: "QA-Hersteller" }],
  "PATCH /manufacturers/{id}": ["Hersteller ändern", "", { name: "QA-Hersteller geändert" }],
  "DELETE /manufacturers/{id}": ["Hersteller löschen"],
  "GET /parts/user-fields/{name}": ["Benutzerfeld lesen"],
  "POST /parts/user-fields": ["Benutzerfeld anlegen", "", { name: "QAField", dataType: "Text", maxLength: 100 }],
  "DELETE /parts/user-fields/{name}": ["Benutzerfeld löschen"],
};

function partDatabaseExample(method: HttpMethod, path: string) {
  if (path === databasePath || path.startsWith(`${databasePath}/`)) return examples[`${method} ${path.slice(databasePath.length)}`];
}

export function endpointRequest(endpoint: ApiEndpoint) {
  const example = partDatabaseExample(endpoint.method, endpoint.path);
  return { path: endpoint.path + (example?.[1] ?? ""), body: JSON.stringify(example?.[2] ?? {}, null, 2) };
}

export function readApiCatalog(spec: { paths?: Record<string, unknown> }): ApiEndpoint[] {
  const operations: ApiEndpoint[] = [];
  const methods: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];
  for (const [path, item] of Object.entries(spec.paths ?? {})) {
    if (!item || typeof item !== "object") continue;
    for (const method of methods) {
      const op = (item as Record<string, unknown>)[method.toLowerCase()];
      if (!op || typeof op !== "object") continue;
      const { summary, tags } = op as { summary?: string; tags?: string[] };
      operations.push({
        path, method, contract: "Vorhanden",
        summary: summary || partDatabaseExample(method, path)?.[0] || "Vorhandener ELECTRIX API-Aufruf",
        tag: tags?.[0] ?? "Allgemein",
      });
    }
  }
  return operations;
}
