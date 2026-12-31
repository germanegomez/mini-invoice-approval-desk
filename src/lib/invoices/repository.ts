import { availableActions, type PermissionRow } from "@/lib/tasks/available-actions";
import { categorySql, tabCategories } from "./presentation";
import { readInvoiceHistory } from "./history";
import { processingLabel } from "./work-reasons";
import { DISPLAY_CATEGORIES, SUPPLIER_TABS, type LegacyTab, type TabType, type ReviewPoint } from "@/types/invoice";
import type { InvoiceReadScope } from "./scope";
import { decodeInvoiceCursor, encodeInvoiceCursor } from "./cursor";
import type {
  CurrencyTotal,
  DisplayCategory,
  FilterOptions,
  InvoiceDetail,
  InvoiceFilters,
  InvoiceItem,
  InvoiceStats,
  InvoiceSummary,
  HumanTask,
  HumanOutcome,
  PostApprovalJob,
  PreparationStatus,
  ProcessingStage,
  StageCount,
} from "@/types/invoice";

export interface QueryExecutor {
  <T extends Record<string, unknown>>(
    text: string,
    parameters: readonly unknown[],
  ): Promise<T[]>;
}

interface HeaderRow extends Record<string, unknown> {
  associated_invoice?: InvoiceDetail["associatedInvoice"];
  fecha_inicio_actividades?: string | null;
  extraction_review?: InvoiceDetail["extractionReview"];
  work_reason?: string;
  cursor_updated_at: string;
  category: DisplayCategory;
  item_count: number | string;
  universal_raw_id: number;
  extraction_revision: number;
  processing_stage: ProcessingStage;
  preparation_status: PreparationStatus;
  requires_human_review: boolean;
  classification_complete: boolean;
  created_at: Date | string;
  updated_at: Date | string;
  file_name: string;
  tipo_comprobante: string | null;
  tipo_factura: string | null;
  punto_de_venta: string | null;
  comp_nro: string | null;
  fecha_emision: string | null;
  fecha_vencimiento_pago: string | null;
  moneda: string | null;
  importe_total: string | null;
  cuit_emisor: string | null;
  razon_social_emisor: string | null;
  nombre_comercial_emisor: string | null;
  cuit_receptor: string | null;
  razon_social_receptor: string | null;
}

interface ItemRow extends Record<string, unknown> {
  universal_raw_id: number;
  extraction_revision: number;
  numero_linea: number;
  codigo: string | null;
  descripcion: string | null;
  cantidad: string | null;
  unidad_medida: string | null;
  precio_unitario: string | null;
  porcentaje_bonificacion: string | null;
  importe_bonificacion: string | null;
  subtotal: string | null;
  iva_categoria: string | null;
  iva_alicuota: string | null;
  importe_iva: string | null;
  subtotal_con_iva: string | null;
  centro_costo: string | null;
  sub_centro_costo: string | null;
  cuenta_contable: string | null;
  updated_at: Date | string;
}

interface TaskRow extends Record<string, unknown> {
  id: number | string;
  stage: HumanTask["stage"];
  queue_role: string;
  assignee_user_id: number | string | null;
  status: HumanTask["status"];
  outcome: string | null;
  updated_at: Date | string;
}

interface OutcomeRow extends Record<string, unknown> {
  id: number | string;
  outcome: HumanOutcome["outcome"];
  source_task_id: number | string;
  source_assignee: number | string | null;
  created_at: Date | string;
}

interface ContinuationRow extends Record<string, unknown> {
  id: string;
  contract_version: number;
  status: PostApprovalJob["status"];
  attempts: number;
  result: Record<string, unknown> | string | null;
  error_code: string | null;
  error_detail: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  completed_at: Date | string | null;
}

