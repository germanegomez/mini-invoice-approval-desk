"use client";

import { useRef, useState } from "react";
import { CriticalConfidenceReview } from "./CriticalConfidenceReview";
import { ReviewRows } from "./ReviewRows";
import { fieldName } from "@/lib/invoices/review-labels";
import type { ExtractionReview, InvoiceDetail, SupplierFieldPoint } from "@/types/invoice";
import { secondaryButton } from "./BulkClassification";

const rates = [
  ["iva_0", "0"], ["iva_2_5", "2.5"], ["iva_5", "5"], ["iva_10_5", "10.5"], ["iva_21", "21"], ["iva_27", "27"],
];

const sectionLabel = "font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400";
const primaryButton = "rounded-md bg-amber-500 px-3 py-2 text-xs font-semibold text-black hover:bg-amber-400 focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-50";
const fieldInput = "mt-1 block w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 font-mono text-sm text-zinc-900 focus-visible:outline-amber-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";

function resolved(point: SupplierFieldPoint) {
  return point.state === "regularize" || point.state === "match" || point.state === "correct" || (point.state === "absent" && point.absent_allowed === true);
}

function formatValue(value: SupplierFieldPoint["read_value"]) {
  if (value === null) return "No extracted value";
  if (typeof value !== "object") return String(value);
  return rates.filter(([key]) => value[key] != null && value[key] !== "")
    .map(([key, label]) => label + " % · " + value[key]).join(" / ") || "No extracted value";
}

function fieldStatus(point: SupplierFieldPoint, posted: boolean) {
  switch (point.state) {
    case "match": return "Matched";
    case "correct": return "Corrected";
    case "regularize": return "Resolved by Accounting";
    case "propose": return "Correction awaiting confirmation";
    case "difference": return posted ? "With Accounting" : "In correction";
    case "absent": return point.absent_allowed ? "Absence confirmed" : "Missing · pending";
    case "illegible": return "Illegible · pending";
    default: return "Pending";
  }
}

