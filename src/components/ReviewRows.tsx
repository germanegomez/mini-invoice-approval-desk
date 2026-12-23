"use client";

import { useId, useLayoutEffect, useState, type ReactNode } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, CircleDot } from "lucide-react";

export interface ReviewRow {
  key: string;
  label: string;
  subtitle?: string;
  done?: boolean;
  status?: string;
  content: ReactNode;
}

export function ReviewRows({ rows, alert, fieldCount, onActiveChange }: {
  rows: ReviewRow[]; alert?: string; fieldCount?: number; onActiveChange?(field: string | null): void;
}) {
  const id = useId();
  const pending = rows.filter(row => !row.done);
  const [selection, select] = useState<{ key: string | null; pending: string } | null>(null);
  const pendingKeys = JSON.stringify(pending.map(row => row.key));
  const active = selection?.pending === pendingKeys ? selection.key : pending.length === 1 ? pending[0].key : null;
  const activePending = pending.some(row => row.key === active) ? active : null;
  useLayoutEffect(() => { onActiveChange?.(activePending); }, [activePending,onActiveChange]);
  return <section aria-label="Invoice verification" className="overflow-hidden rounded-xl border border-zinc-200 bg-white text-sm dark:border-zinc-800 dark:bg-zinc-900/60">
    <header className="space-y-1 px-4 py-3">
      <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">Invoice verification</h3>
      <p role="status" className="text-lg font-semibold tracking-tight">
        <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400">{fieldCount ?? pending.length}</span>
        {fieldCount !== undefined ? (fieldCount === 1 ? " field to verify" : " fields to verify") : (pending.length === 1 ? " pending review" : " pending reviews")}
      </p>
      {fieldCount !== undefined && <p className="text-xs text-zinc-600 dark:text-zinc-400">Compare these extracted values with the original. Each scored below 95% confidence.</p>}
    </header>
    <ul className="divide-y divide-zinc-200 border-t border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
      {rows.map((row, i) => {
        const expanded = active === row.key;
        const Icon = row.done ? CheckCircle2 : CircleDot;
        const Chevron = expanded ? ChevronDown : ChevronRight;
        return <li key={row.key}>
          <button type="button" id={id+"-toggle-"+i} aria-controls={id+"-panel-"+i} aria-expanded={expanded}
            onClick={() => select({ key: expanded ? null : row.key, pending: pendingKeys })}
            className={`flex w-full items-center gap-2.5 border-l-2 px-3.5 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-500 ${expanded ? "border-l-amber-500 bg-amber-500/10" : "border-l-transparent hover:bg-zinc-50 dark:hover:bg-zinc-800/50"}`}>
            <Icon size={15} aria-hidden="true" className={row.done ? "text-emerald-600" : "text-amber-500"}/>
            <span className="min-w-0 flex-1 font-semibold">{row.label}{row.subtitle && <small className="block break-words text-xs font-normal text-zinc-500 dark:text-zinc-400">{row.subtitle}</small>}</span>
            <span className={`font-mono text-[10px] uppercase ${row.done ? "text-emerald-700 dark:text-emerald-400" : "text-amber-800 dark:text-amber-400"}`}>{row.status ?? "Pending"}</span>
            <Chevron size={14} aria-hidden="true" className="shrink-0 text-zinc-500"/>
          </button>
          <div hidden={!expanded} id={id+"-panel-"+i} aria-labelledby={id+"-toggle-"+i}
            onFocusCapture={() => onActiveChange?.(row.done ? null : row.key)}
            className="space-y-3 border-t border-zinc-200 bg-zinc-50 p-4 text-xs leading-relaxed text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-300">{row.content}</div>
        </li>;
      })}
    </ul>
    {alert && <p role="alert" className="px-4 py-3 text-xs text-rose-700 dark:text-rose-400">{alert}</p>}
  </section>;
}
