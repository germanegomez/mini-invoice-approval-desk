import type { CriticalConfidenceField, InvoiceDetail } from "@/types/invoice";
import { reviewValueKey, valueLabel } from "@/lib/invoices/review-labels";
import { ReviewRows } from "./ReviewRows";

export function confidenceDecisionKey(field: CriticalConfidenceField) {
  if (field.position === 0) return reviewValueKey(field.path);
  return `Renglón ${field.line ?? field.position} · ${field.path.split("/").at(-1)}`;
}

function fieldLabel(field: CriticalConfidenceField) {
  if (field.position === 0) return valueLabel(reviewValueKey(field.path));
  if (field.path.endsWith("/subtotal")) return "Line subtotal";
  return valueLabel(field.path.slice(field.path.lastIndexOf("/") + 1));
}

function extractedValue(field: CriticalConfidenceField, currency: string | null) {
  const amount = /\/(?:precio_unitario|importe_total|subtotal)$/.test(field.path);
  if (!amount && !field.path.endsWith("/cantidad")) return field.value;
  // Preserve the original precision, including sub-cent unit prices.
  const decimal = /^(-?)(\d+)(?:\.(\d+))?$/.exec(field.value);
  if (!decimal) return field.value;
  const [, sign, integer, fraction] = decimal;
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const digits = amount ? (fraction ?? "").padEnd(2, "0") : fraction;
  return (amount && currency ? currency + " " : "") + sign + grouped + (digits ? "," + digits : "");
}

export function CriticalConfidenceReview({ fields, invoice }: { fields: CriticalConfidenceField[]; invoice: InvoiceDetail }) {
  const groups = new Map<number, CriticalConfidenceField[]>();
  for (const field of fields) {
    const group = groups.get(field.position);
    if (group) group.push(field);
    else groups.set(field.position, [field]);
  }
  const rows = Array.from(groups, ([position, entries]) => {
    const lineNumber = entries[0].line ?? String(position);
    const description = entries.find(entry => entry.path.endsWith("/descripcion"));
    const quantity = entries.find(entry => entry.path.endsWith("/cantidad"));
    const subtitle = position === 0 ? [invoice.pointOfSale, invoice.documentNumber].filter(Boolean).join("-")
      : [description?.value, quantity && "Qty " + extractedValue(quantity, null)].filter(Boolean).join(" · ");
    return {
      key: String(position), label: position === 0 ? "Invoice header" : "Line " + lineNumber, subtitle,
      status: entries.length + " pending",
      content: <table className="w-full table-fixed text-left text-xs">
        <thead className="text-zinc-500 dark:text-zinc-400"><tr>
          <th scope="col">Field</th><th scope="col">Extracted value</th><th scope="col" className="w-20 text-right">Confidence</th>
        </tr></thead>
        <tbody>{entries.map(field => <tr key={field.path} className="border-t border-zinc-200 dark:border-zinc-800">
          <th scope="row" className="py-2 pr-1 font-medium">{fieldLabel(field)}</th>
          <td className="break-words py-2 font-mono">{extractedValue(field, invoice.currency)}</td>
          <td className="text-right font-mono">{Number((field.score * 100).toFixed(10))}%</td>
        </tr>)}</tbody>
      </table>,
    };
  });
  return <ReviewRows rows={rows} fieldCount={fields.length}/>;
}
