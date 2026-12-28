"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useLanguage } from "./i18n";

const min = 224;
const max = 760;

export default function ArticlePanels({ profileId, propertiesId, propertiesVisible, children }: {
  profileId: string;
  propertiesId: string;
  propertiesVisible: boolean;
  children: [ReactNode, ReactNode];
}) {
  const { t } = useLanguage();
  const storageKey = `erp-${profileId}-article-properties-width`;
  const container = useRef<HTMLDivElement>(null);
  const position = useRef(272);
  const [width, setWidth] = useState(272);

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(storageKey));
      if (saved >= min && saved <= max) { position.current = saved; setWidth(saved); }
    } catch { /* The default remains usable. */ }
  }, [storageKey]);

  function resize(value: number, save: boolean) {
    const available = container.current?.clientWidth ?? max;
    const next = Math.max(min, Math.min(max, available - 270, Math.round(value)));
    position.current = next;
    setWidth(next);
    if (save) {
      try { localStorage.setItem(storageKey, String(next)); } catch { /* Keep it for this view. */ }
    }
  }

  return <div ref={container} className="article-panels" data-properties={propertiesVisible}
    style={{ "--article-properties-width": `${width}px` } as CSSProperties}>
    {children[0]}
    <div className="article-panel-resize" role="separator" aria-controls={propertiesId} aria-orientation="vertical" hidden={!propertiesVisible}
      tabIndex={0} aria-label={t("Breite der Eigenschaften ändern")} aria-valuenow={width} aria-valuemin={min} aria-valuemax={max}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId) || !container.current) return;
        resize(container.current.getBoundingClientRect().right - event.clientX, false);
      }}
      onLostPointerCapture={() => resize(position.current, true)}
      onKeyDown={event => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        resize(width + (event.key === "ArrowLeft" ? 24 : -24), true);
      }} />
    {children[1]}
  </div>;
}