function FieldForm({ point, send, busy, review, critical }: {
  point: SupplierFieldPoint; busy: boolean; review: ExtractionReview; critical: boolean;
  send(action: SupplierFieldPoint["state"], value?: string, reason?: string): void;
}) {
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const referred = point.state === "difference" || point.state === "propose";
  const proposal = review.fieldActivity?.[point.field_key]?.proposal;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [taxes, setTaxes] = useState<Record<string,string>>(() =>
    Object.fromEntries(rates.map(([key]) => [key, typeof point.read_value === "object" ? point.read_value?.[key] ?? "" : ""])));
  const vat = point.field_key === "/subtotales_iva";
  const amounts = Object.fromEntries(Object.entries(taxes).filter(([,v]) => v.trim()).map(([k,v]) => [k,v.trim().replace(",",".")]));
  const numeric = /\/(precio_unitario|cantidad|subtotal|importe_total|importe_otros_tributos)$/.test(point.field_key);
  if (point.field_key === "document") return <fieldset disabled={busy} className="flex flex-wrap gap-2">
    <button className={primaryButton} onClick={() => send("match")}>Confirm document review</button>
    <button className={secondaryButton} onClick={() => send("illegible")}>Illegible</button>
  </fieldset>;
  if (referred && review.posted) return review.fieldAccounting ? <fieldset disabled={busy} className="space-y-2">
    <label className="block">Accounting resolution<textarea className={fieldInput} maxLength={1000}
      value={reason} onChange={e => setReason(e.target.value)}/></label>
    <label className="block">Supporting reference<input className={fieldInput} maxLength={1000}
      value={reference} onChange={e => setReference(e.target.value)}/></label>
    <button className={secondaryButton} disabled={!reason.trim() || !reference.trim()}
      onClick={() => send("regularize", reference.trim(), reason.trim())}>Resolve field</button>
  </fieldset> : null;
  return <fieldset disabled={busy} className="space-y-2">
    {!referred && <div className="flex flex-wrap gap-2">
      {point.read_value !== null && <button className={primaryButton} onClick={() => send("match")}>Matches</button>}
      <button className={secondaryButton} aria-expanded={reporting} onClick={() => { setReporting(!reporting); setEditing(false); }}>Report difference</button>
    </div>}
    {reporting && !referred && <div className="space-y-2">
      <label className="block">How does the original differ?<textarea className={fieldInput} maxLength={1000}
        value={reason} onChange={e => setReason(e.target.value)}/></label>
      <button className={primaryButton} disabled={!reason.trim()} onClick={() => send("difference", undefined, reason.trim())}>
        {review.posted ? "Send to Accounting" : "Send to correction"}</button>
      <button className={secondaryButton} onClick={() => setReporting(false)}>Cancel</button>
    </div>}
    {!review.posted && (referred || !critical) && <div className="flex flex-wrap gap-2">
      <button className={secondaryButton} aria-expanded={editing} onClick={() => { setEditing(!editing); setReporting(false); }}>
        {referred ? "Propose correction" : point.read_value === null ? "Enter value" : "Correct value"}</button>
      {!referred && <><button className={secondaryButton} onClick={() => send("absent")}>Missing from original</button>
        <button className={secondaryButton} onClick={() => send("illegible")}>Illegible</button></>}
    </div>}
    {point.state === "propose" && proposal != null && <div className="space-y-1">
      <p>Proposed value · <strong>{formatValue(proposal)}</strong></p>
      {review.fieldAccounting && <button className={primaryButton}
        onClick={() => send("correct", typeof proposal === "object" ? JSON.stringify(proposal) : String(proposal))}>Confirm correction</button>}
    </div>}
    {editing && <div className="space-y-2">
      {vat ? <fieldset><legend>VAT by rate · enter only the amounts printed on the original</legend>
        <div className="grid grid-cols-2 gap-2">{rates.map(([key,label]) => <label key={key}>VAT {label} %
          <input className={fieldInput} inputMode="decimal"
            value={taxes[key]} onChange={e => setTaxes({...taxes,[key]:e.target.value})}/></label>)}</div>
      </fieldset> : <label>Value on original
        <input className={fieldInput} maxLength={255} value={value}
          inputMode={numeric ? "decimal" : "text"} onChange={e => setValue(e.target.value)}/></label>}
      <button className={primaryButton} disabled={vat ? !Object.keys(amounts).length : !value.trim()}
        onClick={() => send(referred ? "propose" : "correct",vat ? JSON.stringify(amounts) : numeric ? value.trim().replace(",",".") : value.trim())}>{referred ? "Save proposal" : "Save value"}</button>
    </div>}
  </fieldset>;
}

