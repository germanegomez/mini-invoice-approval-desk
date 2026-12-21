"use client";

import { ChevronDown } from "lucide-react";
import type { FilterOptions, PreparationStatus, ProcessingStage } from "@/types/invoice";
import { workReasons } from "@/lib/invoices/work-reasons";

export interface FilterState {
  reason?: string;
  processingStage: ProcessingStage | "";
  preparationStatus: PreparationStatus | "";
  currency: string;
  issueDateFrom: string;
  issueDateTo: string;
}

interface AdvancedFiltersProps {
  value: FilterState;
  options?: FilterOptions;
  onChange(value: FilterState): void;
}

const control = "h-9 w-full min-w-0 rounded-md border border-zinc-300 bg-white px-3 text-sm font-medium text-zinc-900 focus:outline-none focus:ring-1 focus:ring-amber-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:[color-scheme:dark]";
const caption = "mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400";
const currencyNames: Record<string, string> = { ARS: "Argentine pesos (ARS)", USD: "US dollars (USD)" };

function statusLabel(code: string) {
  const text = code.replaceAll("_", " ").replace(/\b(ocr|llm|etl)\b/g, word => word.toUpperCase());
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function AdvancedFilters({ value, options, onChange }: AdvancedFiltersProps) {
  const choices = [
    { key: "reason", label: "Reason or outcome", all: "All reasons and outcomes", codes: Object.keys(workReasons), name: (code: string) => workReasons[code] },
    { key: "processingStage", label: "Processing stage", all: "All stages", codes: options?.processingStages, name: statusLabel },
    { key: "preparationStatus", label: "Preparation status", all: "All statuses", codes: options?.preparationStatuses, name: statusLabel },
    { key: "currency", label: "Currency", all: "All currencies", codes: options?.currencies, name: (code: string) => currencyNames[code] ?? code },
  ] as const;

  return <div className="grid gap-x-3.5 gap-y-3 border-t border-zinc-200 p-3 sm:grid-cols-2 sm:p-4 md:grid-cols-3 dark:border-zinc-800">
    {choices.map(({ key, label, all, codes, name }) => {
      const selected = value[key] ?? "";
      const available = new Set<string>(codes);
      if (selected) available.add(selected);
      return <label key={key} className="min-w-0">
        <span className={caption}>{label}</span>
        <span className="relative block">
          <select className={control + " appearance-none pr-8"} value={selected} onChange={e => onChange({ ...value, [key]: e.target.value })}>
            <option value="">{all}</option>
            {Array.from(available, code => <option key={code} value={code}>{name(code)}</option>)}
          </select>
          <ChevronDown aria-hidden="true" size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500" />
        </span>
      </label>;
    })}
    {(["issueDateFrom", "issueDateTo"] as const).map(key =>
      <label key={key} className="min-w-0">
        <span className={caption}>{key === "issueDateFrom" ? "Issue date from" : "Issue date to"}</span>
        <input type="date" className={control} value={value[key]} onChange={e => onChange({ ...value, [key]: e.target.value })} />
      </label>
    )}
  </div>;
}
