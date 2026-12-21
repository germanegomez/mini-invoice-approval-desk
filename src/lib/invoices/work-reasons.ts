import type { PostApprovalJobStatus, ProcessingStage } from "@/types/invoice";

export const workReasons: Record<string, string> = {
  review_extraction: "Revisión del comprobante",
  possible_duplicate: "Comparar posible duplicado",
  intervention: "Revisar error de procesamiento",
  conflicting_signals: "Revisar estados incompatibles",
  send_to_sector: "Send for sector approval",
  sector_approval: "Pending sector approval",
  direction_approval: "Pending management approval",
  await_document: "Awaiting requested document",
  post_approval: "Post-approval processing",
  processing: "Automatic processing",
  retry: "Retry scheduled",
  classify_items: "Imputar renglones",
  enqueue_continuation: "Encolar continuación contable",
  processed: "Procesado",
  linked_duplicate: "Duplicado vinculado",
  rejected_final: "Rechazo definitivo",
  cancelled_internal: "Cancelado internamente",
  exception_closed: "Excepción cerrada",
};

export function processingLabel(reason: string | undefined, stage: ProcessingStage, job?: PostApprovalJobStatus | null) {
  if (reason === "retry") return "Retry scheduled";
  if (reason === "post_approval") {
    if (job === "pending") return "Queued";
    if (job === "claimed" || job === "running") return "In progress";
    return "Post-approval processing";
  }
  if (reason === "processing") {
    if (["received", "preprocessed", "ocr_complete", "llm_complete"].includes(stage)) return "Queued";
    if (["preprocessing", "ocr_processing", "llm_extracting", "validating", "accounting_etl"].includes(stage)) return "In progress";
    return "Processing";
  }
}
