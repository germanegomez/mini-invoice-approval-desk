import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { InvoiceTable } from "../src/components/InvoiceTable";
import { InvoiceHistoryTimeline } from "../src/components/InvoiceHistoryTimeline";
import { decodeInvoiceCursor, encodeInvoiceCursor } from "../src/lib/invoices/cursor";
import {
  getInvoiceDetail,
  getInvoiceStats,
  listInvoices,
  mapInvoiceSummary,
  recordInvoiceDetailAudit,
  type QueryExecutor,
} from "../src/lib/invoices/repository";
import {
  allInvoiceReadScope,
  invoiceIdsReadScope,
  noInvoiceReadScope,
  resolvedInvoiceReadScope,
} from "../src/lib/invoices/scope";
import {
  handleInvoiceDetail,
  handleInvoiceList,
  type InvoiceControllerDependencies,
} from "../src/lib/invoices/controller";
import { parseInvoiceFilters } from "../src/lib/invoices/validation";
import { processingLabel } from "../src/lib/invoices/work-reasons";
import type { InvoiceDetail, InvoiceStats, InvoiceSummary } from "../src/types/invoice";

const headerRow = {
  category: "NEEDS_REVIEW" as const, item_count: 1,
  cursor_updated_at: "2026-11-02T10:00:00.000157Z",
  universal_raw_id: 41,
  extraction_revision: 3,
  processing_stage: "linked_duplicate" as const,
  preparation_status: "classified" as const,
  requires_human_review: true,
  classification_complete: false,
  created_at: "2026-11-01T10:00:00.000Z",
  updated_at: "2026-11-02T10:00:00.000Z",
  file_name: "synthetic-invoice.pdf",
  tipo_comprobante: "Factura",
  tipo_factura: "A",
  punto_de_venta: "0001",
  comp_nro: "00000042",
  fecha_emision: "2026-10-31",
  fecha_vencimiento_pago: null,
  moneda: "ARS",
  importe_total: "1200.50",
  cuit_emisor: "20111111112",
  razon_social_emisor: "Proveedor sintético",
  nombre_comercial_emisor: "Marca de prueba",
  cuit_receptor: null,
  razon_social_receptor: null,
  raw_text: "must-never-leave-the-repository",
  llm_raw_response: { secret: true },
  source_reference: "drive://forbidden",
};

const summary = mapInvoiceSummary(headerRow);

test("Processing uses automatic placement and reports the current job state independently of the legacy processing category", async () => {
  const counts = { verification: 0, approval: 0, classification: 0, automatic: 1, history: 0 };
  const {query, calls} = queuedQuery([[{...headerRow, category:"APPROVED", reason:"post_approval", job_status:"pending", counts}]]);
  const filters = parseInvoiceFilters(new URLSearchParams({tab:"automatic",search:"00406-00000409",currency:"ARS"}));
  const page = await listInvoices(query, invoiceIdsReadScope([41]), filters, "7");
  assert.equal(page.counts?.automatic, 1);
  assert.equal(page.data[0].processingLabel, "Queued");
  assert.match(calls[0].text,/portal\.supplier_worklist_v1/);
  assert.equal(calls[0].parameters[9],"automatic");
  assert.equal(calls[0].parameters[5],"00406-00000409");
  assert.equal(calls[0].parameters[2],"ARS");
  assert.equal(processingLabel("post_approval","approved","claimed"),"In progress");
  assert.equal(processingLabel("post_approval","approved","running"),"In progress");
  assert.equal(processingLabel("retry","retry_wait","retryable"),"Retry scheduled");
  assert.equal(processingLabel("review_extraction","requires_human_review"),undefined);
  const legacy = queuedQuery([[]]);
  await listInvoices(legacy.query, allInvoiceReadScope(), {tab:"processing",limit:10});
  assert.doesNotMatch(legacy.calls[0].text,/portal\.supplier_worklist_v1/);
});
const detail: InvoiceDetail = {
  hasOriginal: false,
  ...summary, allowedActions: [], history: [], items: [], task: null, humanOutcome: null, continuation: null,
};
const stats: InvoiceStats = {
  categories: [],
  totalCount: 1,
  processingStages: [{ code: "linked_duplicate", count: 1 }],
  preparationStatuses: [{ code: "classified", count: 1 }],
  currencyTotals: [{ currency: "ARS", amount: "1200.50", includedCount: 1, excludedCount: 0 }],
};