const HEADER_COLUMNS = `
  to_char(i.updated_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_updated_at,
  ${categorySql} AS category,
  (SELECT count(*) FROM portal.invoice_items_v1 line WHERE line.universal_raw_id = i.universal_raw_id
     AND line.extraction_revision = i.extraction_revision) AS item_count,
  i.universal_raw_id,
  i.extraction_revision,
  i.processing_stage,
  i.preparation_status,
  i.requires_human_review,
  i.classification_complete,
  i.created_at,
  i.updated_at,
  i.file_name,
  i.tipo_comprobante,
  i.tipo_factura,
  i.punto_de_venta,
  i.comp_nro,
  i.fecha_emision,
  i.fecha_vencimiento_pago,
  i.moneda,
  i.importe_total,
  i.cuit_emisor,
  i.razon_social_emisor,
  i.nombre_comercial_emisor,
  i.cuit_receptor,
  i.razon_social_receptor`;

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function mapInvoiceSummary(row: HeaderRow): InvoiceSummary {
  return {
    category: row.category,
    itemCount: Number(row.item_count),
    universalRawId: Number(row.universal_raw_id),
    extractionRevision: Number(row.extraction_revision),
    processingStage: row.processing_stage,
    preparationStatus: row.preparation_status,
    requiresHumanReview: row.requires_human_review,
    classificationComplete: row.classification_complete,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    fileName: row.file_name,
    documentType: row.tipo_comprobante,
    invoiceLetter: row.tipo_factura,
    pointOfSale: row.punto_de_venta,
    documentNumber: row.comp_nro,
    issueDate: row.fecha_emision,
    dueDate: row.fecha_vencimiento_pago,
    currency: row.moneda,
    totalAmount: row.importe_total,
    issuerTaxId: row.cuit_emisor,
    issuerName: row.razon_social_emisor,
    issuerTradeName: row.nombre_comercial_emisor,
    receiverTaxId: row.cuit_receptor,
    receiverName: row.razon_social_receptor,
  };
}

export function mapInvoiceItem(row: ItemRow): InvoiceItem {
  return {
    universalRawId: Number(row.universal_raw_id),
    extractionRevision: Number(row.extraction_revision),
    lineNumber: Number(row.numero_linea),
    code: row.codigo,
    description: row.descripcion,
    quantity: row.cantidad,
    unit: row.unidad_medida,
    unitPrice: row.precio_unitario,
    discountPercentage: row.porcentaje_bonificacion,
    discountAmount: row.importe_bonificacion,
    subtotal: row.subtotal,
    vatCategory: row.iva_categoria,
    vatRate: row.iva_alicuota,
    vatAmount: row.importe_iva,
    totalWithVat: row.subtotal_con_iva,
    costCenter: row.centro_costo,
    subCostCenter: row.sub_centro_costo,
    accountingAccount: row.cuenta_contable,
    updatedAt: iso(row.updated_at),
  };
}

interface QueryParts {
  clauses: string[];
  parameters: unknown[];
}

function pushParameter(parts: QueryParts, value: unknown): string {
  parts.parameters.push(value);
  return `$${parts.parameters.length}`;
}

function addScope(parts: QueryParts, scope: InvoiceReadScope, alias = "i"): void {
  if (scope.kind === "none") {
    parts.clauses.push("FALSE");
  } else if (scope.kind === "ids") {
    const parameter = pushParameter(parts, scope.universalRawIds);
    parts.clauses.push(`${alias}.universal_raw_id = ANY(${parameter}::integer[])`);
  } else {
    parts.clauses.push("TRUE");
  }
}

function escapeLike(value: string): string {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}

