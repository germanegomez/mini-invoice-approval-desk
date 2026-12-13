"use client";

import { useListMetrics, VisitMetric } from "@/hooks/useListMetrics";
import { useEffect, useState } from "react";
import { RefreshCw, SlidersHorizontal } from "lucide-react";
import { deskContent, secondary } from "./deskStyles";
import { Header } from "./Header";
import { KPIBar } from "./KPIBar";
import { TabsNav } from "./TabsNav";
import { FilterBar } from "./FilterBar";
import { AdvancedFilters, type FilterState } from "./AdvancedFilters";
import { InvoiceTable } from "./InvoiceTable";
import { InvoiceDetailDrawer } from "./InvoiceDetailDrawer";
import { useInvoiceDetailQuery, useInvoicesQuery } from "@/hooks/useInvoices";
import { formatDateTime } from "@/lib/utils";
import type { TabType, DisplayCategory } from "@/types/invoice";

const emptyFilters: FilterState = { processingStage: "", preparationStatus: "", currency: "", issueDateFrom: "", issueDateTo: "" };

export function ApprovalDeskClient({ weeklyReport = false, initialInvoice = null, metricsEnabled = false }: { metricsEnabled?: boolean; weeklyReport?: boolean; initialInvoice?: number | null }) {
  const [tab, setTab] = useState<TabType>("processing");
  const [search, setSearch] = useState("");
  const [settledSearch, setSettledSearch] = useState("");
  const waitingForSearch = search !== "" && search !== settledSearch;
  useEffect(() => {
    const timer = window.setTimeout(() => setSettledSearch(search), 200);
    return () => window.clearTimeout(timer);
  }, [search]);

  const [vendor, setVendor] = useState("");
  const [filters, setFilters] = useState(emptyFilters);
  const [advanced, setAdvanced] = useState(false);
  const [pages, setPages] = useState<string[]>([]);
  const [selectedId, select] = useState<number | null>(initialInvoice);
  const list = useInvoicesQuery({
    tab, search, vendor, cursor: pages.at(-1),
    ...filters, processingStage: filters.processingStage || undefined,
    preparationStatus: filters.preparationStatus || undefined,
  }, !waitingForSearch);
  const [editing, setEditing] = useState(false);
  const detail = useInvoiceDetailQuery(selectedId, editing);
  const failed = !waitingForSearch && list.isError;
  const data = waitingForSearch || failed ? undefined : list.data;
  const rows = data?.data ?? [];
  const groups = data?.stats.categories;
  const loading = !failed && !data;
  const begin = useListMetrics(metricsEnabled, failed ? "error" : loading ? "waiting" : rows.length ? "rows" : "empty", !!list.data);
  let status = "Invoice list loaded.";
  if (failed) status = "Invoice list unavailable.";
  else if (loading) status = "Loading invoices…";
  else if (list.isFetching) status = "Updating invoices…";
  else if (rows.length === 0) status = "No invoices found.";
  const counts: Record<DisplayCategory, number> = { PROCESSING: 0, NEEDS_REVIEW: 0, APPROVED: 0, REJECTED: 0 };
  for (const group of groups ?? []) counts[group.code] = group.count;
  const next = data?.nextCursor;
  function resetPage(update: () => void) { update(); setPages([]); }
  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex flex-col transition-colors duration-150">
      {metricsEnabled && <VisitMetric />}
      <Header weeklyReport={weeklyReport} />

      {/* Main Container */}
      <main className={deskContent}>
        <section aria-label="Key Performance Indicators" className="w-full">
          <KPIBar stats={groups} />
        </section>
        <div className="space-y-2.5 sm:space-y-4 pt-1 sm:pt-2 w-full">
          <TabsNav currentTab={tab} counts={data ? counts : undefined} onTabChange={value => { if (value !== tab) { begin("open"); resetPage(() => setTab(value)); } }} />
          <FilterBar search={search} onSearchChange={value => { begin("search"); resetPage(() => setSearch(value)); }}
            selectedVendor={vendor ? "vendor:" + vendor : "ALL"} onVendorChange={value => { begin("vendor"); resetPage(() => setVendor(value === "ALL" ? "" : value.slice(7))); }}
            vendors={data?.filterOptions.vendors} totalResults={data?.data.length} />
          <div className="flex flex-wrap items-center justify-end gap-2 text-xs font-mono text-zinc-500">
            <span role="status" aria-atomic="true">{status}</span>
            <span>{data && formatDateTime(data.lastUpdatedAt)}</span>
            <button className={secondary} aria-label="Actualizar" title="Actualizar" aria-disabled={waitingForSearch || list.isFetching} onClick={() => { if (!waitingForSearch && !list.isFetching) void list.refetch(); }}><RefreshCw size={14} /></button>
            <button aria-expanded={advanced} aria-controls="advanced-filters" className={secondary} onClick={() => setAdvanced(!advanced)}><SlidersHorizontal size={14} />Filtros avanzados</button>
          </div>
          <div id="advanced-filters" hidden={!advanced}><AdvancedFilters value={filters} options={data?.filterOptions} onChange={value => { begin(); resetPage(() => setFilters(value)); }} /></div>
          <section aria-busy={loading || list.isFetching} aria-label="Invoice List" className="w-full">
            {failed ? <div role="alert" className="rounded-xl border border-rose-500/30 p-6 text-sm text-center">
              <p>Unable to load invoices. Check the database connection and try again.</p>
              <button onClick={() => void list.refetch()} className="mt-3 underline underline-offset-4">Try again</button>
            </div> : <InvoiceTable invoices={rows} selectedInvoiceId={selectedId} isLoading={loading}
              emptyScope={data?.stats.totalCount === 0} onSelectInvoice={invoice => select(invoice.universalRawId)} />}
          </section>
          {!waitingForSearch && (next || pages.length > 0) && <nav aria-label="Paginación" className="flex justify-end gap-2">
            <button className={secondary} disabled={!pages.length} onClick={() => { begin("page"); setPages(history => history.slice(0,-1)); }}>Anterior</button>
            <button className={secondary} disabled={!next} onClick={() => { if (next) { begin("page"); setPages(history => [...history,next]); } }}>Siguiente</button>
          </nav>}
        </div>
      </main>
      <InvoiceDetailDrawer onDirtyChange={setEditing} invoice={detail.data?.data ?? null} isLoading={detail.isLoading} open={selectedId !== null}
        onOpenChange={open => { if (!open) select(null); }}
        onChanged={async () => { await Promise.all([list.refetch(), detail.refetch()]); }} />
      {/* Footer */}
      <footer className="border-t border-zinc-200 dark:border-zinc-900 bg-white/70 dark:bg-zinc-950/80 py-3.5 sm:py-4 text-center text-[11px] sm:text-xs font-mono text-zinc-500 dark:text-zinc-600 transition-colors px-3">
        <p>Mini Invoice Approval Desk &bull; Built by <a className="underline underline-offset-4" href="https://github.com/mussaddiqmahmood7">Mussaddiq Mahmood</a></p>
      </footer>
    </div>
  );
}
