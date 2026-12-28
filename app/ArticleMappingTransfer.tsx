"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { readMappingBackup, type ArticleMappingBackup } from "./article-mapping-backup";
import { useLanguage } from "./i18n";
import ResponseNotice from "./ResponseNotice";

export default function ArticleMappingTransfer({ disabled, onExport, onImport }: {
  disabled: boolean;
  onExport: () => ArticleMappingBackup;
  onImport: (backup: ArticleMappingBackup) => void;
}) {
  const { t } = useLanguage();
  const [backup, setBackup] = useState<ArticleMappingBackup | null>(null);
  const [fileName, setFileName] = useState("");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const dialogId = useId();
  const descriptionId = useId();

  function download() {
    setError("");
    try {
      const data = onExport();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `ERP-Artikel-Mapping-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError("Die Artikel-Mapping-Sicherung konnte nicht exportiert werden.");
    }
  }

  async function read(file: File) {
    setReading(true);
    setError("");
    setBackup(null);
    try {
      setBackup(readMappingBackup(await file.text()));
      setFileName(file.name);
      dialog.current?.showModal();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Die Artikel-Mapping-Datei konnte nicht gelesen werden.");
    } finally { setReading(false); }
  }

  function restore(event: FormEvent) {
    event.preventDefault();
    if (!backup || disabled || reading) return;
    try {
      onImport(backup);
      dialog.current?.close();
    } catch (reason) {
      dialog.current?.close();
      setError(reason instanceof Error ? reason.message : "Die Artikel-Mapping-Sicherung konnte nicht gespeichert werden.");
    }
  }

  return <article className="panel import-section" aria-labelledby={titleId}>
    <h3 id={titleId}>{t("Artikel-Mapping sichern")}</h3>
    <div className="import-controls">
      <button type="button" className="secondary" disabled={disabled || reading}
        onClick={download}>{t("Mapping als JSON exportieren")}</button>
      <button type="button" className="secondary" disabled={disabled || reading} aria-haspopup="dialog"
        onClick={() => input.current?.click()}>{t("Mapping aus JSON importieren")}</button>
      <input ref={input} hidden type="file" accept=".json,application/json" aria-label={t("Artikel-Mapping-Datei auswählen")}
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void read(file);
        }} />
    </div>
    {error && <ResponseNotice inline tone="error" text={t(error)} onDismiss={() => setError("")} />}
    <dialog ref={dialog} className="project-details-dialog material-status-dialog"
      aria-labelledby={dialogId} aria-describedby={descriptionId} onClose={() => setBackup(null)}>
      <header><h2 id={dialogId}>{t("Artikel-Mapping importieren")}</h2></header>
      <form className="project-details-body page-stack" onSubmit={restore}>
        <p className="import-source"><strong>{fileName}</strong></p>
        <p id={descriptionId}>{t("Zuordnungen für dieselbe Quelle werden ersetzt. Andere Quellen bleiben erhalten. Bei eigenen Feldnamen und Zielfeldern haben die Werte aus der Datei Vorrang.")}</p>
        {backup && <p>{t("{sources} Quellzuordnungen und {targets} ERP-Nummernziele in der Datei.", {
          sources: backup.sourceMappings.length, targets: backup.erpNumberTargets.length,
        })}</p>}
        <div className="import-controls">
          <button type="button" className="secondary" autoFocus onClick={() => dialog.current?.close()}>{t("Abbrechen")}</button>
          <button type="submit" className="primary" disabled={!backup || disabled || reading}>{t("Mapping importieren")}</button>
        </div>
      </form>
    </dialog>
  </article>;
}
