"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { endpointRequest, type ApiEndpoint } from "./api-catalog";
import { useLanguage } from "./i18n";
import { reportDataPath } from "./material-list";
import type { QaExchange } from "./qa-trace";
import "./qa-workspace.css";

type Props = {
  endpoints: ApiEndpoint[];
  exchanges: QaExchange[];
  environment: "mock" | "live";
  address: string;
  run: (path: string, method: string, body?: unknown) => Promise<{ traceId?: number }>;
  onClear: () => void;
  onClose: () => void;
  onDisable: () => void;
};

function endpointKey(endpoint: ApiEndpoint) {
  return `${endpoint.method} ${endpoint.path}`;
}

export default function QaWorkspace({ endpoints, exchanges, environment, address, run, onClear, onClose, onDisable }: Props) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"trace" | "console">("trace");
  const [selectedId, setSelectedId] = useState<number>();
  const [filter, setFilter] = useState("");
  const [operation, setOperation] = useState<ApiEndpoint>();
  const [path, setPath] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  const selected = exchanges.find(item => item.id === selectedId) ?? exchanges[0];
  const filtered = endpoints.filter(item => `${endpointKey(item)} ${item.tag}`.toLowerCase().includes(filter.trim().toLowerCase()));
  const hasBody = Boolean(operation && !["GET", "DELETE"].includes(operation.method) && path.split("?", 1)[0] !== reportDataPath);

  function choose(key: string) {
    const endpoint = endpoints.find(item => endpointKey(item) === key);
    setOperation(endpoint);
    if (!endpoint) return;
    const example = endpointRequest(endpoint);
    setPath(example.path);
    setBody(example.body);
    setError("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!operation || sending || environment !== "live") return;
    setSending(true);
    setError("");
    try {
      if (/\{[^}]+\}/.test(path)) throw new Error(t("Ersetze die Platzhalter im Anfragepfad."));
      const requestBody: unknown = hasBody && body.trim() ? JSON.parse(body) : undefined;
      const result = await run(path.trim(), operation.method, requestBody);
      setSelectedId(result.traceId);
      setTab("trace");
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setSending(false); }
  }

  return <dialog ref={dialog} className="qa-workspace" aria-labelledby="qa-heading"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header>
      <h2 id="qa-heading">{t("QA-Bereich")}</h2>
      <button type="button" className="secondary" onClick={onDisable}>{t("QA-Modus deaktivieren")}</button>
      <button type="button" className="secondary" onClick={onClose}>{t("Zurück zum ERP-Mockup")}</button>
    </header>
    <div className="qa-content">
      <div className="qa-tabs" role="group" aria-label={t("QA-Bereich")}>
        <button type="button" className="secondary" aria-pressed={tab === "trace"} onClick={() => setTab("trace")}>{t("API-Protokoll")}</button>
        <button type="button" className="secondary" aria-pressed={tab === "console"} onClick={() => setTab("console")}>{t("API-Konsole")}</button>
      </div>
      {tab === "trace" ? <>
        <div className="qa-toolbar">
          <p>{t("Letzte 20 Live-Aufrufe dieser Browser-Sitzung")}</p>
          <button type="button" className="secondary" disabled={!exchanges.length} onClick={onClear}>{t("Protokoll leeren")}</button>
        </div>
        {selected ? <div className="qa-inspector">
          <div className="qa-exchanges" aria-label={t("API-Aufrufe")}>
            {exchanges.map(exchange => <button key={exchange.id} type="button" className="secondary" aria-pressed={selected.id === exchange.id}
              onClick={() => setSelectedId(exchange.id)}>
              <strong>{exchange.method} · {exchange.response?.status ?? t("Fehler")}</strong>
              <code>{exchange.url}</code>
            </button>)}
          </div>
          <ExchangeDetails key={selected.id} exchange={selected} />
        </div> : <p>{t("Noch keine Live-Aufrufe erfasst. Führe eine Aktion im ERP-Mockup aus oder nutze die API-Konsole.")}</p>}
      </> : <form className="qa-request" onSubmit={submit}>
        <p><strong>ELECTRIX</strong> · <code>{address}</code></p>
        {environment !== "live" && <p>{t("Wechsle unter Verbindung in den Live-Modus, um ELECTRIX-Aufrufe auszuführen.")}</p>}
        <label>{t("Endpoint, Methode oder Bereich filtern")}
          <input type="search" value={filter} onChange={event => setFilter(event.target.value)} />
        </label>
        <label>{t("API-Operation")}
          <select value={operation && filtered.includes(operation) ? endpointKey(operation) : ""} onChange={event => choose(event.target.value)}>
            <option value="">{t("Operation auswählen")}</option>
            {filtered.map(item => <option key={endpointKey(item)} value={endpointKey(item)}>
              {endpointKey(item)}{item.contract === "Geplant" ? ` · ${t(item.contract)}` : ""}
            </option>)}
          </select>
        </label>
        {operation && <>
          <p>{t(operation.summary)}</p>
          <label>{t("Request-Pfad inklusive Query-Parameter")}<input value={path} onChange={event => setPath(event.target.value)} required /></label>
          {hasBody && <label>Request Body<textarea spellCheck={false} rows={7} value={body} onChange={event => setBody(event.target.value)} /></label>}
        </>}
        {error && <p role="alert">{t(error)}</p>}
        <button type="submit" className="primary" disabled={!operation || sending || environment !== "live"}>
          {t(sending ? "Wird ausgeführt …" : "Request direkt ausführen")}
        </button>
      </form>}
    </div>
  </dialog>;
}

function ExchangeDetails({ exchange }: { exchange: QaExchange }) {
  const { t } = useLanguage();
  const { method, url, startedAt, duration, requestBody, response, error } = exchange;
  const [copyMessage, setCopyMessage] = useState("");

  return <section className="qa-exchange-detail">
    <h3>Request</h3>
    <code>{method} {url}</code>
    <p>{new Date(startedAt).toLocaleTimeString()} · {duration} ms</p>
    {requestBody !== undefined && <pre>{requestBody}</pre>}
    <h3>Response</h3>
    {response ? <>
      <strong>HTTP {response.status}{response.statusText && " " + response.statusText}</strong>
      <details>
        <summary>{t("Antwort-Header")}</summary>
        <pre>{response.headers.map(([name, value]) => `${name}: ${value}`).join("\n")}</pre>
      </details>
      <div className="qa-toolbar">
        <strong>{t("Original-Response-Body")}</strong>
        <button type="button" className="secondary" disabled={!response.body} onClick={async () => {
          try { await navigator.clipboard.writeText(response.body); setCopyMessage("Response kopiert."); }
          catch { setCopyMessage("Response konnte nicht kopiert werden."); }
        }}>{t("Kopieren")}</button>
      </div>
      {copyMessage && <p role="status">{t(copyMessage)}</p>}
      {response.body ? <pre>{response.body}</pre> : <p>{t("Die Antwort enthält keinen Body.")}</p>}
    </> : <p role="alert">{t("Keine HTTP-Antwort von ELECTRIX verfügbar.")} {error && t(error)}</p>}
  </section>;
}
