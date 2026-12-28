"use client";

import { useEffect, useState } from "react";
import type { ImportMode } from "./article-import";
import type { ErpProfile } from "./erp-profiles";
import { useLanguage } from "./i18n";
import {
  bomVersionLabel, currentBomVersion, erpBomNumber, erpProjectNumber, readBomHistory, readSavedLists, reportFields,
  type SavedMaterialList,
} from "./material-list";

const pageSize = 25;

export default function ProductStructureWidget({ mode, server, profile, title, onManage }: {
  mode: ImportMode;
  server: string;
  profile: ErpProfile;
  title: string;
  onManage: () => void;
}) {
  const { t } = useLanguage();
  const [lists, setLists] = useState<SavedMaterialList[] | null>(null);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState<number>();
  const available = lists?.filter(list => !list.archived) ?? [];
  const selected = available.find(list => list.id === selectedId) ?? available[0];

  useEffect(() => {
    let active = true;
    readSavedLists(mode, server).then(result => {
      if (active) setLists(result);
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : "Gespeicherte Stücklisten konnten nicht gelesen werden.");
    });
    return () => { active = false; };
  }, [mode, server]);

  return <section className="panel article-structure article-import" aria-labelledby="article-structure-title">
    <header className="article-structure-heading"><h2 id="article-structure-title">{t(title)}</h2></header>
    <div className="article-structure-toolbar">
      {selected && <label>{t("Projektstückliste")}
        <select value={selected.id} onChange={event => setSelectedId(Number(event.target.value))}>
          {available.map(list => <option key={list.id} value={list.id}>
            {list.project.name} · {erpBomNumber(list.id)} · {list.report.name} · {list.report.structureIdentifier || t("Hauptprojekt")}
          </option>)}
        </select>
      </label>}
      <button type="button" className="secondary" onClick={onManage}>{t("Projektstücklisten verwalten")}</button>
    </div>
    {error ? <p className="article-structure-hint" role="alert">{t(error)}</p>
      : lists === null ? <p className="article-structure-hint" role="status">{t("Projektstücklisten werden geladen …")}</p>
      : selected ? <StructurePositions key={selected.id} list={selected} profile={profile} />
      : <p className="article-structure-hint">{t("Für diese Umgebung sind noch keine aktiven Projektstücklisten gespeichert.")}</p>}
  </section>;
}

function StructurePositions({ list, profile }: { list: SavedMaterialList; profile: ErpProfile }) {
  const { t, language } = useLanguage();
  const [limit, setLimit] = useState(pageSize);
  const [history, setHistory] = useState<SavedMaterialList[] | null>(null);
  const [historyError, setHistoryError] = useState("");
  const version = currentBomVersion(list, history ?? []);

  useEffect(() => {
    if (!list.rejected) return;
    let active = true;
    readBomHistory(list.id).then(result => {
      if (active) setHistory(result);
    }).catch(() => {
      if (active) setHistoryError("Die Stücklistenhistorie konnte nicht geladen werden.");
    });
    return () => { active = false; };
  }, [list.id, list.rejected]);

  if (historyError) return <p className="article-structure-hint" role="alert">{t(historyError)}</p>;
  if (!version) return <p className="article-structure-hint" role="status">
    {t(history === null ? "Stücklistenstand wird geladen …" : "Für diese Stückliste gibt es keinen aktiven Stand.")}
  </p>;

  const fields = reportFields.filter(field => version.mapping[field.key]);
  const columns = fields.length + 1;
  return <>
    <div className="import-table-scroll article-structure-table" tabIndex={0} role="region" aria-label={t("Positionen")}>
      <table>
        <thead><tr>
          <th scope="col">{language === "en" && profile.itemNumberEnglish ? profile.itemNumberEnglish : t(profile.itemNumber)}</th>
          {fields.map(field => <th key={field.key} scope="col">{t(field.label)}</th>)}
        </tr></thead>
        <tbody>
          <tr className="article-structure-root"><th scope="row" colSpan={columns}>
            <span className="catalog-part-icon" aria-hidden="true" />
            <strong>{list.project.name}</strong> · {erpProjectNumber(list.projectId)} · {erpBomNumber(list.id)} · {bomVersionLabel(version, profile.id)}
          </th></tr>
          {version.positions.slice(0, limit).map((position, index) => <tr key={index}>
            <td><span className="article-structure-branch" aria-hidden="true" />{position.erpNumber || "–"}</td>
            {fields.map(field => <td key={field.key}>{position[field.key] || "–"}</td>)}
          </tr>)}
        </tbody>
      </table>
    </div>
    <div className="article-structure-footer">
      <span>{Math.min(limit, version.positions.length)} / {version.positions.length} {t("Positionen")}</span>
      {version.positions.length > limit && <button type="button" className="secondary" onClick={() => setLimit(value => value + pageSize)}>{t("Weitere Zeilen anzeigen")}</button>}
    </div>
  </>;
}
