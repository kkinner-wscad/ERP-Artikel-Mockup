"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useLanguage } from "./i18n";

export type ErpResetAction = "data" | "mapping";
export type ErpResetOptions = { projects: boolean; billsOfMaterials: boolean; mapping: boolean };
const initialOptions: ErpResetOptions = { projects: false, billsOfMaterials: false, mapping: false };

export default function ErpReset({ disabled, onReset }: {
  disabled: boolean;
  onReset: (action: ErpResetAction, options: ErpResetOptions) => Promise<void>;
}) {
  const { t } = useLanguage();
  const [action, setAction] = useState<ErpResetAction>("data");
  const [options, setOptions] = useState(initialOptions);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const descriptionId = useId();
  const sectionId = useId();

  function confirm(next: ErpResetAction) {
    setAction(next);
    setOptions(initialOptions);
    dialog.current?.showModal();
  }

  async function reset(event: FormEvent) {
    event.preventDefault();
    if (pending.current || disabled) return;
    pending.current = true;
    setBusy(true);
    try { await onReset(action, { ...options, billsOfMaterials: options.projects || options.billsOfMaterials }); }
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
          ? "Alle lokal gespeicherten Artikel aus Demo und Live werden unwiderruflich gelöscht. Wähle aus, welche weiteren ERP-Daten gelöscht werden sollen."
          : "Gespeicherte Feldzuordnungen, eigene ERP-Zielfelder, Feldnamen und Zielfelder für ERP-Nummern werden für alle Profile und Quellen entfernt. Gespeicherte Artikel und ihre Werte bleiben erhalten.")}</p>
        <p>{t("Die Aktion betrifft nur das Mockup in diesem Browser. ELECTRIX-Daten bleiben unverändert.")}</p>
        {action === "data" && <div className="erp-reset-options" role="group" aria-label={t("Zusätzlich löschen")}>
          <label>
            <input type="checkbox" checked={options.projects} disabled={busy}
              onChange={event => setOptions({ ...options, projects: event.currentTarget.checked })} />
            {t("ERP-Projekte")}
          </label>
          <label>
            <input type="checkbox" checked={options.projects || options.billsOfMaterials} disabled={busy || options.projects}
              onChange={event => setOptions({ ...options, billsOfMaterials: event.currentTarget.checked })} />
            {t("Projektstücklisten und Historie")}
          </label>
          {options.projects && <p>{t("Beim Löschen der ERP-Projekte werden ihre Stücklisten und deren Historie mit gelöscht.")}</p>}
          <label>
            <input type="checkbox" checked={options.mapping} disabled={busy}
              onChange={event => setOptions({ ...options, mapping: event.currentTarget.checked })} />
            {t("Artikel-Mapping")}
          </label>
        </div>}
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