function scopedWhere(
  scope: InvoiceReadScope,
  filters?: InvoiceFilters,
  alias = "i",
): QueryParts {
  const parts: QueryParts = { clauses: [], parameters: [] };
  addScope(parts, scope, alias);
  if (!filters) return parts;

  if (filters.tab && filters.tab in tabCategories) {
    parts.clauses.push(`(${categorySql}) = ANY(${pushParameter(parts, tabCategories[filters.tab as LegacyTab])}::text[])`);
  }
  if (filters.vendor) {
    parts.clauses.push(`${alias}.razon_social_emisor = ${pushParameter(parts, filters.vendor)}`);
  }
  if (filters.processingStage) {
    parts.clauses.push(`${alias}.processing_stage = ${pushParameter(parts, filters.processingStage)}`);
  }
  if (filters.preparationStatus) {
    parts.clauses.push(`${alias}.preparation_status = ${pushParameter(parts, filters.preparationStatus)}`);
  }
  if (filters.currency) {
    parts.clauses.push(`${alias}.moneda = ${pushParameter(parts, filters.currency)}`);
  }
  if (filters.issueDateFrom) {
    parts.clauses.push(`${alias}.fecha_emision >= ${pushParameter(parts, filters.issueDateFrom)}`);
  }
  if (filters.issueDateTo) {
    parts.clauses.push(`${alias}.fecha_emision <= ${pushParameter(parts, filters.issueDateTo)}`);
  }
  if (filters.search) {
    const search = pushParameter(parts, escapeLike(filters.search));
    parts.clauses.push(`(
      ${alias}.cuit_emisor ILIKE ${search} ESCAPE '\\'
      OR ${alias}.razon_social_emisor ILIKE ${search} ESCAPE '\\'
      OR ${alias}.nombre_comercial_emisor ILIKE ${search} ESCAPE '\\'
      OR ${alias}.cuit_receptor ILIKE ${search} ESCAPE '\\'
      OR ${alias}.razon_social_receptor ILIKE ${search} ESCAPE '\\'
      OR ${alias}.punto_de_venta ILIKE ${search} ESCAPE '\\'
      OR ${alias}.comp_nro ILIKE ${search} ESCAPE '\\'
      OR concat_ws('-', ${alias}.punto_de_venta, ${alias}.comp_nro) ILIKE ${search} ESCAPE '\\'
    )`);
  }
  if (filters.cursor) {
    const cursor = decodeInvoiceCursor(filters.cursor);
    const updatedAt = pushParameter(parts, cursor.updatedAt);
    const universalRawId = pushParameter(parts, cursor.universalRawId);
    parts.clauses.push(`(
      ${alias}.updated_at < (${updatedAt}::timestamptz AT TIME ZONE 'UTC')
      OR (${alias}.updated_at = (${updatedAt}::timestamptz AT TIME ZONE 'UTC') AND ${alias}.universal_raw_id < ${universalRawId})
    )`);
  }
  return parts;
}

export interface InvoicePage {
  counts?: Record<TabType, number>;
  data: InvoiceSummary[];
  nextCursor: string | null;
}

export async function listInvoices(
  query: QueryExecutor,
  scope: InvoiceReadScope,
  filters: InvoiceFilters,
  actor?: string,
): Promise<InvoicePage> {
  if (filters.tab && SUPPLIER_TABS.includes(filters.tab as TabType)) {
    if (!actor) throw new Error("Supplier worklist requires an actor");
    return supplierPage(query, actor, filters);
  }
  const parts = scopedWhere(scope, filters);
  const limit = pushParameter(parts, filters.limit + 1);
  const rows = await query<HeaderRow>(`
    WITH page_keys AS MATERIALIZED (
      SELECT i.universal_raw_id
        FROM portal.invoices_v1 i
       WHERE ${parts.clauses.join(" AND ")}
       ORDER BY i.updated_at DESC, i.universal_raw_id DESC
       LIMIT ${limit}
    )
    SELECT page.*
      FROM page_keys k
      CROSS JOIN LATERAL (
        SELECT ${HEADER_COLUMNS}
          FROM portal.invoices_v1 i
         WHERE i.universal_raw_id = k.universal_raw_id
         LIMIT 1
      ) page
     ORDER BY page.updated_at DESC, page.universal_raw_id DESC
  `, parts.parameters);
  const hasNextPage = rows.length > filters.limit;
  const visible = rows.slice(0, filters.limit).map(mapInvoiceSummary);
  const last = hasNextPage ? rows[filters.limit - 1] : undefined;
  return {
    data: visible,
    nextCursor: last
      ? encodeInvoiceCursor({ updatedAt: last.cursor_updated_at, universalRawId: Number(last.universal_raw_id) })
      : null,
  };
}