function queuedQuery(responses: unknown[][]) {
  const calls: Array<{ text: string; parameters: readonly unknown[] }> = [];
  const query = (async <T extends Record<string, unknown>>(text: string, parameters: readonly unknown[]) => {
    calls.push({ text, parameters });
    return (responses.shift() ?? []) as T[];
  }) as QueryExecutor;
  return { query, calls };
}

function dependencies(overrides: Partial<InvoiceControllerDependencies> = {}): InvoiceControllerDependencies {
  return {
    authenticate: async () => ({ id: "7" }),
    resolveScope: async () => allInvoiceReadScope(),
    list: async () => ({ data: [summary], nextCursor: null }),
    detail: async () => detail,
    listMetadata: async () => ({ stats, filterOptions: { processingStages: ["linked_duplicate"], preparationStatuses: ["classified"], vendors: [], currencies: ["ARS"] } }),
    stats: async () => stats,
    audit: async () => undefined,
    createRequestId: () => "00000000-0000-4000-8000-000000000059",
    now: () => new Date("2026-11-07T12:00:00.000Z"),
    ...overrides,
  };
}

test("cursor is opaque, versioned, canonical and rejects malformed values", () => {
  const encoded = encodeInvoiceCursor({ updatedAt: "2026-11-02T10:00:00.000Z", universalRawId: 41 });
  assert.deepEqual(decodeInvoiceCursor(encoded), { updatedAt: "2026-11-02T10:00:00.000Z", universalRawId: 41 });
  assert.throws(() => decodeInvoiceCursor("not-a-cursor"), /Invalid cursor/);
  const futureVersion = Buffer.from(JSON.stringify({ v: 2, updatedAt: "2026-11-02T10:00:00.000Z", universalRawId: 41 })).toString("base64url");
  assert.throws(() => decodeInvoiceCursor(futureVersion), /Invalid cursor/);
});

test("filters are allowlisted, bounded and default to 25 rows", () => {
  const parsed = parseInvoiceFilters(new URLSearchParams("processingStage=linked_duplicate&currency=ARS"));
  assert.equal(parsed.limit, 25);
  assert.equal(parsed.processingStage, "linked_duplicate");
  assert.throws(() => parseInvoiceFilters(new URLSearchParams("processingStage=APPROVED")));
  assert.throws(() => parseInvoiceFilters(new URLSearchParams("limit=101")));
  assert.throws(() => parseInvoiceFilters(new URLSearchParams("issueDateFrom=2026-11-03&issueDateTo=2026-11-02")));
  assert.throws(() => parseInvoiceFilters(new URLSearchParams("raw_text=please")));
});

test("scope variants normalize IDs and never default to all", () => {
  assert.deepEqual(noInvoiceReadScope(), { kind: "none" });
  assert.deepEqual(allInvoiceReadScope(), { kind: "all" });
  assert.deepEqual(invoiceIdsReadScope([41, 41, -1, 0, 55]), { kind: "ids", universalRawIds: [41, 55] });
  assert.deepEqual(invoiceIdsReadScope([]), { kind: "ids", universalRawIds: [] });
});

test("resolved scope contract preserves all, configured empty IDs and none", () => {
  assert.deepEqual(
    resolvedInvoiceReadScope([{ scope_kind: "all", universal_raw_id: null }]),
    allInvoiceReadScope(),
  );
  assert.deepEqual(
    resolvedInvoiceReadScope([{ scope_kind: "ids", universal_raw_id: null }]),
    invoiceIdsReadScope([]),
  );
  assert.deepEqual(
    resolvedInvoiceReadScope([
      { scope_kind: "ids", universal_raw_id: "41" },
      { scope_kind: "ids", universal_raw_id: 55 },
    ]),
    invoiceIdsReadScope([41, 55]),
  );
  assert.deepEqual(
    resolvedInvoiceReadScope([{ scope_kind: "none", universal_raw_id: null }]),
    noInvoiceReadScope(),
  );
  assert.throws(() => resolvedInvoiceReadScope([]), /Invalid invoice scope contract/);
  assert.throws(() => resolvedInvoiceReadScope([
    { scope_kind: "all", universal_raw_id: null },
    { scope_kind: "ids", universal_raw_id: 41 },
  ]), /Invalid invoice scope contract/);
  assert.throws(() => resolvedInvoiceReadScope([
    { scope_kind: "ids", universal_raw_id: "invalid" },
  ]), /Invalid invoice scope contract/);
});

