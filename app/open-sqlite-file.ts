import initSqlJs from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm-browser.wasm?url";
import { readSqliteSource } from "./sqlite-article-import";

const maxFileSize = 100 * 1024 * 1024;
let sqlite: ReturnType<typeof initSqlJs> | undefined;

export async function openSqliteFile(file: File) {
  if (file.size > maxFileSize) throw new Error("Bitte eine SQLite-Datei mit höchstens 100 MB auswählen.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(bytes.subarray(0, 16)) !== "SQLite format 3\0") {
    throw new Error("Die ausgewählte Datei ist keine SQLite-Datenbank.");
  }
  sqlite ??= initSqlJs({ locateFile: () => wasmUrl }).catch(error => {
    sqlite = undefined;
    throw error;
  });
  const engine = await sqlite;
  const db = new engine.Database(bytes);
  try {
    return readSqliteSource(db, file.name);
  } finally { db.close(); }
}