async function supplierPage(query: QueryExecutor, actor: string, filters: InvoiceFilters): Promise<InvoicePage> {
  const cursor = filters.cursor ? decodeInvoiceCursor(filters.cursor) : null;
  const parameters = [actor, filters.vendor, filters.currency, filters.issueDateFrom, filters.issueDateTo,
    filters.search, filters.processingStage, filters.preparationStatus, filters.reason, filters.tab,
    cursor?.updatedAt, cursor?.universalRawId, filters.limit + 1].map(value => value ?? null);
  // Counts and page rows use the same authorized, filtered snapshot.
  const rows = await query<HeaderRow & { counts: Record<TabType, number>; reason: string; points: ReviewPoint[]; job_status: PostApprovalJob["status"] | null }>(`
    WITH work AS MATERIALIZED (
      SELECT * FROM portal.supplier_worklist_v1($1,$2,$3,$4,$5,$6,$7,$8)
      WHERE ($9::text IS NULL OR reason=$9)
    ), counts AS (
      SELECT jsonb_build_object(${SUPPLIER_TABS.map(tab =>
        `'${tab}', count(*) FILTER (WHERE location='${tab}')`).join(", ")}) AS counts FROM work
    ), page_keys AS MATERIALIZED (
      SELECT w.*, i.updated_at FROM work w JOIN portal.invoices_v1 i USING (universal_raw_id, extraction_revision)
      WHERE w.location=$10 AND ($11::timestamptz IS NULL OR (i.updated_at, i.universal_raw_id)
        < ($11::timestamptz AT TIME ZONE 'UTC', $12::integer))
      ORDER BY i.updated_at DESC, i.universal_raw_id DESC LIMIT $13
    )
    SELECT counts.counts, page.* FROM counts LEFT JOIN LATERAL (
      SELECT ${HEADER_COLUMNS}, k.reason,
        CASE WHEN k.reason='post_approval' THEN (
          SELECT j.status FROM portal.post_approval_jobs_v1 j
          WHERE j.universal_raw_id=k.universal_raw_id AND j.extraction_revision=k.extraction_revision
          ORDER BY j.created_at DESC, j.id DESC LIMIT 1
        ) END AS job_status,
        CASE WHEN k.reason='review_extraction' THEN (
          SELECT jsonb_agg(jsonb_build_object('key',field_key,'label',label) ORDER BY field_key)
          FROM portal.supplier_review_points_v1($1,i.universal_raw_id,i.extraction_revision)
        ) END AS points
      FROM page_keys k JOIN portal.invoices_v1 i USING (universal_raw_id, extraction_revision)
    ) page ON true ORDER BY page.updated_at DESC, page.universal_raw_id DESC
  `, parameters);
  const visible = rows.filter(row => row.universal_raw_id != null);
  const last = visible.length > filters.limit ? visible[filters.limit - 1] : null;
  return {
    counts: rows[0].counts,
    data: visible.slice(0, filters.limit).map(row => ({
      ...mapInvoiceSummary(row), workReason: row.reason, reviewPoints: row.points ?? [],
      processingLabel: processingLabel(row.reason, row.processing_stage, row.job_status),
    })),
    nextCursor: last ? encodeInvoiceCursor({ updatedAt: last.cursor_updated_at, universalRawId: last.universal_raw_id }) : null,
  };
}

