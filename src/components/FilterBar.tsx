"use client";

import React from "react";
import { ChevronDown, Search, SlidersHorizontal, X } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";

interface FilterBarProps {
  search: string;
  onSearchChange: (search: string) => void;
  selectedVendor: string;
  onVendorChange: (vendor: string) => void;
  vendors?: string[];
  expanded: boolean;
  activeCount: number;
  onToggle: () => void;
}

export function FilterBar({
  search,
  onSearchChange,
  selectedVendor,
  onVendorChange,
  vendors,
  expanded,
  activeCount,
  onToggle,
}: FilterBarProps) {
  const hasActiveFilters = search.length > 0 || (selectedVendor && selectedVendor !== "ALL");

  const clearFilters = () => {
    onSearchChange("");
    onVendorChange("ALL");
  };

  return (
    <div className="grid items-center gap-2.5 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,23%)_auto] sm:px-4">
      {/* Search Input */}
      <div className="relative flex-1 min-w-0">
        <div className="absolute inset-y-0 left-0 pl-2.5 sm:pl-3 flex items-center pointer-events-none">
          <Search className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-zinc-400 dark:text-zinc-500" />
        </div>
        <input
          maxLength={100}
          type="search"
          aria-label="Search invoices by number or vendor"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search invoice number or vendor"
          className="block h-9 w-full rounded-md border border-zinc-300 bg-white pl-9 pr-8 text-sm placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500 dark:border-zinc-800 dark:bg-zinc-950 dark:placeholder:text-zinc-400"
        />
        {search && (
          <button
            aria-label="Clear search"
            onClick={() => onSearchChange("")}
            className="absolute inset-y-0 right-0 pr-2 sm:pr-2.5 flex items-center text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Shadcn Vendor Select Dropdown */}
      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <Select value={selectedVendor} onValueChange={onVendorChange}>
            <SelectTrigger aria-label="Filter by vendor" className="font-sans text-sm">
              <SelectValue>{selectedVendor === "ALL" ? `All vendors (${vendors?.length ?? "—"})` : selectedVendor.slice(7)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All vendors ({vendors?.length ?? "—"})</SelectItem>
              {vendors?.map((v) => (
                <SelectItem key={v} value={"vendor:" + v}>
                  {v}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Clear Filter Button */}
        {hasActiveFilters && (
          <button
            onClick={clearFilters}
            className="px-2 sm:px-2.5 py-1.5 sm:py-2 text-xs font-mono text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 rounded-md border border-zinc-300 dark:border-zinc-700 transition-colors whitespace-nowrap"
            title="Clear search and vendor"
          >
            Clear
          </button>
        )}
      </div>

      <button type="button" aria-expanded={expanded} aria-controls="advanced-filters" onClick={onToggle}
        className={`inline-flex h-9 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium focus-visible:outline-amber-500 ${expanded || activeCount
          ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-400"
          : "border-zinc-300 bg-white hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:bg-zinc-800"}`}>
        <SlidersHorizontal size={15} /> Advanced filters{activeCount > 0 && ` (${activeCount})`}
        <ChevronDown size={14} className={expanded ? "rotate-180" : ""} />
      </button>
    </div>
  );
}