test("DTO mapping excludes raw, LLM, source and document fields", () => {
  const json = JSON.stringify(summary);
  for (const forbidden of ["raw_text", "llm_raw_response", "source_reference", "drive://", "secret"]) {
    assert.equal(json.includes(forbidden), false, forbidden);
  }
  assert.equal(summary.universalRawId, 41);
  assert.equal(summary.extractionRevision, 3);
  assert.equal(summary.issuerTradeName, "Marca de prueba");
  assert.equal(summary.dueDate, null);
});

test("list query uses the read view, ID scope and deterministic keyset without OFFSET", async () => {
  const { query, calls } = queuedQuery([[headerRow, { ...headerRow, universal_raw_id: 40 }]]);
  const page = await listInvoices(query, invoiceIdsReadScope([41, 55]), { limit: 1 });
  assert.equal(page.data.length, 1);
  assert.ok(page.nextCursor);
  assert.equal(decodeInvoiceCursor(page.nextCursor).updatedAt, headerRow.cursor_updated_at);
  assert.match(calls[0].text, /portal\.invoices_v1/);
  assert.match(calls[0].text, /updated_at DESC, i\.universal_raw_id DESC/);
  assert.doesNotMatch(calls[0].text, /OFFSET/i);
  assert.deepEqual(calls[0].parameters[0], [41, 55]);
  assert.equal(calls[0].parameters.at(-1), 2);
});

test("configured empty ID scope produces a false server-side filter, never global access", async () => {
  const { query, calls } = queuedQuery([[]]);
  const page = await listInvoices(query, invoiceIdsReadScope([]), { limit: 25 });
  assert.deepEqual(page.data, []);
  assert.match(calls[0].text, /universal_raw_id = ANY/);
  assert.deepEqual(calls[0].parameters[0], []);
});

test("search remains parameterized and escapes SQL wildcard characters", async () => {
  const { query, calls } = queuedQuery([[]]);
  await listInvoices(query, allInvoiceReadScope(), { limit: 25, search: "Proveedor%_" });
  assert.doesNotMatch(calls[0].text, /Proveedor/);
  assert.match(calls[0].text, /OR i\.nombre_comercial_emisor ILIKE \$1/);
  assert.equal(calls[0].parameters[0], "%Proveedor\\%\\_%");
  assert.match(calls[0].text, /concat_ws\('-', i\.punto_de_venta, i\.comp_nro\)/);
});

test("detail joins items to the exact current extraction revision and same scope", async () => {
  const item = {
    universal_raw_id: 41, extraction_revision: 3, numero_linea: 1,
    codigo: null, descripcion: null, cantidad: null, unidad_medida: null,
    precio_unitario: null, porcentaje_bonificacion: null, importe_bonificacion: null,
    subtotal: null, iva_categoria: null, iva_alicuota: null, importe_iva: null,
    subtotal_con_iva: null, centro_costo: null, sub_centro_costo: null,
    cuenta_contable: null, updated_at: "2026-11-02T10:00:00.000Z",
  };
  const { query, calls } = queuedQuery([[headerRow], [item], [], [], []]);
  const loaded = await getInvoiceDetail(query, invoiceIdsReadScope([41]), 41, "7");
  assert.equal(loaded?.items[0].lineNumber, 1);
  assert.equal(loaded?.items[0].description, null);
  assert.match(calls[1].text, /portal\.invoice_items_v1/);
  assert.match(calls[1].text, /i\.extraction_revision = item\.extraction_revision/);
  assert.deepEqual(calls[1].parameters, [[41], 41, 3]);
  assert.equal(loaded?.task, null);
  assert.deepEqual(loaded?.history, []);
});