export async function getInvoiceDetail(
  query: QueryExecutor,
  scope: InvoiceReadScope,
  universalRawId: number,
  actor: string,
): Promise<InvoiceDetail | null> {
  const headerParts = scopedWhere(scope);
  headerParts.clauses.push(`i.universal_raw_id = ${pushParameter(headerParts, universalRawId)}`);
  const actorParameter = pushParameter(headerParts, actor);
  const targetScope = { clauses: [] as string[], parameters: headerParts.parameters };
  addScope(targetScope, scope, "matched");
  const headers = await query<HeaderRow>(`
    SELECT ${HEADER_COLUMNS}, i.fecha_inicio_actividades, portal.invoice_original_link(${actorParameter}::bigint, i.universal_raw_id) IS NOT NULL AS has_original,
      CASE WHEN ref.associated_invoice IS NOT NULL THEN jsonb_build_object(
        'printed', ref.associated_invoice->>'printed', 'targetId', matched.universal_raw_id
      ) END AS associated_invoice,
      (SELECT w.reason FROM portal.supplier_worklist_v1(${actorParameter}::bigint, vendor => i.razon_social_emisor, search_text => i.comp_nro) w
        WHERE w.universal_raw_id = i.universal_raw_id AND w.extraction_revision = i.extraction_revision) AS work_reason,
      portal.extraction_review(${actorParameter}::bigint, i.universal_raw_id)
        || COALESCE(portal.extraction_referral_details(${actorParameter}::bigint, i.universal_raw_id), '{}'::jsonb) || jsonb_build_object('points', (
          SELECT jsonb_agg(to_jsonb(p) ORDER BY p.field_key)
          FROM portal.supplier_field_details(${actorParameter}::bigint,i.universal_raw_id,i.extraction_revision) p
        ), 'locations', portal.review_field_locations(${actorParameter}::bigint,i.universal_raw_id,i.extraction_revision)) AS extraction_review
      FROM portal.invoices_v1 i
      LEFT JOIN portal.credit_note_references_v1 ref USING (universal_raw_id, extraction_revision)
      LEFT JOIN LATERAL (
        SELECT min(dest.universal_raw_id) AS universal_raw_id
        FROM portal.invoices_v1 dest
        WHERE ref.associated_invoice IS NOT NULL
          AND dest.cuit_emisor = ref.associated_invoice->>'issuerTaxId'
          AND dest.cuit_emisor ~ '^[0-9]{11}$'
          AND dest.tipo_comprobante = ref.associated_invoice->>'type'
          AND dest.tipo_factura = ref.associated_invoice->>'class'
          AND dest.punto_de_venta ~ '^[0-9]{1,5}$'
          AND lpad(dest.punto_de_venta,5,'0') = ref.associated_invoice->>'pointOfSale'
          AND dest.comp_nro ~ '^[0-9]{1,8}$'
          AND lpad(dest.comp_nro,8,'0') = ref.associated_invoice->>'number'
        HAVING count(*)=1
      ) matched ON ${targetScope.clauses.join(" AND ")}
     WHERE ${headerParts.clauses.join(" AND ")}
     LIMIT 1
  `, headerParts.parameters);
  const header = headers[0];
  if (!header) return null;

  const itemParts = scopedWhere(scope);
  itemParts.clauses.push(`i.universal_raw_id = ${pushParameter(itemParts, universalRawId)}`);
  itemParts.clauses.push(`item.extraction_revision = ${pushParameter(itemParts, header.extraction_revision)}`);
  const items = await query<ItemRow>(`
    SELECT
      item.universal_raw_id,
      item.extraction_revision,
      item.numero_linea,
      item.codigo,
      item.descripcion,
      item.cantidad,
      item.unidad_medida,
      item.precio_unitario,
      item.porcentaje_bonificacion,
      item.importe_bonificacion,
      item.subtotal,
      item.iva_categoria,
      item.iva_alicuota,
      item.importe_iva,
      item.subtotal_con_iva,
      item.centro_costo,
      item.sub_centro_costo,
      item.cuenta_contable,
      item.updated_at
    FROM portal.invoice_items_v1 item
    JOIN portal.invoices_v1 i
      ON i.universal_raw_id = item.universal_raw_id
     AND i.extraction_revision = item.extraction_revision
    WHERE ${itemParts.clauses.join(" AND ")}
    ORDER BY item.numero_linea
  `, itemParts.parameters);
  const taskRows = await query<TaskRow>(`
    SELECT task.id, task.stage, role.code AS queue_role,
           task.assignee_user_id, task.status, task.outcome, task.updated_at
      FROM portal.human_tasks task
      JOIN portal.roles role ON role.id = task.queue_role_id
     WHERE task.universal_raw_id = $1
       AND task.extraction_revision = $2
       AND task.status IN ('available','claimed','waiting_for_document')
     ORDER BY task.id DESC
     LIMIT 1
  `, [universalRawId, header.extraction_revision]);
  const taskRow = taskRows[0];
  const task: HumanTask | null = taskRow ? {
    id: Number(taskRow.id),
    stage: taskRow.stage,
    queueRole: taskRow.queue_role,
    assigneeUserId: taskRow.assignee_user_id === null ? null : String(taskRow.assignee_user_id),
    status: taskRow.status,
    outcome: taskRow.outcome,
    updatedAt: iso(taskRow.updated_at),
  } : null;
  const outcomeRows = await query<OutcomeRow>(`
    SELECT o.id, o.outcome, o.source_task_id, o.created_at, source.assignee_user_id AS source_assignee
      FROM portal.invoice_outcomes_v1 o
      JOIN portal.human_tasks source ON source.id = o.source_task_id
     WHERE o.universal_raw_id = $1 AND o.extraction_revision = $2
     ORDER BY o.id DESC LIMIT 1
  `, [universalRawId, header.extraction_revision]);
  const outcomeRow = outcomeRows[0];
  const humanOutcome: HumanOutcome | null = outcomeRow ? {
    id: Number(outcomeRow.id), outcome: outcomeRow.outcome,
    sourceTaskId: Number(outcomeRow.source_task_id), createdAt: iso(outcomeRow.created_at),
  } : null;
  const continuationRows = await query<ContinuationRow>(`
    SELECT id, contract_version, status, attempts, result, error_code, error_detail,
           created_at, updated_at, completed_at
      FROM portal.post_approval_jobs_v1
     WHERE universal_raw_id = $1 AND extraction_revision = $2
     ORDER BY created_at DESC LIMIT 1
  `, [universalRawId, header.extraction_revision]);
  const continuationRow = continuationRows[0];
  const continuation: PostApprovalJob | null = continuationRow ? {
    id: continuationRow.id,
    contractVersion: Number(continuationRow.contract_version),
    status: continuationRow.status,
    attempts: Number(continuationRow.attempts),
    result: typeof continuationRow.result === "string" ? JSON.parse(continuationRow.result) : continuationRow.result,
    errorCode: continuationRow.error_code,
    errorDetail: continuationRow.error_detail,
    createdAt: iso(continuationRow.created_at),
    updatedAt: iso(continuationRow.updated_at),
    completedAt: continuationRow.completed_at === null ? null : iso(continuationRow.completed_at),
  } : null;
  const permissions = await readActorPermissions(query, actor);
  const history = await readInvoiceHistory(query, scope, universalRawId, header.extraction_review);
  const invoice = { ...mapInvoiceSummary(header), hasOriginal: header.has_original === true,
    associatedInvoice: header.associated_invoice ?? null,
    issuerActivityStart: header.fecha_inicio_actividades ?? null,
    extractionReview: header.extraction_review ?? null, workReason: header.work_reason,
    processingLabel: processingLabel(header.work_reason, header.processing_stage, continuation?.status),
    items: items.map(mapInvoiceItem), task, humanOutcome, continuation, history };
  const sourceAssignee = outcomeRow?.source_assignee;
  return { ...invoice, allowedActions: availableActions(invoice, actor, permissions, sourceAssignee == null ? null : String(sourceAssignee)) };
}

