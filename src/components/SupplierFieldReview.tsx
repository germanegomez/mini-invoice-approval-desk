"use client";

import { useRef, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, CircleDot } from "lucide-react";
import type { ExtractionReview, InvoiceDetail, SupplierFieldPoint } from "@/types/invoice";
import { secondaryButton } from "./BulkClassification";

const rates = [
  ["iva_0", "0"], ["iva_2_5", "2,5"], ["iva_5", "5"], ["iva_10_5", "10,5"], ["iva_21", "21"], ["iva_27", "27"],
];

const sectionLabel = "font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400";
const primaryButton = "rounded-md bg-amber-500 px-3 py-2 text-xs font-semibold text-black hover:bg-amber-400 focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-50";
const fieldInput = "mt-1 block w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 font-mono text-sm text-zinc-900 focus-visible:outline-amber-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";

function resolved(point: SupplierFieldPoint) {
  return point.state === "match" || point.state === "correct" || (point.state === "absent" && point.absent_allowed);
}

function formatValue(value: SupplierFieldPoint["read_value"]) {
  if (value === null) return "Sin valor leído";
  if (typeof value !== "object") return String(value);
  return rates.filter(([key]) => value[key] != null && value[key] !== "")
    .map(([key, label]) => label + " % · " + value[key]).join(" / ") || "Sin valor leído";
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
    <button className={primaryButton} onClick={() => send("match")}>Confirmar revisión del comprobante</button>
    <button className={secondaryButton} onClick={() => send("illegible")}>No se puede leer</button>
  </fieldset>;
  return <fieldset disabled={busy} className="space-y-2">
    <div className="flex flex-wrap gap-2">
      {point.read_value !== null && <button className={primaryButton} onClick={() => send("match")}>Confirmar valor</button>}
      <button className={secondaryButton} aria-expanded={editing} onClick={() => setEditing(!editing)}>
        {point.read_value === null ? "Ingresar valor" : "Corregir valor"}</button>
    </div>
    <div className="flex flex-wrap gap-2">
      <button className={secondaryButton} onClick={() => send("absent")}>No figura en el original</button>
      <button className={secondaryButton} onClick={() => send("illegible")}>No se puede leer</button>
    </div>
    {editing && <div className="space-y-2">
      {vat ? <fieldset><legend>IVA por alícuota · ingresá sólo los importes impresos</legend>
        <div className="grid grid-cols-2 gap-2">{rates.map(([key,label]) => <label key={key}>IVA {label} %
          <input className={fieldInput} inputMode="decimal"
            value={taxes[key]} onChange={e => setTaxes({...taxes,[key]:e.target.value})}/></label>)}</div>
      </fieldset> : <label>Valor del original
        <input className={fieldInput} maxLength={255} value={value}
          inputMode={numeric ? "decimal" : "text"} onChange={e => setValue(e.target.value)}/></label>}
      <button className={primaryButton} disabled={vat ? !Object.keys(amounts).length : !value.trim()}
        onClick={() => send("correct",vat ? JSON.stringify(amounts) : numeric ? value.trim().replace(",",".") : value.trim())}>Guardar valor</button>
    </div>}
  </fieldset>;
}