export function SupplierFieldReview({ invoice, review, points, guard, onChanged, onPlacement, openOriginal, onActiveChange, withholdOriginal }: {
  invoice: InvoiceDetail; review: ExtractionReview; points: SupplierFieldPoint[];
  guard(action: () => void): void; onChanged(): Promise<void> | void; openOriginal(): void; onPlacement(location: string, reason: string): void;
  onActiveChange?(field: string | null): void;
  withholdOriginal?(field: string, hold: boolean): void;
}) {
  const pending = points.filter(p => !resolved(p));
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const retry = useRef<{key: string; id: string} | null>(null);
  async function answer(point: SupplierFieldPoint, action: SupplierFieldPoint["state"], value?: string, reason?: string) {
    const field = point.field_key;
    const body = {caseId:points[0].case_instance,expectedRevision:review.revision,field,decision:"field_"+action,value,reason};
    const key = JSON.stringify(body);
    if (retry.current?.key !== key) retry.current = {key,id:crypto.randomUUID()};
    setBusy(true);
    setError("");
    const mayResolve = resolved({...point,state:action});
    if (mayResolve) withholdOriginal?.(field,true);
    let confirmed = false;
    try {
      const response = await fetch("/api/invoices/"+invoice.universalRawId+"/extraction-review", {
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...body,decision_id:retry.current.id}),
      });
      if (!response.ok) {
        if (response.status === 409) await onChanged();
        throw new Error(response.status === 403 ? "You do not have permission to resolve this field." :
          response.status === 409 ? "This review changed. Check the updated details." :
          response.status === 422 ? "Check the value against the original. This field is still pending." : "Could not save. Try again.");
      }
      const receipt = await response.json();
      confirmed = receipt.resolved === true;
      if (receipt.placement) onPlacement(receipt.placement.location,receipt.placement.reason);
      await onChanged();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save."); }
    finally {
      // A committed decision stays ineligible even if the detail refresh is delayed or fails.
      if (mayResolve && !confirmed) withholdOriginal?.(field,false);
      setBusy(false);
    }
  }
  const critical = review.criticalFields ?? [];
  const criticalPaths = new Set(critical.map(field => field.path));
  function actions(p: SupplierFieldPoint) {
    const activity = review.fieldActivity?.[p.field_key];
    return <div className="space-y-2">
      {(p.state !== "pending" || criticalPaths.has(p.field_key)) && <p role="status" className={sectionLabel}>
        {fieldStatus(p, review.posted)}{activity?.actor && " · " + activity.actor}</p>}
      {activity?.reportedReason && <p>Reported difference · {activity.reportedReason}</p>}
      {(p.field_key !== "document" || pending.length === 1) && !resolved(p) && p.can_answer && invoice.hasOriginal &&
        <FieldForm key={p.field_key + p.state} point={p} busy={busy} review={review} critical={criticalPaths.has(p.field_key)}
          send={(action,value,reason) => guard(() => { void answer(p,action,value,reason); })}/>}
    </div>;
  }
  const other = points.filter(p => !criticalPaths.has(p.field_key));
  const fieldContent = new Map(points.map(p => [p.field_key, { done: resolved(p), actions: actions(p) }]));
  return <>
    {critical.length > 0 && <CriticalConfidenceReview fields={critical} invoice={invoice} alert={error} fieldContent={fieldContent} onField={onActiveChange}/>}
    {other.length > 0 && <ReviewRows onActiveChange={onActiveChange} alert={critical.length ? undefined : error} rows={other.map(p => ({
    key: p.field_key, label: fieldName(p.label), done: resolved(p),
    status: fieldStatus(p, review.posted),
    content: <>
        <div>
          <p className={sectionLabel}>{fieldName(p.label)}{p.field_key === "/subtotales_iva" && " · Invoice footer"}</p>
          <p className="mt-1">{p.state==="correct" ? "Corrected value" : "Extracted value"} · <strong className="font-mono text-sm tabular-nums text-zinc-900 dark:text-zinc-100">{formatValue(p.read_value)}</strong></p>
        </div>
        {p.field_key==="document" && pending.length>1 && <p>Resolve the identified fields first.</p>}
        {p.price_source && !resolved(p) && <p>Extracted value · {p.price_source.candidate}. Value on original,
          page {p.price_source.page} · {p.price_source.printed}.</p>}
        {!resolved(p) && <p>{p.field_key==="document" ? "Does the original resolve the document warning?" : p.field_key==="/subtotales_iva" ? "Check each VAT amount against its rate and taxable base in the original." :
          "Check "+fieldName(p.label)+" against the original."}</p>}
        {invoice.hasOriginal && <button className={secondaryButton+" md:hidden"} onClick={openOriginal}>Compare with original</button>}
        {p.state==="illegible" && <p role="status">A legible copy is required.</p>}
        {p.state==="absent" && !resolved(p) && <p role="status">The value is missing and still requires review.</p>}
        {actions(p)}
    </>,
  }))}/>}
  </>;
}