export function readActorPermissions(query: QueryExecutor, actor: string) {
  return query<PermissionRow>(`
    SELECT role.code AS role, permission.code AS permission
      FROM portal.users u
      JOIN portal.user_roles member ON member.user_id = u.id
      JOIN portal.roles role ON role.id = member.role_id AND role.active
      JOIN portal.role_permissions bundle ON bundle.role_id = role.id
      JOIN portal.permissions permission ON permission.id = bundle.permission_id AND permission.active
     WHERE u.id = $1 AND u.enabled
  `, [actor]);
}

export async function getListMetadata(
  query: QueryExecutor,
  scope: InvoiceReadScope,
): Promise<{ filterOptions: FilterOptions; stats: InvoiceStats }> {
  const parts = scopedWhere(scope);
  const [vendors, stats] = await Promise.all([
    query<{ value: string }>(`
      SELECT DISTINCT i.razon_social_emisor AS value FROM portal.invoices_v1 i
       WHERE ${parts.clauses.join(" AND ")} AND NULLIF(trim(i.razon_social_emisor), '') IS NOT NULL
       ORDER BY value
    `, parts.parameters),
    getInvoiceStats(query, scope),
  ]);
  return {
    stats,
    filterOptions: {
      vendors: vendors.map(row => row.value),
      processingStages: stats.processingStages.map(row => row.code as ProcessingStage),
      preparationStatuses: stats.preparationStatuses.map(row => row.code as PreparationStatus),
      currencies: stats.currencyTotals.flatMap(row =>
        row.currency !== null && /^[A-Z]{3}$/.test(row.currency) ? [row.currency] : []),
    },
  };
}

interface CountRow extends Record<string, unknown> {
  code: string;
  count: string | number;
}

