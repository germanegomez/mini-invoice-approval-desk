"use client";

import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { workReasons } from "@/lib/invoices/work-reasons";
import { ExtractionReviewPanel } from "./ExtractionReviewPanel";
import { SupplierFieldReview } from "./SupplierFieldReview";
import { OriginalPreview } from "./OriginalPreview";
import * as Dialog from "@radix-ui/react-dialog";
import { ClassificationEditor, type DraftHandle } from "./ClassificationEditor";
import { secondaryButton } from "./BulkClassification";
import type { InvoiceDetail } from "@/types/invoice";
import { currencyLabel, formatCurrency, formatDate, formatDateTime, formatItemQuantity } from "@/lib/utils";
import { StatusBadge, DuplicateBadge } from "./StatusBadge";
import { TaskActionPanel } from "./TaskActionPanel";
import { InvoiceHistoryTimeline } from "./InvoiceHistoryTimeline";
import { InvoiceTotal } from "./InvoiceTotal";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "./ui/sheet";
import { ExternalLink, Eye, FileText, X } from "lucide-react";

function subscribeDesktop(callback: () => void) {
  const media = window.matchMedia("(min-width: 768px)");
  media.addEventListener("change",callback);
  return () => media.removeEventListener("change",callback);
}

function withoutTestPrefix(value: string | null) {
  return value?.replace(/^SYNTHETIC · /, "") ?? null;
}

