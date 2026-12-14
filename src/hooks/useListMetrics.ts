"use client";

import { useLayoutEffect, useRef } from "react";

type Journey = "open" | "return" | "tab" | "search" | "vendor" | "page";
type Pending = { journey: Journey; start: number; source?: "cache" | "load" };

function transmit(sample: object) {
  void fetch("/api/list-metrics", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(sample), keepalive: true, referrerPolicy: "no-referrer",
  }).catch(() => {});
}

// Module state lives for one browser document, including client-side navigation.
let sampled: boolean | undefined;
let startedObserver = false;
let returnStart: number | undefined;

export function markDeskReturn() {
  returnStart = performance.now();
}

function startVisitObserver() {
  if (startedObserver) return;
  startedObserver = true;
  if (!window.PerformanceObserver?.supportedEntryTypes.includes("event") ||
      !("PerformanceEventTiming" in window) || !("interactionId" in PerformanceEventTiming.prototype)) return;
  const durations = new Map<number, number>();
  const timed = performance as Performance & { interactionCount?: number };
  let baseline = 0;
  let first = Infinity, last = 0;
  function collect(entries: PerformanceEntry[]) {
    for (const entry of entries) {
      const id = (entry as PerformanceEventTiming & { interactionId?: number }).interactionId;
      if (!id) continue;
      first = Math.min(first, id);
      last = Math.max(last, id);
      durations.set(id, Math.max(entry.duration, durations.get(id) ?? 0));
    }
  }
  const observer = new PerformanceObserver(list => collect(list.getEntries()));
  observer.observe({ type: "event", buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
  observer.observe({ type: "first-input", buffered: true });
  function finish() {
    collect(observer.takeRecords());
    if (!durations.size) return;
    const sorted = Array.from(durations.values()).sort((a, b) => b - a);
    const count = timed.interactionCount === undefined ? (last - first) / 7 + 1 : timed.interactionCount - baseline;
    const rank = Math.floor(Math.max(0, count) / 50);
    // Very fast events below the browser reporting threshold may be absent.
    if (rank < sorted.length) transmit({ kind: "inp", ms: Math.round(sorted[rank]) });
    durations.clear();
    first = Infinity;
    last = 0;
    baseline = timed.interactionCount ?? 0;
  }
  window.addEventListener("pagehide", finish);
}

export function useListMetrics(enabled: boolean, result: "waiting" | "error" | "empty" | "rows", hasCachedData: boolean) {
  const current = useRef<Pending | null>(null);
  const initialized = useRef(false);
  useLayoutEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    sampled ??= enabled;
    if (!sampled) return;
    startVisitObserver();
    const start = returnStart;
    current.current = { journey: start === undefined ? "open" : "return", start: start ?? 0 };
    returnStart = undefined;
  }, [enabled]);

  function begin(journey?: Journey) {
    if (!sampled) return;
    const previous = current.current;
    if (previous) transmit({ kind: "journey", journey: previous.journey, outcome: "superseded",
      source: previous.source ?? "load", ms: Math.round(performance.now() - previous.start) });
    current.current = journey ? { journey, start: performance.now() } : null;
  }

  useLayoutEffect(() => {
    const pending = current.current;
    if (!pending) return;
    pending.source ??= hasCachedData ? "cache" : "load";
    if (result === "waiting") return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        if (current.current !== pending) return;
        const ms = Math.round(performance.now() - pending.start);
        transmit({ kind: "journey", journey: pending.journey, source: pending.source, outcome: result, ms,
          ...(result === "error" ? {} : { totalsMs: ms }) });
        current.current = null;
      });
    });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  });
  return begin;
}
