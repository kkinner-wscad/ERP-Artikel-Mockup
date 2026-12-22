"use client";

import { useState } from "react";
import { useLanguage } from "./i18n";

const headings = { success: "Erfolgreich", warning: "Achtung", error: "Fehler", info: "Information" } as const;
const symbols = { success: "✓", warning: "!", error: "!", info: "i" } as const;

export default function ResponseNotice({ tone, text, inline = false, onDismiss }: {
  tone: keyof typeof headings;
  text: string;
  inline?: boolean;
  onDismiss?: () => void;
}) {
  const { t } = useLanguage();
  const [dismissedText, setDismissedText] = useState("");
  if (!text || dismissedText === text) return null;
  return <div className={`response-notice response-notice-${tone}${inline ? " response-notice-inline" : ""}`}>
    <span className="response-notice-symbol" aria-hidden="true">{symbols[tone]}</span>
    <div role={tone === "error" ? "alert" : "status"} aria-atomic="true">
      <strong>{t(headings[tone])}</strong>
      <p>{text}</p>
    </div>
    <button type="button" className="response-notice-dismiss" aria-label={t("Meldung schließen")}
      onClick={onDismiss ?? (() => setDismissedText(text))}>×</button>
  </div>;
}