test("history is detail-only, scoped to the invoice, and exposes only business fields", async () => {
  const event = {
    action: "reject_final", stage: "direction_approval", occurred_at: "2026-11-02T10:00:00Z",
    actor: "Synthetic reviewer", reason: "Synthetic note", revision: "2", from_status: "claimed",
    to_status: "completed", invalidated: false, request_id: "private", actor_user_id: 7,
  };
  const { query, calls } = queuedQuery([[headerRow], [], [], [], [], [], [event]]);
  const loaded = await getInvoiceDetail(query, invoiceIdsReadScope([41, 55]), 41, "7");
  assert.deepEqual(calls.at(-1)?.parameters, [41, [41, 55]]);
  assert.deepEqual(loaded?.history, [{
    stage: { group: 0, area: "Management", summary: "Invoice rejected", action: "Invoice rejected", tone: "attention" },
    title: "Management · Invoice rejected", occurredAt: "2026-11-02T10:00:00.000Z",
    actor: "Synthetic reviewer", reason: "Synthetic note", revision: 2, fromStatus: "Claimed",
    toStatus: "Completed", invalidated: false,
  }]);
  assert.equal("history" in summary, false);
  const miss = queuedQuery([[]]);
  assert.equal(await getInvoiceDetail(miss.query, invoiceIdsReadScope([55]), 41, "7"), null);
  assert.equal(miss.calls.length, 1);
});

test("a supplier replacement event exposes its details only when both invoices are readable", async () => {
  const event = {
    action: "extraction.link_supplier", stage: null, occurred_at: "2026-11-02T10:00:00Z",
    reason: "129099 · Corregida 129099", replacement_id: "129099", revision: "1", invalidated: false,
  };
  for (const ids of [[41], [41, 129099]]) {
    const { query } = queuedQuery([[headerRow], [], [], [], [], [], [event]]);
    const invoice = await getInvoiceDetail(query, invoiceIdsReadScope(ids), 41, "7");
    assert.equal(invoice?.history[0].title, "Corrected invoice linked");
    assert.equal(invoice.history[0].reason, ids.length === 1 ? null : event.reason);
    assert.equal(JSON.stringify(invoice.history).includes("129099"), ids.length === 2);
  }
});

test("timeline has an explicit empty state and omits absent actor, reason and transitions", () => {
  const render = (events: InvoiceDetail["history"]) =>
    renderToStaticMarkup(createElement(InvoiceHistoryTimeline, {events, currentRevision: 3}));
  assert.match(render([]), /No visible audit events/);
  const entry = render([{
    title: "New invoice revision", occurredAt: "2026-11-02T10:00:00.000Z",
    actor: null, reason: null, revision: 3, fromStatus: null, toStatus: null, invalidated: false,
  }]);
  assert.match(entry, /New invoice revision/);
  assert.doesNotMatch(entry, /Actor:|“|No visible audit events|Invalidated by/);
});

test("history groups by task instance, labels the actual sector and preserves the chronology of a return visit", async () => {
  const decision = { source: 1, stage: "sector_approval", queue_role: "maintenance", revision: "3",
    actor: "B", from_status: "claimed", to_status: "completed", invalidated: false, reason: null };
  const rows = [
    { ...decision, instance: "9", action: "approve_stage", occurred_at: "2026-11-03T13:10:06Z" },
    { ...decision, instance: "9", action: "claim_task", actor: "A", occurred_at: "2026-11-03T02:55:12Z" },
    { ...decision, instance: "8", action: "approve_stage", invalidated: true, occurred_at: "2026-11-02T15:12:00Z" },
  ];
  const {query} = queuedQuery([[headerRow], [], [], [], [], [], rows]);
  const invoice = await getInvoiceDetail(query, invoiceIdsReadScope([41]), 41, "7");
  assert.ok(invoice);
  const html = renderToStaticMarkup(createElement(InvoiceHistoryTimeline, {events:invoice.history, currentRevision:3}));
  assert.equal(html.match(/<details\b/g)?.length, 2);
  assert.equal(html.match(/>Maintenance<\/span>/g)?.length, 2);
  assert.match(html, /Invalidated by a later correction/);
  const firstLog = html.slice(html.indexOf("</summary>"), html.indexOf("</details>"));
  assert.ok(firstLog.includes("2 Nov 2026") && firstLog.includes("23:55:12"));
  assert.ok(firstLog.indexOf("Task claimed") < firstLog.indexOf("Stage approved"));
  assert.ok(firstLog.includes(">A<") && firstLog.includes(">B<"));
});