export function SupplierFieldReview({ invoice, review, points, guard, onChanged, onPlacement, openOriginal }: {
  invoice: InvoiceDetail; review: ExtractionReview; points: SupplierFieldPoint[];
  guard(action: () => void): void; onChanged(): Promise<void> | void; openOriginal(): void; onPlacement(location: string, reason: string): void;
}) {
  const pending = points.filter(p => !resolved(p));
  const [selected, select] = useState<string | null>(null);
  const active = selected ?? (pending.length === 1 ? pending[0].field_key : null);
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
        throw new Error(response.status === 403 ? "Tu usuario no puede resolver este campo." :
          response.status === 409 ? "El caso cambió. Revisá el detalle actualizado." :
          response.status === 422 ? "Revisá el valor y el original. El campo sigue pendiente." : "No se pudo guardar. Podés reintentar.");
      }
      const receipt = await response.json();
      if (receipt.placement) onPlacement(receipt.placement.location,receipt.placement.reason);
      await onChanged();
      select(null);
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar."); }
    finally { setBusy(false); }
  }
  return <section aria-label="Campos por verificar" className="overflow-hidden rounded-xl border border-zinc-200 bg-white text-sm dark:border-zinc-800 dark:bg-zinc-900/60">
    <header className="space-y-1 px-4 py-3">
      <h3 className={sectionLabel}>Verificación del comprobante</h3>
      <p role="status" className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
        <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400">{pending.length}</span>
        {pending.length === 1 ? " campo pendiente" : " campos pendientes"}
      </p>
    </header>
    <ul className="divide-y divide-zinc-200 border-t border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
      {points.map((point, i) => {
        const expanded = active === point.field_key;
        const done = resolved(point);
        const status = !done ? "Pendiente" : point.state === "match" ? "Confirmado" :
          point.state === "correct" ? "Corregido" : "Ausencia confirmada";
        const Icon = done ? CheckCircle2 : CircleDot;
        const Chevron = expanded ? ChevronDown : ChevronRight;
        return <li key={point.field_key}>
          <button type="button" id={"field-toggle-"+i} aria-controls={"field-review-"+i} aria-expanded={expanded}
            onClick={() => select(expanded ? "" : point.field_key)}
            className={`flex w-full items-center gap-2.5 border-l-2 px-3.5 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-500 ${expanded ? "border-l-amber-500 bg-amber-500/10" : "border-l-transparent hover:bg-zinc-50 dark:hover:bg-zinc-800/50"}`}>
            <Icon size={15} aria-hidden="true" className={`shrink-0 ${done ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}/>
            <span className="min-w-0 flex-1 text-sm font-semibold text-zinc-800 dark:text-zinc-200">{point.label}</span>
            <span className={`font-mono text-[10px] uppercase ${done ? "text-emerald-700 dark:text-emerald-400" : "text-amber-800 dark:text-amber-400"}`}>{status}</span>
            <Chevron size={14} aria-hidden="true" className="shrink-0 text-zinc-500"/>
          </button>
        </li>;
      })}
    </ul>
    {points.map((p,i) =>
      <div key={p.field_key} id={"field-review-"+i} aria-labelledby={"field-toggle-"+i} hidden={active!==p.field_key}
        className="space-y-3 border-t border-zinc-200 bg-zinc-50 p-4 text-xs leading-relaxed text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-300">
        <div>
          <p className={sectionLabel}>{p.label}{p.field_key === "/subtotales_iva" && " · Pie de la factura"}</p>
          <p className="mt-1">{p.state==="correct" ? "Valor corregido" : "Valor leído"} · <strong className="font-mono text-sm tabular-nums text-zinc-900 dark:text-zinc-100">{formatValue(p.read_value)}</strong></p>
        </div>
        {p.field_key==="document" && pending.length>1 && <p>Resolvé primero los campos identificados.</p>}
        {p.price_source && !resolved(p) && <p>Extracción · {p.price_source.candidate}. Lectura del original,
          página {p.price_source.page} · {p.price_source.printed}.</p>}
        {!resolved(p) && <p>{p.field_key==="document" ? "¿La observación general queda aclarada al cotejar el comprobante completo?" : p.field_key==="/subtotales_iva" ? "¿El comprobante discrimina el IVA? Cotejá los importes por alícuota en el pie del original." :
          "¿Qué valor figura en el original para "+p.label+"?"}</p>}
        {invoice.hasOriginal && <button className={secondaryButton+" md:hidden"} onClick={openOriginal}>Cotejar con el original</button>}
        {p.state==="illegible" && <p role="status">Pendiente · se necesita una copia legible.</p>}
        {p.state==="absent" && !resolved(p) && <p role="status">Dato ausente · el campo sigue pendiente.</p>}
        {(p.field_key!=="document" || pending.length===1) && !resolved(p) && p.can_answer && invoice.hasOriginal &&
          <FieldForm point={p} busy={busy} send={(action,value) => guard(() => {void answer(p.field_key,action,value);})}/>}
      </div>)}
    {error && <p role="alert" className="px-4 pb-3 text-xs text-rose-700 dark:text-rose-400">{error}</p>}
  </section>;
}