interface CurrencyRow extends Record<string, unknown> {
  category: DisplayCategory | null;
  category_count: string | number;
  currency: string | null;
  amount: string | null;
  included_count: string | number;
  excluded_count: string | number;
}

function mapCounts(rows: CountRow[]): StageCount[] {
  return rows.map((row) => ({ code: row.code, count: Number(row.count) }));
}

export async function getInvoiceStats(
  query: QueryExecutor,
  scope: InvoiceReadScope,
): Promise<InvoiceStats> {
  const processingParts = scopedWhere(scope);
  const preparationParts = scopedWhere(scope);
  const currencyParts = scopedWhere(scope);
  const [processingRows, preparationRows, currencyRows] = await Promise.all([
    query<CountRow>(`
      SELECT i.processing_stage AS code, count(*)::bigint AS count
        FROM portal.invoices_v1 i
       WHERE ${processingParts.clauses.join(" AND ")}
       GROUP BY i.processing_stage
       ORDER BY i.processing_stage
    `, processingParts.parameters),
    query<CountRow>(`
      SELECT i.preparation_status AS code, count(*)::bigint AS count
        FROM portal.invoices_v1 i
       WHERE ${preparationParts.clauses.join(" AND ")}
       GROUP BY i.preparation_status
       ORDER BY i.preparation_status
    `, preparationParts.parameters),
    query<CurrencyRow>(`
      SELECT
        i.category, count(*) AS category_count,
        i.moneda AS currency,
        CASE WHEN i.moneda ~ '^[A-Z]{3}$'
          THEN sum(i.importe_total::numeric) FILTER (
            WHERE i.importe_total ~ '^-?(0|[1-9][0-9]*)(\\.[0-9]+)?$'
          )::text
          ELSE NULL
        END AS amount,
        count(*) FILTER (
          WHERE i.moneda ~ '^[A-Z]{3}$'
            AND i.importe_total ~ '^-?(0|[1-9][0-9]*)(\\.[0-9]+)?$'
        )::bigint AS included_count,
        count(*) FILTER (
          WHERE i.moneda IS NULL
             OR i.moneda !~ '^[A-Z]{3}$'
             OR i.importe_total IS NULL
             OR i.importe_total !~ '^-?(0|[1-9][0-9]*)(\\.[0-9]+)?$'
        )::bigint AS excluded_count
      FROM (
        SELECT i.moneda, i.importe_total, ${categorySql} AS category
          FROM portal.invoices_v1 i WHERE ${currencyParts.clauses.join(" AND ")}
      ) i
      GROUP BY GROUPING SETS ((i.moneda), (i.category, i.moneda))
      ORDER BY i.moneda NULLS LAST
    `, currencyParts.parameters),
  ]);
  const processingStages = mapCounts(processingRows);
  const currencyTotal = (row: CurrencyRow): CurrencyTotal => ({
    currency: row.currency,
    amount: row.amount,
    includedCount: Number(row.included_count),
    excludedCount: Number(row.excluded_count),
  });
  const currencyTotals = currencyRows.filter(row => row.category === null).map(currencyTotal);
  return {
    categories: DISPLAY_CATEGORIES.map(code => {
      const rows = currencyRows.filter(row => row.category === code);
      return { code, count: rows.reduce((sum, row) => sum + Number(row.category_count), 0), currencyTotals: rows.map(currencyTotal) };
    }),
    totalCount: processingStages.reduce((total, row) => total + row.count, 0),
    processingStages,
    preparationStatuses: mapCounts(preparationRows),
    currencyTotals,
  };
}

export type InvoiceReadAuditResult = "success" | "denied" | "not_found_or_out_of_scope";

export async function recordInvoiceDetailAudit(
  query: QueryExecutor,
  actorUserId: string,
  universalRawId: number,
  result: InvoiceReadAuditResult,
  requestId: string,
): Promise<void> {
  await query(`
    INSERT INTO portal.audit_events(
      actor_user_id, action, resource_type, resource_id, result, request_id
    ) VALUES ($1::bigint, 'invoice.detail.read', 'invoice', $2::text, $3, $4)
  `, [actorUserId, universalRawId, result, requestId]);
}
