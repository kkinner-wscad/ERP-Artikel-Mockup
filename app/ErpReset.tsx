"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useLanguage } from "./i18n";

export type ErpResetAction = "data" | "mapping";

export default function ErpReset({ disabled, onReset }: {
  disabled: boolean;
  onReset: (action: ErpResetAction, includeProjects: boolean) => Promise<void>;
}) {
  const { t } = useLanguage();
  const [action, setAction] = useState<ErpResetAction>("data");
  const [includeProjects, setIncludeProjects] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const descriptionId = useId();
  const sectionId = useId();

  function confirm(next: ErpResetAction) {
    setAction(next);
    setIncludeProjects(false);
    dialog.current?.showModal();
  }

  async function reset(event: FormEvent) {
    event.preventDefault();
    if (pending.current || disabled) return;
    pending.current = true;
    setBusy(true);
    try { await onReset(action, includeProjects); }
    finally {
      pending.current = false;
      setBusy(false);
      dialog.current?.close();
    }
  }

  return <article className="panel import-section" aria-labelledby={sectionId}>
    <h3 id={sectionId}>{t("ERP-Testbestand zurücksetzen")}</h3>
    <div className="import-controls">
      <button type="button" className="secondary" disabled={disabled || busy} aria-haspopup="dialog"
        onClick={() => confirm("data")}>{t("ERP-Bestand leeren")}</button>
      <button type="button" className="secondary" disabled={disabled || busy} aria-haspopup="dialog"
        onClick={() => confirm("mapping")}>{t("Alle Artikel-Mappings löschen")}</button>
    </div>
    <dialog ref={dialog} className="project-details-dialog material-status-dialog"
      aria-labelledby={headingId} aria-describedby={descriptionId}
      onCancel={event => { if (pending.current) event.preventDefault(); }}>
      <header><h2 id={headingId}>{t(action === "data" ? "ERP-Bestand leeren" : "Alle Artikel-Mappings löschen")}</h2></header>
      <form className="project-details-body page-stack" onSubmit={reset}>
        <p id={descriptionId}>{t(action === "data"
          ? "Alle lokal gespeicherten Artikel aus Demo und Live werden unwiderruflich gelöscht. Die Artikel-Mappings bleiben gespeichert."
          : "Gespeicherte Feldzuordnungen, eigene ERP-Zielfelder, Feldnamen und Zielfelder für ERP-Nummern werden für alle Profile und Quellen entfernt. Gespeicherte Artikel und ihre Werte bleiben erhalten.")}</p>
        <p>{t("Die Aktion betrifft nur das Mockup in diesem Browser. ELECTRIX-Daten bleiben unverändert.")}</p>
        {action === "data" && <label className="erp-reset-projects">
          <input type="checkbox" checked={includeProjects} disabled={busy}
            onChange={event => setIncludeProjects(event.currentTarget.checked)} />
          {t("Auch ERP-Projekte, Projektstücklisten und ihre Historie löschen")}
        </label>}
        <div className="import-controls">
          <button type="button" className="secondary" autoFocus disabled={busy} onClick={() => dialog.current?.close()}>{t("Abbrechen")}</button>
          <button type="submit" className="primary" disabled={disabled || busy}>
            {t(busy ? "Wird zurückgesetzt …" : "Löschen bestätigen")}
          </button>
        </div>
      </form>
    </dialog>
  </article>;
}
