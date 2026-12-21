import type { ExtractionReview, InvoiceHistoryEvent } from "@/types/invoice";
import type { QueryExecutor } from "./repository";
import type { InvoiceReadScope } from "./scope";

const titles = new Map(Object.entries({
  "extraction.field.match": "Confirmed",
  "extraction.field.correct": "Corrected",
  "extraction.field.absent": "Recorded as absent",
  "extraction.field.illegible": "Illegible · still pending",
  "extraction.match": "Extraction verified",
  "extraction.difference": "Extraction discrepancy referred",
  "extraction.propose": "Correction proposed",
  "extraction.confirm": "Correction confirmed by Accounting",
  "extraction.validate": "WF05 validation",
  "extraction.report_field": "Additional discrepancy confirmed",
  "extraction.request_copy": "Legible copy requested",
  "extraction.request_supplier": "Corrected invoice requested from supplier",
  "extraction.link_supplier": "Corrected invoice linked",
  "extraction.regularize": "Resolution documented by Accounting",
  start_human_circuit: "Review started",
  claim_task: "Task claimed",
  return_task: "Task returned",
  reassign_task: "Task reassigned",
  approve_stage: "Stage approved",
  request_correction: "Correction requested",
  request_credit_note: "Credit note requested",
  request_corrected_invoice: "Corrected invoice requested",
  cancel_internal: "Cancelled internally",
  resolve_exception: "Exception resolved",
  reject_final: "Invoice rejected",
  save_classification_draft: "Classification draft saved",
  complete_classification: "Classification completed",
  credit_note: "Credit note linked",
  corrected_invoice: "Corrected invoice linked",
  revision_changed: "New invoice revision",
  enqueued: "Post-approval processing queued",
  claimed: "Post-approval processing claimed",
  recovered: "Post-approval processing recovered",
  running: "Post-approval processing started",
  retry_scheduled: "Processing retry scheduled",
  completed: "Post-approval processing completed",
  failed: "Post-approval processing failed",
  superseded: "Post-approval processing superseded",
}));

const stages = new Map(Object.entries({
  sector_approval: "Sector", direction_approval: "Management", accounting_classification: "Accounting",
}));
const sectorNames = new Map(Object.entries({
  purchasing: "Purchasing", maintenance: "Maintenance", billing: "Billing",
}));
const sourceAreas = new Map([
  [2, "Post-approval processing"], [3, "Document links"], [4, "Invoice revision"], [5, "Extraction verification"],
]);
const statuses = new Map(Object.entries({
  available: "Available", claimed: "Claimed", waiting_for_document: "Awaiting document",
  completed: "Completed", cancelled: "Cancelled", obsolete: "Obsolete",
}));

interface HistoryRow extends Record<string, unknown> {
  source: number;
  instance: string | null;
  queue_role: string | null;
  field_label: string | null;
  case_key: string | null;
  action: string;
  stage: string | null;
  occurred_at: Date | string;
  actor: string | null;
  reason: string | null;
  revision: string | null;
  from_status: string | null;
  to_status: string | null;
  invalidated: boolean;
  replacement_id: string | null;
}

const fieldNames = new Map(Object.entries({
  "Precio unitario": "Unit price", Cantidad: "Quantity", Subtotal: "Subtotal", Descripción: "Description",
  "Desglose de IVA": "VAT breakdown", "Importe total": "Invoice total", "Otros tributos": "Other taxes",
  "Razón social del emisor": "Issuer name", "CUIT del emisor": "Issuer tax ID", "CUIT del receptor": "Recipient tax ID",
  "Fecha de emisión": "Issue date", "Número del comprobante": "Invoice number", "Punto de venta": "Point of sale",
  Moneda: "Currency", CAE: "CAE", "Revisión del comprobante": "Document review",
}));

function fieldName(label: string | null) {
  const [name, line] = (label ?? "").split(" · renglón ");
  const field = fieldNames.get(name) ?? "Invoice field";
  return line && /^\d+$/.test(line) ? `${field} (line ${line})` : field;
}