test("only the closed review groups its field decisions and preserves each actor and timestamp", async () => {
  const latest = { action: "extraction.field.match", occurred_at: "2026-11-02T11:00:00Z",
    actor: "Reviewer B", case_key: "case-3", field_label: "Desglose de IVA", revision: "3", reason: '[{"iva_21":"525.00"},null]' };
  const earlier = { ...latest, actor: "Reviewer A", field_label: "Precio unitario · renglón 1",
    occurred_at: "2026-11-02T10:00:00Z", reason: '["1250.00",null]' };
  for (const status of ["pending", "approved"]) {
    const header = { ...headerRow, extraction_review: { caseId: "case-3", revision: 3, status } };
    const {query} = queuedQuery([[header], [], [], [], [], [], [latest, earlier, {...earlier, revision:"2"}, {...earlier, case_key:"other"}]]);
    const invoice = await getInvoiceDetail(query, invoiceIdsReadScope([41]), 41, "7");
    assert.ok(invoice);
    assert.equal(invoice.history.length, status === "pending" ? 4 : 3);
    if (status === "approved") {
      assert.equal(invoice.history[0].title, "Verification completed · Unit price (line 1) and VAT breakdown confirmed");
      assert.deepEqual(invoice.history[0].decisions?.map(d => [d.actor, d.occurredAt, d.reason]), [
        ["Reviewer B", "2026-11-02T11:00:00.000Z", "21% VAT · 525.00"],
        ["Reviewer A", "2026-11-02T10:00:00.000Z", "1250.00"],
      ]);
    } else assert.equal(invoice.history[0].decisions, undefined);
  }
});

test("stats apply the same scope and keep currencies and invalid values separate", async () => {
  const calls: Array<{ text: string; parameters: readonly unknown[] }> = [];
  const query = (async <T extends Record<string, unknown>>(text: string, parameters: readonly unknown[]) => {
    calls.push({ text, parameters });
    if (text.includes("processing_stage AS code")) return [{ code: "processed", count: "2" }] as unknown as T[];
    if (text.includes("preparation_status AS code")) return [{ code: "posted", count: "2" }] as unknown as T[];
    return [
      { category: null, currency: "ARS", amount: "100.00", included_count: "1", excluded_count: "1" },
      { category: null, currency: null, amount: null, included_count: "0", excluded_count: "1" },
    ] as unknown as T[];
  }) as QueryExecutor;
  const result = await getInvoiceStats(query, invoiceIdsReadScope([41, 55]));
  assert.equal(result.totalCount, 2);
  assert.deepEqual(result.currencyTotals.map((row) => row.currency), ["ARS", null]);
  assert.equal(result.currencyTotals[0].excludedCount, 1);
  assert.ok(calls.every((call) => JSON.stringify(call.parameters[0]) === JSON.stringify([41, 55])));
});

test("authenticated users without configured scope receive 403 before list queries", async () => {
  let queried = false;
  const response = await handleInvoiceList(new Request("http://portal.local/api/invoices"), dependencies({
    resolveScope: async () => noInvoiceReadScope(),
    list: async () => { queried = true; return { data: [], nextCursor: null }; },
  }));
  assert.equal(response.status, 403);
  assert.equal(queried, false);
  assert.equal(response.headers.get("cache-control"), "private, no-store, max-age=0");
});

test("authorized all and configured empty ID scopes return an empty dashboard payload", async () => {
  for (const scope of [allInvoiceReadScope(), invoiceIdsReadScope([])]) {
    const received: unknown[] = [];
    const response = await handleInvoiceList(
      new Request("http://portal.local/api/invoices"),
      dependencies({
        resolveScope: async () => scope,
        list: async (value) => { received.push(value); return { data: [], nextCursor: null }; },
        listMetadata: async (user, value) => {
          assert.equal(user.id, "7");
          received.push(value);
          return { stats: { ...stats, totalCount: 0 }, filterOptions: {
            processingStages: [], preparationStatuses: [], vendors: [], currencies: [],
          } };
        },
      }),
    );
    assert.equal(response.status, 200);
    assert.deepEqual(received, [scope, scope]);
    assert.deepEqual((await response.json()).data, []);
  }
});

