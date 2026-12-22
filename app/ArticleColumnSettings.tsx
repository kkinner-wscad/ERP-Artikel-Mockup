"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLanguage } from "./i18n";

export default function ArticleColumnSettings<Column extends string>({ order, visible, defaults, label, onClose, onSave }: {
  order: Column[];
  visible: Column[];
  defaults: Column[];
  label: (key: Column) => string;
  onClose: () => void;
  onSave: (order: Column[], visible: Column[]) => void;
}) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [draftOrder, setDraftOrder] = useState(order);
  const [draftVisible, setDraftVisible] = useState(visible);
  const [moved, setMoved] = useState<{ field: string; position: number } | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function move(column: Column, index: number, direction: -1 | 1) {
    const position = index + direction;
    const next = [...draftOrder];
    [next[index], next[position]] = [next[position], next[index]];
    setDraftOrder(next);
    setMoved({ field: label(column), position: position + 1 });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (draftVisible.length) onSave(draftOrder, draftVisible);
  }

  return <dialog ref={dialog} className="project-details-dialog catalog-columns-dialog" aria-label={t("Spalten anpassen")}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header>
      <div><h2>{t("Spalten anpassen")}</h2><p>{t("Wähle die sichtbaren Spalten. Die Reihenfolge von oben nach unten entspricht der Tabelle von links nach rechts.")}</p></div>
    </header>
    <form onSubmit={submit}>
      <ol className="catalog-columns-list">
        {draftOrder.map((column, index) => <li key={column}>
          <label><input type="checkbox" checked={draftVisible.includes(column)} disabled={column === "erpNumber"}
            onChange={event => setDraftVisible(current => event.target.checked
              ? [...current, column] : current.filter(key => key !== column))} />
            {label(column)}</label>
          <div className="catalog-column-move">
            <button type="button" className="secondary" disabled={index === 0}
              aria-label={t("{field} nach oben verschieben", { field: label(column) })}
              onClick={() => move(column, index, -1)}><span aria-hidden="true">↑</span></button>
            <button type="button" className="secondary" disabled={index === draftOrder.length - 1}
              aria-label={t("{field} nach unten verschieben", { field: label(column) })}
              onClick={() => move(column, index, 1)}><span aria-hidden="true">↓</span></button>
          </div>
        </li>)}
      </ol>
      <p className="catalog-columns-status" aria-live="polite">
        {moved ? t("{field} steht jetzt an Position {position}.", moved) : ""}
      </p>
      <footer>
        <button type="button" className="secondary" onClick={() => {
          setDraftOrder([...defaults, ...order.filter(key => !defaults.includes(key))]);
          setDraftVisible(defaults);
          setMoved(null);
        }}>{t("Standard wiederherstellen")}</button>
        <button type="button" className="secondary" onClick={onClose}>{t("Abbrechen")}</button>
        <button type="submit" className="primary">{t("Anwenden")}</button>
      </footer>
    </form>
  </dialog>;
}