function auditValue(value: unknown): string {
  if (value === null) return "Not recorded";
  if (typeof value !== "object") return String(value);
  return Object.entries(value).map(([key, amount]) => {
    const rate = /^iva_(\d+)(?:_(\d+))?$/.exec(key);
    return rate ? `${rate[1]}${rate[2] ? "." + rate[2] : ""}% VAT · ${amount}` : String(amount);
  }).join(", ");
}

export async function readInvoiceHistory(
  query: QueryExecutor, scope: InvoiceReadScope, invoiceId: number, review?: ExtractionReview | null,
): Promise<InvoiceHistoryEvent[]> {
  const allowedIds = scope.kind === "all" ? null : scope.kind === "ids" ? scope.universalRawIds : [];
  const rows = await query<HistoryRow>(`
    WITH selected AS (
      SELECT $1::integer AS id WHERE $2::integer[] IS NULL OR $1 = ANY($2)
    ), events AS (
      SELECT 1 AS source, d.id, d.decided_at AS occurred_at, d.actor_user_id, d.action,
             t.stage, t.extraction_revision::text AS revision, d.reason, d.previous_status AS from_status,
             d.resulting_status AS to_status, invalid.decision_id IS NOT NULL AS invalidated,
             NULL::text AS replacement_id, NULL::text AS field_label, NULL::text AS case_key,
             t.id::text AS instance, queue.code AS queue_role
        FROM selected s
        JOIN portal.human_tasks t ON t.universal_raw_id = s.id
        JOIN portal.human_decisions d ON d.task_id = t.id AND d.result = 'accepted'
        LEFT JOIN portal.roles queue ON queue.id = t.queue_role_id
        LEFT JOIN portal.human_decision_invalidations invalid ON invalid.decision_id = d.id
      UNION ALL
      SELECT 2, e.id, e.created_at, e.actor_user_id, e.event_type, NULL, j.extraction_revision::text,
             NULL, NULL, NULL, false, NULL, NULL, NULL, j.id::text, NULL
        FROM selected s
        JOIN portal.post_approval_jobs_v1 j ON j.universal_raw_id = s.id
        JOIN portal.post_approval_job_events_v1 e ON e.operation_id = j.id
       WHERE e.event_type IN ('enqueued','claimed','recovered','running','retry_scheduled','completed','failed','superseded')
      UNION ALL
      SELECT 3, l.id, l.created_at, l.actor_user_id, l.link_type, NULL, NULL, l.reason, NULL, NULL, false, NULL, NULL, NULL, l.id::text, NULL
        FROM selected s
        JOIN portal.document_links l ON s.id IN (l.original_universal_raw_id, l.replacement_universal_raw_id)
       WHERE $2 IS NULL OR (l.original_universal_raw_id = ANY($2) AND l.replacement_universal_raw_id = ANY($2))
      UNION ALL
      SELECT 4, a.id, a.occurred_at, NULL, 'revision_changed', NULL,
             a.new_values->>'extraction_revision', NULL, NULL, NULL, false, NULL, NULL, NULL, a.id::text, NULL
        FROM selected s
        JOIN portal.audit_events a ON a.resource_type = 'wf05_invoice' AND a.resource_id = s.id::text
       WHERE a.action = 'task.revision_obsolete' AND a.result = 'success'
      UNION ALL
      SELECT 5, a.id, a.occurred_at, a.actor_user_id, a.action, NULL, a.new_values->>'revision',
             CASE WHEN a.action LIKE 'extraction.field.%' THEN
               jsonb_build_array(a.new_values->'previous',a.new_values->'value')::text
             ELSE concat_ws(' · ', a.new_values->>'case', COALESCE(a.new_values->>'label',a.new_values->>'field'),
               NULLIF(a.new_values->>'difference', a.new_values->>'field'),
               a.new_values->>'previous', a.new_values->>'value', a.reason) END, NULL, NULL, false,
             CASE WHEN a.action='extraction.link_supplier' THEN a.new_values->>'value' END,
             a.new_values->>'label', a.new_values->>'case', COALESCE(a.new_values->>'case',a.id::text), NULL
        FROM selected s
        JOIN portal.audit_events a ON a.resource_type='wf05_invoice' AND a.resource_id=s.id::text
       WHERE a.action IN ('extraction.field.match','extraction.field.correct','extraction.field.absent','extraction.field.illegible',
                          'extraction.match','extraction.difference','extraction.propose','extraction.confirm',
                          'extraction.report_field','extraction.validate','extraction.request_copy',
                          'extraction.request_supplier','extraction.link_supplier','extraction.regularize') AND a.result='success'
    )
    SELECT e.source, e.instance, e.queue_role, e.action, e.stage, e.occurred_at, e.revision,
           CASE WHEN position('@' IN u.display_name) = 0 THEN u.display_name END AS actor, e.reason,
           e.from_status, e.to_status, e.invalidated, e.replacement_id, e.field_label, e.case_key
      FROM events e LEFT JOIN portal.users u ON u.id = e.actor_user_id
     ORDER BY e.occurred_at DESC, e.source, e.id DESC
  `, [invoiceId, allowedIds]);
  const events: InvoiceHistoryEvent[] = [];
  const groups = new Map<string, number>();
  let completed: (InvoiceHistoryEvent & { decisions: NonNullable<InvoiceHistoryEvent["decisions"]> }) | undefined;
  const confirmedNames: string[] = [];
  for (const row of rows) {
    const stage = stages.get(row.stage ?? "");
    const action = titles.get(row.action) ?? "Decision recorded";
    const isField = row.action.startsWith("extraction.field.");
    const field = fieldName(row.field_label);
    const values: unknown[] = isField && row.reason ? JSON.parse(row.reason) : [];
    const groupKey = JSON.stringify([row.source, row.revision, row.instance]);
    if (!groups.has(groupKey)) groups.set(groupKey, groups.size);
    const area = row.stage === "sector_approval" ? sectorNames.get(row.queue_role ?? "") ?? "Sector approval" :
      stage ?? sourceAreas.get(row.source) ?? "Invoice history";
    const actionLabel = isField ? `${field} · ${action}` : action;
    const summary = row.invalidated ? "Invalidated by a later correction" :
      row.action === "approve_stage" ? "Invoice approved" : row.action === "enqueued" ? "Queued" : actionLabel;
    const event: InvoiceHistoryEvent = {
      stage: { group: groups.get(groupKey)!, area, action: row.action === "enqueued" ? "Processing requested" : actionLabel, summary,
        tone: row.invalidated || ["enqueued","retry_scheduled","failed","reject_final","request_correction"].includes(row.action) ? "attention" :
          ["approve_stage","complete_classification","completed","extraction.field.match"].includes(row.action) ? "complete" : "neutral" },
      title: isField ? `${field} · ${action}` : stage ? `${stage} · ${action}` : action,
      occurredAt: new Date(row.occurred_at).toISOString(),
      actor: row.actor ?? (row.action === "extraction.validate" ? "WF05" : null),
      reason: isField ? values.slice(0, row.action === "extraction.field.correct" ? 2 : 1).map(auditValue).join(" → ") :
        row.action === "extraction.link_supplier" && allowedIds !== null
        && !allowedIds.includes(Number(row.replacement_id)) ? null : row.reason,
      revision: row.revision === null ? null : Number(row.revision),
      fromStatus: row.from_status !== row.to_status ? statuses.get(row.from_status ?? "") ?? null : null,
      toStatus: statuses.get(row.to_status ?? "") ?? null,
      invalidated: row.invalidated,
    };
    if (isField && review?.status === "approved" && review.caseId === row.case_key && review.revision === event.revision) {
      if (!completed) {
        completed = { ...event, title: "Verification completed", decisions: [], actor: null, reason: null };
        events.push(completed);
      }
      completed.decisions.push(event);
      if (row.action === "extraction.field.match") confirmedNames.push(field);
    } else {
      events.push(event);
    }
  }
  if (completed && completed.decisions.length === confirmedNames.length && confirmedNames.length <= 2) {
    completed.title += " · " + confirmedNames.reverse().join(" and ") + " confirmed";
  }
  if (completed?.stage) {
    const count = completed.decisions.length;
    completed.stage.summary = confirmedNames.length === count
      ? `${count} ${count === 1 ? "field" : "fields"} confirmed` : "Verification completed";
    completed.stage.tone = "complete";
  }
  return events;
}