export function InvoiceDetailDrawer({ invoice: source, open, onOpenChange, isLoading, onChanged, onDirtyChange, onSelectInvoice }: {
  onSelectInvoice(id: number): void;
  invoice: InvoiceDetail | null;
  open: boolean;
  onOpenChange(open: boolean): void;
  isLoading: boolean;
  onDirtyChange(dirty: boolean): void;
  onChanged(): Promise<void> | void;
}) {
  const editor = useRef<DraftHandle>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const lastField = useRef<HTMLElement | null>(null);
  const [previewFor, setPreviewFor] = useState<string | null>(null);
  const originalUrl = source?.hasOriginal ? `/api/invoices/${source.universalRawId}/original` : null;
  const revisionKey = open && originalUrl ? originalUrl + "#" + source?.extractionRevision : null;
  const [notice, setNotice] = useState<{ id: number; message: string } | null>(null);
  const [hiddenFor, setHiddenFor] = useState<string | null>(null);
  const desktop = useSyncExternalStore(subscribeDesktop, () => window.matchMedia("(min-width: 768px)").matches, () => false);
  const review = source?.extractionReview;
  const pendingApproval = ["send_to_sector", "sector_approval", "direction_approval"].includes(source?.workReason ?? "");
  const fields = review?.current && !review.referral && review.status === "pending" &&
    review.points?.some(p => p.field_key !== "document") ? review.points : null;
  const caseKey = fields && revisionKey ? revisionKey + ":" + fields[0].case_instance : null;
  const [picked, setPicked] = useState<{ scope: string; field: string } | null>(null);
  const [withheld, setWithheld] = useState<{ scope: string; fields: string[] } | null>(null);
  function withholdOriginal(field: string, hold: boolean) {
    if (!caseKey) return;
    setWithheld(previous => {
      const fields = previous?.scope === caseKey ? previous.fields : [];
      if (hold) return fields.includes(field) ? previous : {scope:caseKey, fields:[...fields,field]};
      if (!fields.includes(field)) return previous;
      return {scope:caseKey, fields:fields.filter(key=>key!==field)};
    });
  }
  const selectField = useCallback((field: string | null) => {
    setPicked(field && caseKey ? {scope:caseKey,field} : null);
  }, [caseKey]);
  const current = picked && caseKey && picked.scope === caseKey &&
    !(withheld?.scope === caseKey && withheld.fields.includes(picked.field)) && fields?.some(p => p.field_key === picked.field &&
    ["pending","illegible","difference","propose","absent"].includes(p.state) && !(p.state === "absent" && p.absent_allowed)) ? picked.field : null;
  const index = review?.locations?.revision === source?.extractionRevision ? review?.locations : null;
  const location = current ? index?.fields[current] : undefined;
  const fileHash = location?.fileHash ?? index?.fileHash;
  const selection = current ? {fileHash,location} : undefined;
  const selectedOriginalUrl = originalUrl && current && index && location?.printedPage
    ? originalUrl+"?"+new URLSearchParams({revision:String(index.revision),field:current}) : originalUrl;
  const positioned = current && index && location && fileHash && originalUrl ? {
    fileHash, page:location.page, printedPage:location.printedPage,
    src:originalUrl+"/page?"+new URLSearchParams({revision:String(index.revision),field:current,
      sha256:fileHash,page:String(location.page)}),
  } : undefined;
  const preview = Boolean(revisionKey && (previewFor === revisionKey || (desktop && (fields || (review?.current && !review.referral && review.status === "pending" && review.criticalFields?.length)) && hiddenFor !== revisionKey)));
  function closePreview() {
    setHiddenFor(revisionKey);
    setPreviewFor(null);
    const field = lastField.current;
    requestAnimationFrame(() => (field?.isConnected ? field : toggle.current)?.focus({ preventScroll: true }));
  }
  const [nextAction, setNextAction] = useState<(() => void) | null>(null);
  const [saving, setSaving] = useState(false);
  // The review generator reserves this filename pattern and an all-zero recipient CUIT.
  const isTest = source?.receiverTaxId === "00000000000" && /^TEST-SYNTHETIC-[1-9]\d*\.pdf$/.test(source.fileName);
  const invoice = isTest ? {
    ...source,
    issuerName: withoutTestPrefix(source.issuerName),
    items: source.items.map(item => ({ ...item, description: withoutTestPrefix(item.description) })),
  } : source;
  function guard(action: () => void) {
    if (editor.current?.busy) return;
    if (editor.current?.dirty) setNextAction(() => action);
    else action();
  }
  const onClose = () => guard(() => { setPreviewFor(null); setHiddenFor(null); setNotice(null); onOpenChange(false); });
  const accounting = invoice?.task?.stage === "accounting_classification";
  const canEdit = accounting && invoice.allowedActions.some(action => action === "classification.save" || action === "classification.complete");
  const taskPanel = invoice && <TaskActionPanel key={invoice.task?.id ?? "none"} invoice={invoice} guard={guard} onChanged={onChanged} />;
  const money = (value: string | null) => invoice?.currency ? formatCurrency(value, invoice.currency) : "—";

  return (
      <Sheet open={open} onOpenChange={value => { if (!value) onClose(); }}>
        <SheetContent
          onEscapeKeyDown={event => {
            if (preview) { event.preventDefault(); closePreview(); return; }
            if (document.activeElement?.matches('input[role="combobox"][aria-expanded="true"]')) event.preventDefault();
          }}
          side="right"
          className={`top-0 right-0 h-[100dvh] max-h-[100dvh] w-full ${preview ? "sm:max-w-full md:w-[96vw] md:max-w-[1240px]" : "sm:max-w-xl md:max-w-2xl"} bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex flex-col gap-0 p-0 overflow-hidden`}
        >
          <SheetDescription className="sr-only">Review current invoice details and available actions.</SheetDescription>
          {/* Fixed Drawer Header (shrink-0) */}
          <header className={`px-3.5 sm:px-6 py-3 sm:py-4 bg-zinc-50 dark:bg-zinc-900/95 ${preview ? "hidden md:flex" : "flex"} items-center justify-between shrink-0`}>
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="p-1.5 sm:p-2 rounded-lg bg-zinc-200 dark:bg-zinc-800 text-amber-500 border border-zinc-300 dark:border-zinc-700 shrink-0">
                <FileText className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <SheetTitle className="text-sm sm:text-lg font-bold font-mono tracking-tight text-zinc-900 dark:text-white truncate">
                    {[invoice?.pointOfSale, invoice?.documentNumber].filter(Boolean).join("-") || "Invoice details"}
                  </SheetTitle>
                  {invoice && <StatusBadge status={invoice.processingLabel ?? (pendingApproval ? "PENDING_APPROVAL" : invoice.workReason === "await_document" ? "AWAITING_DOCUMENT" : invoice.category)} size="sm" />}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  <span className="min-w-0 break-words font-medium text-zinc-700 dark:text-zinc-300">{invoice?.issuerName ?? "—"}</span>
                  {isTest && <span className="rounded border border-zinc-300 px-1.5 py-0.5 text-[10px] text-zinc-600 dark:border-zinc-600 dark:text-zinc-300">Factura de prueba</span>}
                </div>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors shrink-0"
              aria-label="Close drawer"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </header>
          {invoice?.associatedInvoice && <div className="border-b border-zinc-200 px-4 py-2 text-sm dark:border-zinc-800">
            <span className="mr-2 font-medium">Associated invoice</span>
            {invoice.associatedInvoice.targetId === null ? invoice.associatedInvoice.printed :
              <a className="underline underline-offset-4" href={`/?invoice=${invoice.associatedInvoice.targetId}`}
                onClick={event => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  const id = invoice.associatedInvoice?.targetId;
                  if (id != null) guard(() => onSelectInvoice(id));
                }}>{invoice.associatedInvoice.printed}</a>}
          </div>}
          {invoice && <div className={`${preview ? "hidden md:flex" : "flex"} shrink-0 items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 px-3.5 pb-3 sm:pl-[76px] dark:bg-zinc-900 text-xs font-semibold`}>
            {originalUrl ? <>
              <button ref={toggle} aria-expanded={preview} onClick={() => preview ? closePreview() : setPreviewFor(revisionKey)}
                className="inline-flex items-center gap-2 rounded-md border border-amber-400 bg-amber-50 px-3 py-2 text-amber-900"><Eye size={16}/>{preview ? "Hide preview" : "Preview original"}</button>
              <a href={selectedOriginalUrl ?? originalUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-md border border-zinc-300 dark:border-zinc-700 px-3 py-2"><ExternalLink size={15}/>Open original</a>
            </> : <span role="status">Original unavailable</span>}
          </div>}
          <div className="flex min-h-0 flex-1">
          {preview && selectedOriginalUrl && <OriginalPreview key={revisionKey} url={selectedOriginalUrl} page={positioned} selection={selection} close={closePreview}/>}

          {!invoice && <p role="status" className="p-4 text-sm text-zinc-500">{isLoading ? "Loading invoice details..." : "Unable to load invoice details."}</p>}
          {invoice && <div key="detail" onFocusCapture={event => {
            if (event.target.matches("input, select, textarea, button, [role=combobox]")) lastField.current = event.target;
          }} className={`${preview ? "hidden md:block" : ""} min-w-0 flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 sm:px-6 py-3.5 sm:py-6 space-y-4 sm:space-y-6`}>
            {invoice.processingStage === "linked_duplicate" && <DuplicateBadge />}
            {notice?.id===invoice.universalRawId && <p role="status" className="rounded-lg border p-3 text-sm font-semibold">{notice.message}</p>}
            {fields && review && <SupplierFieldReview key={fields[0].case_instance+"-"+review.revision}
              invoice={invoice} review={review} points={fields} guard={guard} onChanged={onChanged} onActiveChange={selectField}
              withholdOriginal={withholdOriginal}
              onPlacement={(location, reason) => {
                const tab = location.charAt(0).toUpperCase()+location.slice(1);
                const message = location==="automatic" ? "Processing · Automatic revalidation" : tab+" · "+(workReasons[reason] ?? reason);
                setNotice({id:invoice.universalRawId,message});
              }}
              openOriginal={() => setPreviewFor(revisionKey)} />}
            {!fields && review?.status === "pending" && <ExtractionReviewPanel key={`${invoice.universalRawId}-${review.revision}`}
              invoice={invoice} review={review} guard={guard} onChanged={onChanged} />}
            {/* Vendor & General Metadata Grid */}
            <div className="grid grid-cols-2 gap-2.5 sm:gap-4 p-3 sm:p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 text-xs">
              <div>
                <span className="text-[10px] sm:text-[11px] font-mono uppercase text-zinc-500">Tax Registration</span>
                <p className="text-xs font-mono text-zinc-800 dark:text-zinc-300 mt-0.5">
                  {invoice.issuerTaxId || "—"}
                </p>
              </div>
              <div>
                <span className="text-[10px] sm:text-[11px] font-mono uppercase text-zinc-500">Currency</span>
                <p className="mt-0.5 font-mono text-xs font-semibold text-zinc-800 dark:text-zinc-300">{currencyLabel(invoice.currency)}</p>
              </div>

              <div className="border-t border-zinc-200 dark:border-zinc-800/80 pt-2 sm:pt-3">
                <span className="text-[10px] sm:text-[11px] font-mono uppercase text-zinc-500">Issue date</span>
                <p className="text-xs font-mono text-zinc-800 dark:text-zinc-300 mt-0.5">{formatDate(invoice.issueDate)}</p>
              </div>

              <div className="border-t border-zinc-200 dark:border-zinc-800/80 pt-2 sm:pt-3">
                <span className="text-[10px] sm:text-[11px] font-mono uppercase text-zinc-500">Due date</span>
                <p className="text-xs font-mono text-zinc-800 dark:text-zinc-300 mt-0.5">{formatDate(invoice.dueDate)}</p>
              </div>
            </div>

            {invoice.issuerTradeName && <p className="text-xs">Trade name · {invoice.issuerTradeName}</p>}
            {invoice.issuerActivityStart && <p className="text-xs">Issuer business start date · {formatDate(invoice.issuerActivityStart)}</p>}

            {accounting && taskPanel}
            {canEdit ? <ClassificationEditor key={[invoice.universalRawId, invoice.extractionRevision, invoice.task?.id].join("-")}
              ref={editor} invoice={invoice} onChanged={onChanged} onDirtyChange={onDirtyChange} /> : <div className="space-y-2 sm:space-y-3">
              <h3 className="text-[11px] sm:text-xs font-mono uppercase tracking-wider font-bold text-zinc-500 dark:text-zinc-400">
                Itemized Line Items ({invoice.items?.length || 0})
              </h3>

              <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40">
                <div className="overflow-x-auto w-full">
                  <table className="min-w-full divide-y divide-zinc-200 dark:divide-zinc-800 text-[11px] sm:text-xs">
                    <thead className="bg-zinc-50 dark:bg-zinc-950 text-zinc-500 dark:text-zinc-400 font-mono text-[10px] uppercase">
                      <tr>
                        <th className="py-2 pl-3 pr-2 text-left">Description</th>
                        <th className="px-2 py-2 text-right">Qty</th>
                        <th className="py-2 pl-2 pr-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800/60 font-mono">
                      {invoice.items && invoice.items.length > 0 ? (
                        invoice.items.map((item) => (
                          <tr key={item.lineNumber} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                            <td className="py-2 pl-3 pr-2 text-zinc-800 dark:text-zinc-200 font-sans text-[11px] sm:text-xs">
                              {item.description ?? "—"}
                              <small className="block text-zinc-500">{["Line " + item.lineNumber, item.code].filter(Boolean).join(" · ")}</small>
                              <small className="block text-zinc-500">{[item.costCenter,item.subCostCenter,item.accountingAccount].filter(Boolean).join(" · ")}</small>
                            </td>
                            <td className="px-2 py-2 text-right text-zinc-600 dark:text-zinc-400 tabular-nums">
                              {formatItemQuantity(item.quantity, item.unit)}
                            </td>
                            <td className="py-2 pl-2 pr-3 text-right text-zinc-900 dark:text-zinc-100 font-bold tabular-nums">
                              {money(item.totalWithVat ?? item.subtotal)}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={3} className="py-4 text-center text-zinc-500">
                            No itemized lines recorded
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <InvoiceTotal>{money(invoice.totalAmount)}</InvoiceTotal>
              </div>
            </div>}
            {!accounting && taskPanel}
            <InvoiceHistoryTimeline key={invoice.universalRawId} events={invoice.history} currentRevision={invoice.extractionRevision}
              invoiceNumber={[invoice.pointOfSale, invoice.documentNumber].filter(Boolean).join("-")} />
            <details className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 text-xs font-mono">
              <summary className="cursor-pointer">Technical details</summary>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 break-words">
                <dt>ID / revision</dt><dd>{invoice.universalRawId} / {invoice.extractionRevision}</dd>
                <dt>File</dt><dd>{invoice.fileName}</dd>
                <dt>Document</dt><dd>{[invoice.documentType, invoice.invoiceLetter].filter(Boolean).join(" ") || "—"}</dd>
                <dt>Recipient</dt><dd>{[invoice.receiverName, invoice.receiverTaxId].filter(Boolean).join(" · ") || "—"}</dd>
                <dt>Processing</dt><dd>{invoice.processingStage}</dd>
                <dt>Preparation</dt><dd>{invoice.preparationStatus}</dd>
                {invoice.humanOutcome && <><dt>Closure code</dt><dd>{invoice.humanOutcome.outcome}</dd></>}
                <dt>Classification complete</dt><dd>{invoice.classificationComplete ? "Yes" : "No"}</dd>
                <dt>Updated</dt><dd>{formatDateTime(invoice.updatedAt)}</dd>
              </dl>
              {review && <div className="mt-3 space-y-1 border-t border-zinc-200 pt-3 [overflow-wrap:anywhere] dark:border-zinc-800">
                <h4 className="font-semibold">Extraction diagnostics · Revision {review.revision}</h4>
                {review.warnings.map((warning, i) => <p key={i}>{typeof warning === "string" ? warning : JSON.stringify(warning)}</p>)}
                {review.observedFields.map(field => <p key={field}><code>{field}</code></p>)}
              </div>}
            </details>
          </div>}
          </div>
          <Dialog.Root open={nextAction !== null} onOpenChange={value => { if (!value && !saving) setNextAction(null); }}>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/50" />
              <Dialog.Content className="fixed left-1/2 top-1/2 z-[61] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 space-y-3 rounded-xl border border-zinc-300 bg-white p-4 text-zinc-900 shadow-xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-white">
                <Dialog.Title className="font-bold">Cambios sin guardar</Dialog.Title>
                <Dialog.Description className="text-sm">Podés guardar la clasificación en borrador antes de continuar.</Dialog.Description>
                <div className="flex flex-wrap gap-2">
                  <button className={secondaryButton} disabled={saving} onClick={() => setNextAction(null)}>Seguir editando</button>
                  {invoice?.allowedActions.includes("classification.save") && <button className={secondaryButton} disabled={saving} onClick={async () => {
                    setSaving(true);
                    const saved = await editor.current?.save();
                    setSaving(false); setNextAction(null); if (saved) nextAction?.();
                  }}>Guardar y continuar</button>}
                  <button className={secondaryButton} disabled={saving} onClick={() => {
                    editor.current?.discard(); setNextAction(null); nextAction?.();
                  }}>Descartar y continuar</button>
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </SheetContent>
      </Sheet>
  );
}
