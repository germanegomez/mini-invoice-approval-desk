export const PROCESSING_STAGES = [
  "received",
  "preprocessing",
  "preprocessed",
  "ocr_processing",
  "ocr_complete",
  "llm_extracting",
  "llm_complete",
  "validating",
  "validated",
  "retry_wait",
  "requires_human_review",
  "approved",
  "accounting_etl",
  "processed",
  "linked_duplicate",
  "rejected",
  "requires_reprocessing",
  "error",
  "awaiting_classification",
] as const;

export const PREPARATION_STATUSES = [
  "extracted",
  "awaiting_classification",
  "classified",
  "posted",
] as const;

export type ProcessingStage = (typeof PROCESSING_STAGES)[number];
export type PreparationStatus = (typeof PREPARATION_STATUSES)[number];

export const DISPLAY_CATEGORIES = ["PROCESSING", "NEEDS_REVIEW", "APPROVED", "REJECTED"] as const;
export type DisplayCategory = (typeof DISPLAY_CATEGORIES)[number];
export const INVOICE_TABS = ["processing", "needs_review", "approved_rejected"] as const;
export type LegacyTab = (typeof INVOICE_TABS)[number];
export const SUPPLIER_TABS = ["verification", "approval", "classification", "automatic", "history"] as const;
export type TabType = (typeof SUPPLIER_TABS)[number];
export interface ReviewPoint { key: string; label: string }

export interface CategoryStats {
  code: DisplayCategory;
  count: number;
  currencyTotals: CurrencyTotal[];
}

export interface InvoiceSummary {
  workReason?: string;
  processingLabel?: string;
  reviewPoints?: ReviewPoint[];
  category: DisplayCategory;
  itemCount: number;
  universalRawId: number;
  extractionRevision: number;
  processingStage: ProcessingStage;
  preparationStatus: PreparationStatus;
  requiresHumanReview: boolean;
  classificationComplete: boolean;
  createdAt: string;
  updatedAt: string;
  fileName: string;
  documentType: string | null;
  invoiceLetter: string | null;
  pointOfSale: string | null;
  documentNumber: string | null;
  issueDate: string | null;
  dueDate: string | null;
  currency: string | null;
  totalAmount: string | null;
  issuerTaxId: string | null;
  issuerName: string | null;
  issuerTradeName: string | null;
  receiverTaxId: string | null;
  receiverName: string | null;
}

export interface InvoiceItem {
  universalRawId: number;
  extractionRevision: number;
  lineNumber: number;
  code: string | null;
  description: string | null;
  quantity: string | null;
  unit: string | null;
  unitPrice: string | null;
  discountPercentage: string | null;
  discountAmount: string | null;
  subtotal: string | null;
  vatCategory: string | null;
  vatRate: string | null;
  vatAmount: string | null;
  totalWithVat: string | null;
  costCenter: string | null;
  subCostCenter: string | null;
  accountingAccount: string | null;
  updatedAt: string;
}

export interface SupplierFieldPoint {
  case_instance: string;
  price_source: { page: string; printed: string; candidate: string } | null;
  can_answer: boolean;
  field_key: string;
  label: string;
  read_value: string | number | Record<string, string | null> | null;
  state: "pending" | "difference" | "propose" | "regularize" | "match" | "correct" | "absent" | "illegible";
  absent_allowed: boolean | null;
}

export interface CriticalConfidenceField {
  path: string;
  position: number;
  line: string | null;
  value: string;
  score: number;
}

export interface ExtractionReview {
  locations?: {
    revision: number;
    fileHash: string;
    fields: Record<string, { precision: "exact" | "block" | "page"; page: number; printedPage?: number; fileHash?: string; bounds?: readonly number[] }>;
  } | null;
  fieldAccounting?: boolean;
  fieldActivity?: Record<string, { actor: string; at: string; reportedReason: string | null; proposal: SupplierFieldPoint["read_value"] }> | null;
  criticalFields?: CriticalConfidenceField[] | null;
  caseId: string;
  revision: number;
  warnings: unknown[];
  observedFields: string[];
  points?: SupplierFieldPoint[];
  values: Record<string, string>;
  status: string;
  posted: boolean;
  current: boolean;
  canDecide: boolean;
  accounting?: boolean;
  documentWait?: "legible_copy" | "supplier_document" | "replacement_linked" | null;
  canLink?: boolean;
  sourceField?: string;
  canRequestSupplier?: boolean;
  proposals?: Record<string, { value: string; id: string; field: string } | null> | null;
  referral: "correction" | "regularization" | null;
}

export interface InvoiceDetail extends InvoiceSummary {
  associatedInvoice?: { printed: string; targetId: number | null } | null;
  issuerActivityStart?: string | null;
  extractionReview?: ExtractionReview | null;
  hasOriginal: boolean;
  history: InvoiceHistoryEvent[];
  allowedActions: string[];
  items: InvoiceItem[];
  task: HumanTask | null;
  humanOutcome: HumanOutcome | null;
  continuation: PostApprovalJob | null;
}

export interface InvoiceHistoryEvent {
  stage?: {
    group: number;
    area: string;
    summary: string;
    action: string;
    tone: "neutral" | "complete" | "attention";
  };
  decisions?: { title: string; actor: string | null; occurredAt: string; reason: string | null }[];
  title: string;
  occurredAt: string;
  actor: string | null;
  reason: string | null;
  revision: number | null;
  fromStatus: string | null;
  toStatus: string | null;
  invalidated: boolean;
}

export type HumanTaskStage =
  | "sector_approval"
  | "direction_approval"
  | "accounting_classification";

export type HumanTaskStatus = "available" | "claimed" | "waiting_for_document";

export interface HumanTask {
  id: number;
  stage: HumanTaskStage;
  queueRole: string;
  assigneeUserId: string | null;
  status: HumanTaskStatus;
  outcome: string | null;
  updatedAt: string;
}

export interface HumanOutcome {
  id: number;
  outcome: "ready_for_post_approval_processing" | "rejected_final" | "cancelled_internal" | "exception_closed";
  sourceTaskId: number;
  createdAt: string;
}

export type PostApprovalJobStatus =
  | "pending" | "claimed" | "running" | "retryable"
  | "completed" | "failed" | "superseded";

export interface PostApprovalJob {
  id: string;
  contractVersion: number;
  status: PostApprovalJobStatus;
  attempts: number;
  result: Record<string, unknown> | null;
  errorCode: string | null;
  errorDetail: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface InvoiceFilters {
  tab?: TabType | LegacyTab;
  reason?: string;
  vendor?: string;
  processingStage?: ProcessingStage;
  preparationStatus?: PreparationStatus;
  currency?: string;
  issueDateFrom?: string;
  issueDateTo?: string;
  search?: string;
  cursor?: string;
  limit: number;
}

export interface FilterOptions {
  vendors: string[];
  processingStages: ProcessingStage[];
  preparationStatuses: PreparationStatus[];
  currencies: string[];
}

export interface StageCount {
  code: string;
  count: number;
}

export interface CurrencyTotal {
  currency: string | null;
  amount: string | null;
  includedCount: number;
  excludedCount: number;
}

export interface InvoiceStats {
  categories: CategoryStats[];
  totalCount: number;
  processingStages: StageCount[];
  preparationStatuses: StageCount[];
  currencyTotals: CurrencyTotal[];
}

export interface InvoiceListResponse {
  counts?: Record<TabType, number>;
  success: true;
  data: InvoiceSummary[];
  nextCursor: string | null;
  filterOptions: FilterOptions;
  stats: InvoiceStats;
  lastUpdatedAt: string;
}