test("invalid sessions and scope repository failures remain closed and sanitized", async () => {
  const invalidSession = await handleInvoiceList(
    new Request("http://portal.local/api/invoices"),
    dependencies({
      authenticate: async () => { throw Object.assign(new Error("private identity detail"), { status: 401 }); },
    }),
  );
  assert.equal(invalidSession.status, 401);
  assert.equal(JSON.stringify(await invalidSession.json()).includes("private identity detail"), false);

  let queried = false;
  const repositoryFailure = await handleInvoiceList(
    new Request("http://portal.local/api/invoices"),
    dependencies({
      resolveScope: async () => { throw new Error("private database detail"); },
      list: async () => { queried = true; return { data: [], nextCursor: null }; },
    }),
  );
  assert.equal(repositoryFailure.status, 500);
  assert.equal(queried, false);
  assert.equal(JSON.stringify(await repositoryFailure.json()).includes("private database detail"), false);
});

test("list, filter options and indicators receive the exact same server scope", async () => {
  const scope = invoiceIdsReadScope([41]);
  const received: unknown[] = [];
  const response = await handleInvoiceList(
    new Request("http://portal.local/api/invoices?search=0001-00000042"),
    dependencies({
      resolveScope: async () => scope,
      list: async (value) => { received.push(value); return { data: [summary], nextCursor: null }; },
      listMetadata: async (user, value) => {
        assert.equal(user.id, "7");
        received.push(value);
        return { stats, filterOptions: { processingStages: [], preparationStatuses: [], vendors: [], currencies: [] } };
      },
    }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(received, [scope, scope]);
});

test("direct detail access conceals missing or out-of-scope IDs and audits only identifiers", async () => {
  const auditCalls: unknown[][] = [];
  const response = await handleInvoiceDetail("41", dependencies({
    resolveScope: async () => invoiceIdsReadScope([55]),
    detail: async () => null,
    audit: async (...args) => { auditCalls.push(args); },
  }));
  assert.equal(response.status, 404);
  assert.deepEqual(auditCalls, [["7", 41, "not_found_or_out_of_scope", "00000000-0000-4000-8000-000000000059"]]);
  assert.equal(JSON.stringify(auditCalls).includes("Proveedor"), false);
});

test("detail denial is 403 and successful detail is private and audited", async () => {
  const denied: unknown[][] = [];
  const deniedResponse = await handleInvoiceDetail("41", dependencies({
    resolveScope: async () => noInvoiceReadScope(),
    audit: async (...args) => { denied.push(args); },
  }));
  assert.equal(deniedResponse.status, 403);
  assert.equal(denied[0][2], "denied");

  const accepted: unknown[][] = [];
  const success = await handleInvoiceDetail("41", dependencies({ audit: async (...args) => { accepted.push(args); } }));
  assert.equal(success.status, 200);
  assert.equal(success.headers.get("x-request-id"), "00000000-0000-4000-8000-000000000059");
  assert.equal(accepted[0][2], "success");
});

test("audit SQL stores only actor, invoice ID, bounded result and request ID", async () => {
  const { query, calls } = queuedQuery([[]]);
  await recordInvoiceDetailAudit(query, "7", 41, "success", "00000000-0000-4000-8000-000000000059");
  assert.deepEqual(calls[0].parameters, ["7", 41, "success", "00000000-0000-4000-8000-000000000059"]);
  assert.match(calls[0].text, /actor_user_id.*resource_id.*result.*request_id/s);
  assert.doesNotMatch(calls[0].text, /cuit|importe|filter|document|reason/i);
});

test("ledger shows the natural key and display category and keeps internal identity in detail", () => {
  const html = renderToStaticMarkup(
    createElement(InvoiceTable, {
      invoices: [summary as InvoiceSummary],
      isLoading: false,
      onSelectInvoice: () => undefined,
      selectedInvoiceId: 41,
    }),
  );
  assert.match(html, /0001-00000042/);
  assert.match(html, /needs review/i);
  assert.match(html, /duplicate/i);
  assert.doesNotMatch(html, /ID 41|rev\. 3|classified/);
});

test("UI renders an authorized empty inbox without authorization details", () => {
  const html = renderToStaticMarkup(
    createElement(InvoiceTable, {
      invoices: [],
      emptyScope: true,
      isLoading: false,
      onSelectInvoice: () => undefined,
      selectedInvoiceId: null,
    }),
  );
  assert.match(html, /No invoices found/);
  assert.match(html, /There are no invoices available in your inbox/);
  assert.doesNotMatch(html, /access.denied|correo|subject|token|claim/i);
});
