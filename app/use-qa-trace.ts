"use client";

import { useCallback, useRef, useState } from "react";
import type { QaExchange, QaResponse } from "./qa-trace";

export function useQaTrace() {
  const [enabled, setEnabled] = useState(false);
  const [exchanges, setExchanges] = useState<QaExchange[]>([]);
  const state = useRef({ enabled: false, generation: 0, nextId: 0 });

  const setQaEnabled = useCallback((enabled: boolean) => {
    state.current.enabled = enabled;
    state.current.generation++;
    setEnabled(enabled);
    setExchanges([]);
  }, []);

  const clear = useCallback(() => {
    state.current.generation++;
    setExchanges([]);
  }, []);

  const begin = useCallback((baseUrl: string, path: string, method: string, body: unknown) => {
    if (!state.current.enabled) return;
    const { generation } = state.current;
    const id = ++state.current.nextId;
    let url = path;
    try { url = new URL(path, new URL(baseUrl || "http://localhost:10384").origin).href; } catch { /* The proxy reports the validation error. */ }
    const requestBody = body === undefined || method.toUpperCase() === "GET" ? undefined : JSON.stringify(body, null, 2);
    const startedAt = new Date().toISOString();
    const started = performance.now();
    return (outcome: { response?: QaResponse; error?: string }) => {
      if (state.current.generation !== generation) return;
      const exchange = { id, method, url, requestBody, startedAt, duration: Math.round(performance.now() - started), ...outcome };
      setExchanges(current => [exchange, ...current].slice(0, 20));
      return id;
    };
  }, []);

  return { enabled, exchanges, setQaEnabled, begin, clear };
}
