"use client";

import { useRef, useState } from "react";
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
  return point.state === "match" || point.state === "correct" || (point.state === "absent" && point.absent_allowed === true);
}

function formatValue(value: SupplierFieldPoint["read_value"]) {
  if (value === null) return "No extracted value";
  if (typeof value !== "object") return String(value);
  return rates.filter(([key]) => value[key] != null && value[key] !== "")
    .map(([key, label]) => label + " % · " + value[key]).join(" / ") || "No extracted value";
}

function FieldForm({ point, send, busy }: {
  point: SupplierFieldPoint; busy: boolean;
  send(action: string, value?: string): void;
}) {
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
  return <fieldset disabled={busy} className="space-y-2">
    <div className="flex flex-wrap gap-2">
      {point.read_value !== null && <button className={primaryButton} onClick={() => send("match")}>Confirm value</button>}
      <button className={secondaryButton} aria-expanded={editing} onClick={() => setEditing(!editing)}>
        {point.read_value === null ? "Enter value" : "Correct value"}</button>
    </div>
    <div className="flex flex-wrap gap-2">
      <button className={secondaryButton} onClick={() => send("absent")}>Missing from original</button>
      <button className={secondaryButton} onClick={() => send("illegible")}>Illegible</button>
    </div>
    {editing && <div className="space-y-2">
      {vat ? <fieldset><legend>VAT by rate · enter only the amounts printed on the original</legend>
        <div className="grid grid-cols-2 gap-2">{rates.map(([key,label]) => <label key={key}>VAT {label} %
          <input className={fieldInput} inputMode="decimal"
            value={taxes[key]} onChange={e => setTaxes({...taxes,[key]:e.target.value})}/></label>)}</div>
      </fieldset> : <label>Value on original
        <input className={fieldInput} maxLength={255} value={value}
          inputMode={numeric ? "decimal" : "text"} onChange={e => setValue(e.target.value)}/></label>}
      <button className={primaryButton} disabled={vat ? !Object.keys(amounts).length : !value.trim()}
        onClick={() => send("correct",vat ? JSON.stringify(amounts) : numeric ? value.trim().replace(",",".") : value.trim())}>Save value</button>
    </div>}
  </fieldset>;
}

export function SupplierFieldReview({ invoice, review, points, guard, onChanged, onPlacement, openOriginal }: {
  invoice: InvoiceDetail; review: ExtractionReview; points: SupplierFieldPoint[];
  guard(action: () => void): void; onChanged(): Promise<void> | void; openOriginal(): void; onPlacement(location: string, reason: string): void;
}) {
  const pending = points.filter(p => !resolved(p));
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const retry = useRef<{key: string; id: string} | null>(null);
  async function answer(field: string, action: string, value?: string) {
    const body = {caseId:points[0].case_instance,expectedRevision:review.revision,field,decision:"field_"+action,value};
    const key = JSON.stringify(body);
    if (retry.current?.key !== key) retry.current = {key,id:crypto.randomUUID()};
    setBusy(true);
    setError("");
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
      if (receipt.placement) onPlacement(receipt.placement.location,receipt.placement.reason);
      await onChanged();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save."); }
    finally { setBusy(false); }
  }
  return <ReviewRows alert={error} rows={points.map(p => ({
    key: p.field_key, label: fieldName(p.label), done: resolved(p),
    status: !resolved(p) ? "Pending" : p.state === "match" ? "Confirmed" : p.state === "correct" ? "Corrected" : "Absence confirmed",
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
        {(p.field_key!=="document" || pending.length===1) && !resolved(p) && p.can_answer && invoice.hasOriginal &&
          <FieldForm point={p} busy={busy} send={(action,value) => guard(() => {void answer(p.field_key,action,value);})}/>}
    </>,
  }))} />;
}
