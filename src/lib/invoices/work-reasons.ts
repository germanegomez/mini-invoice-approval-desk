import type { PostApprovalJobStatus, ProcessingStage } from "@/types/invoice";

export const workReasons: Record<string, string> = {
  field_accounting: "Field difference · Accounting",
  field_correction: "Field difference · Correction",
  review_extraction: "Review invoice extraction",
  possible_duplicate: "Compare possible duplicate",
  intervention: "Review processing error",
  conflicting_signals: "Review conflicting statuses",
  send_to_sector: "Send for sector approval",
  sector_approval: "Pending sector approval",
  direction_approval: "Pending management approval",
  await_document: "Awaiting requested document",
  post_approval: "Post-approval processing",
  processing: "Automatic processing",
  retry: "Retry scheduled",
  classify_items: "Classify line items",
  enqueue_continuation: "Queue accounting processing",
  processed: "Processed",
  linked_duplicate: "Linked duplicate",
  rejected_final: "Final rejection",
  cancelled_internal: "Cancelled internally",
  exception_closed: "Exception closed",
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
