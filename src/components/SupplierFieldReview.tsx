"use client";

import { useRef, useState } from "react";
import type { ExtractionReview, InvoiceDetail, SupplierFieldPoint } from "@/types/invoice";
import { secondaryButton } from "./BulkClassification";

const rates = [
  ["iva_0", "0"], ["iva_2_5", "2,5"], ["iva_5", "5"], ["iva_10_5", "10,5"], ["iva_21", "21"], ["iva_27", "27"],
];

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
  if (point.field_key === "document") return <fieldset disabled={busy}>
    <button className={secondaryButton} onClick={() => send("match")}>Confirmar revisión del comprobante</button>
    <button className={secondaryButton} onClick={() => send("illegible")}>No se puede leer</button>
  </fieldset>;
  return <fieldset disabled={busy} className="space-y-2">
    <div className="flex flex-wrap gap-2">
      {point.read_value !== null && <button className={secondaryButton} onClick={() => send("match")}>Confirmar valor</button>}
      <button className={secondaryButton} aria-expanded={editing} onClick={() => setEditing(!editing)}>
        {point.read_value === null ? "Ingresar valor" : "Corregir valor"}</button>
      <button className={secondaryButton} onClick={() => send("absent")}>No figura en el original</button>
      <button className={secondaryButton} onClick={() => send("illegible")}>No se puede leer</button>
    </div>
    {editing && <div className="space-y-2">
      {vat ? <fieldset><legend>IVA por alícuota · ingresá sólo los importes impresos</legend>
        <div className="grid grid-cols-2 gap-2">{rates.map(([key,label]) => <label key={key}>IVA {label} %
          <input className="block w-full rounded border bg-transparent p-1" inputMode="decimal"
            value={taxes[key]} onChange={e => setTaxes({...taxes,[key]:e.target.value})}/></label>)}</div>
      </fieldset> : <label>Valor del original
        <input className="block rounded border bg-transparent p-1" maxLength={255} value={value}
          inputMode={numeric ? "decimal" : "text"} onChange={e => setValue(e.target.value)}/></label>}
      <button className={secondaryButton} disabled={vat ? !Object.keys(amounts).length : !value.trim()}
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
  const active = selected ?? pending[0]?.field_key;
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
  return <section aria-label="Campos por verificar" className="space-y-3 rounded-lg border p-3 text-sm">
    <h3 role="status" className="font-semibold">Campos por verificar · {pending.length} {pending.length === 1 ? "pendiente" : "pendientes"}</h3>
    {points.map((p,i) => <div key={p.field_key} className="rounded-md border p-3">
      <button className="w-full text-left font-semibold" aria-expanded={active===p.field_key}
        aria-controls={"field-review-"+i} onClick={() => select(active===p.field_key ? "" : p.field_key)}>
        {p.field_key==="/subtotales_iva" ? "Pie de la factura · " : ""}{p.label}
        {resolved(p) && (" · "+(p.state==="match" ? "Confirmado" : p.state==="correct" ? "Corregido" : "Ausencia confirmada"))}
      </button>
      <div id={"field-review-"+i} hidden={active!==p.field_key} className="mt-2 space-y-2">
        <p>{p.state==="correct" ? "Valor corregido" : "Valor leído"} · <strong>{formatValue(p.read_value)}</strong></p>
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
      </div>
    </div>)}
    {error && <p role="alert">{error}</p>}
  </section>;
}
