"use client";

import { formatDate } from "@/lib/utils";
import { useRef, useState } from "react";
import type { ExtractionReview, InvoiceDetail } from "@/types/invoice";
import type { ExtractionDecisionInput } from "@/lib/tasks/contracts";
import { CriticalConfidenceReview, confidenceDecisionKey } from "./CriticalConfidenceReview";
import { ReviewRows } from "./ReviewRows";
import { secondaryButton } from "./BulkClassification";
import { fieldName, reviewValueKey, valueLabel } from "@/lib/invoices/review-labels";

const inputStyle = "mt-1 block w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900 focus-visible:outline-amber-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";

function displayValue(field: string, value: string | null | undefined) {
  if (!value) return "No value available";
  if (/^(fecha_|periodo_(desde|hasta)$)/.test(field) && /^\d{4}-\d{2}(?:-\d{2})?$/.test(value)) return formatDate(value);
  return value;
}

type ReviewProps = {
  invoice: InvoiceDetail; review: ExtractionReview;
  guard(action: () => void): void; onChanged(): Promise<void> | void;
};

export function ExtractionReviewPanel(props: ReviewProps) {
  const { review } = props;
  const [busy, setBusy] = useState(false);
  const identified = new Map<string, string>();
  const knownPaths = new Set<string>();
  for (const point of review.points ?? []) {
    const line = point.label.match(/ · renglón (\d+)$/)?.[1];
    const key = line ? `Renglón ${line} · ${point.field_key.split("/").at(-1)}` : reviewValueKey(point.field_key);
    knownPaths.add(point.field_key);
    identified.set(point.field_key === "document" ? "" : key, fieldName(point.label));
  }
  for (const path of [review.sourceField, ...review.observedFields, ...Object.keys(review.proposals ?? {})]) {
    if (!path || knownPaths.has(path) || ["document", "documento"].includes(path)) continue;
    const key = reviewValueKey(path);
    if (key && !identified.has(key) && (key in review.values || path === review.sourceField || valueLabel(key) !== key))
      identified.set(key, valueLabel(key));
  }
  const critical = review.current && !review.referral ? review.criticalFields : null;
  if (critical?.length) identified.delete("");
  else if (!identified.size) identified.set("", "Document review");

  return <>
    {critical?.length ? <>
      <CriticalConfidenceReview fields={critical} invoice={props.invoice}/>
      {review.canDecide && !identified.size && <details className="rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800">
        <summary className="cursor-pointer font-semibold">Record review outcome</summary>
        <div className="mt-3"><CaseActions {...props} initialField="" busy={busy} setBusy={setBusy}
          confidenceKeys={critical.map(confidenceDecisionKey)}/></div>
      </details>}
    </> : null}
    {identified.size > 0 && <ReviewRows rows={Array.from(identified, ([key, label]) => ({
      key, label, content: <CaseActions {...props} initialField={key} busy={busy} setBusy={setBusy}/>,
    }))}/>}
  </>;
}

function CaseActions({ invoice, review, guard, onChanged, initialField, busy, setBusy, confidenceKeys }: ReviewProps & {
  initialField: string; busy: boolean; setBusy(value: boolean): void; confidenceKeys?: string[];
}) {
  const fields = confidenceKeys ?? Array.from(new Set([...Object.keys(review.values), ...Object.keys(review.proposals ?? {}),
    ...(review.sourceField ? [review.sourceField] : [])]));
  const [outcome, setOutcome] = useState<"match" | "difference" | null>(null);
  const [field, setField] = useState(fields.includes(initialField) ? initialField : "");
  const [other, setOther] = useState("");
  const [linkSource, setLinkSource] = useState(false);
  const [reason, setReason] = useState("");
  const [value, setValue] = useState("");
  const [replacement, setReplacement] = useState("");
  const [reference, setReference] = useState("");
  const [approve, setApprove] = useState(false);
  const [error, setError] = useState("");
  const retry = useRef<{ body: string; id: string } | null>(null);
  const selected = field === "other" ? other.trim() : field;
  const proposals = Object.entries(review.proposals ?? {}).filter(([difference, proposal]) =>
    proposal && (difference === selected || proposal.field === selected));
  const source = review.sourceField;
  const canLinkSource = source && !Object.hasOwn(review.values, source) && selected !== source
    && (!review.proposals || Object.hasOwn(review.proposals, source));
  const proposalDifference = canLinkSource && linkSource ? source : selected;
  async function send(decision: ExtractionDecisionInput["decision"], confirmation?: { difference: string; field: string; value: string }) {
    const typed = value.trim();
    let proposedValue = /^(fecha_|periodo_(desde|hasta)$)/.test(selected)
      ? typed.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1")
      : typed;
    if (selected === "fecha_inicio_actividades") proposedValue = proposedValue.replace(/^(\d{2})\/(\d{4})$/, "$2-$1");
    const values: Partial<Record<ExtractionDecisionInput["decision"], string>> = {
      confirm: confirmation?.value, propose: proposedValue, link_supplier: replacement.trim(), regularize: reference.trim(),
    };
    const body = {
      caseId: review.caseId, expectedRevision: review.revision, decision, field: confirmation?.field ?? (selected || "documento"),
      reason: decision !== "match" ? reason.trim() : undefined,
      value: values[decision],
      difference: decision === "propose" ? proposalDifference
        : confirmation?.difference,
      approvalTask: decision === "match" && approve ? invoice.task?.id : undefined,
    };
    const fingerprint = JSON.stringify(body);
    if (retry.current?.body !== fingerprint) retry.current = { body: fingerprint, id: crypto.randomUUID() };
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/invoices/${invoice.universalRawId}/extraction-review`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, decision_id: retry.current.id }),
      });
      if (!response.ok) {
        if (response.status === 409) await onChanged();
        throw new Error(response.status === 422 ? "Check the field and value against the original before submitting."
          : response.status === 409 ? "This review changed. Check the updated details."
          : response.status === 403 ? "You do not have permission to resolve this review." : "Could not confirm submission. Try again.");
      }
      await onChanged();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Connection failed. Try again."); }
    finally { setBusy(false); }
  }
  const actionable = review.canDecide && review.current && review.status === "pending" && !review.referral;
  const documentReview = !initialField && !review.referral;
  const lowConfidence = review.warnings.some(warning =>
    typeof warning === "string" && warning.split(",").some(code => code.trim() === "confidence_below_auto_approval"));
  const chooseField = documentReview ? actionable && outcome !== null
    : Boolean(review.referral) || (actionable && !fields.includes(initialField));
  const showMatch = !documentReview || outcome === "match";
  const showDifference = !documentReview || outcome === "difference";
  function chooseOutcome(next: "match" | "difference") {
    if (next === outcome) return;
    setOutcome(next);
    setField("");
    setOther("");
    setReason("");
    setApprove(false);
    setError("");
  }
  return <div className="space-y-3">
    {review.referral ? <p role="status">{review.referral === "correction"
      ? "Referred for correction. Posting is on hold." : "Referred to Accounting for regularization."}</p>
      : !review.current ? <p>This review belongs to an earlier revision.</p>
      : confidenceKeys ? <p>Compare all flagged fields before closing the review. If a value differs, report the affected field.</p>
      : documentReview ? <>
        <p className="font-semibold">{lowConfidence
          ? "Extraction confidence was too low for automatic approval."
          : "The extraction flagged the document for a manual check."}</p>
        <p>No specific field was flagged. Open the original and compare it with the {review.posted ? "posted" : "extracted"} invoice.</p>
      </> : <p>{review.posted ? "Compare the posted invoice with the original." : "Compare the extracted invoice with the original."}</p>}
    {documentReview && actionable && <div className="flex flex-wrap gap-2" role="group" aria-label="Review outcome">
      <button type="button" className={secondaryButton} disabled={busy} aria-pressed={outcome === "match"}
        onClick={() => chooseOutcome("match")}>{confidenceKeys ? "All flagged values match" : "Record a matching value"}</button>
      <button type="button" className={secondaryButton} disabled={busy} aria-pressed={outcome === "difference"}
        onClick={() => chooseOutcome("difference")}>I found a difference</button>
    </div>}
    {chooseField && <label className="block">{documentReview
      ? outcome === "match" ? (confidenceKeys ? "Checked field to record in the audit history" : "Which field did you check against the original?") : "Which field differs from the original?"
      : "Field to verify"}
      <select className={inputStyle} value={field} onChange={e => {
        setField(e.target.value);
        setLinkSource(false);
        setValue("");
      }}>
        <option value="">Select a field</option>
        {fields.filter(key => !confidenceKeys || outcome !== "match" || Object.hasOwn(review.values, key)).map(key => <option key={key} value={key}>{valueLabel(key)}</option>)}
        {!confidenceKeys && (!documentReview || showDifference) && <option value="other">Other field</option>}
      </select>
    </label>}
    {field === "other" && <label className="block">Field name <input maxLength={160} value={other}
      onChange={e => setOther(e.target.value)} className={inputStyle} /></label>}
    {field && field !== "other" && <p>{review.posted ? "Posted value" : "Extracted value"} · <strong>{displayValue(field, review.values[field])}</strong></p>}
    {actionable && (!documentReview || outcome) && <fieldset disabled={busy} className="space-y-2">
      {showDifference && <label className="block">Reason for the difference <textarea maxLength={1000} value={reason}
        onChange={e => setReason(e.target.value)} className={inputStyle} /></label>}
      {showMatch && !review.posted && invoice.task && invoice.allowedActions.includes("stage.approve") && <label className="block">
        <input type="checkbox" checked={approve} onChange={e => setApprove(e.target.checked)} /> Also approve this stage if the value matches
      </label>}
      <div className="flex flex-wrap gap-2">
        {showMatch && <button disabled={!field || field === "other"} className={secondaryButton}
          onClick={() => guard(() => { void send("match"); })}>{confidenceKeys ? "Confirm all and close review" : "Value matches · close review"}</button>}
        {showDifference && <button disabled={!selected || !reason.trim()} className={secondaryButton}
          onClick={() => guard(() => { void send("difference"); })}>Report a difference</button>}
      </div>
    </fieldset>}
    {error && <p role="alert" className="text-rose-700 dark:text-rose-400">{error}</p>}
    {review.referral === "regularization" && review.posted && review.current && review.accounting && review.status === "pending" &&
      <fieldset disabled={busy} className="space-y-2">
        <label className="block">Regularization outcome <textarea value={reason} maxLength={1000}
          onChange={e => setReason(e.target.value)} className={inputStyle} /></label>
        <label className="block">Supporting reference <input value={reference} maxLength={1000}
          onChange={e => setReference(e.target.value)} className={inputStyle} /></label>
        <button disabled={!reason.trim() || !reference.trim()} className={secondaryButton}
          onClick={() => guard(() => { void send("regularize"); })}>Complete regularization</button>
      </fieldset>}
    {review.documentWait && <p role="status">{{
      legible_copy: "Waiting for a legible copy.", supplier_document: "Waiting for a corrected supplier invoice.",
      replacement_linked: "Corrected invoice linked to the original.",
    }[review.documentWait]}</p>}
    {review.referral === "correction" && !review.documentWait && review.canDecide && review.current && review.status === "pending" &&
      <fieldset disabled={busy} className="space-y-2">
        <label className="block">Value on the original
          <input value={value} maxLength={1000} onChange={e => setValue(e.target.value)} className={inputStyle} />
        </label>
        {/(^| · )(importe_total|subtotal|precio_unitario|cantidad)$/.test(selected) && <p>Omit thousands separators. For example, 18500.00.</p>}
        <label className="block">Reason for the proposed or confirmed value
          <textarea value={reason} maxLength={1000} onChange={e => setReason(e.target.value)} className={inputStyle} />
        </label>
        {canLinkSource && Object.hasOwn(review.values, selected) && <label className="block">
          <input type="checkbox" checked={linkSource} onChange={e => setLinkSource(e.target.checked)} /> Link this proposal to the finding “{valueLabel(source)}”
        </label>}
        <button disabled={!Object.hasOwn(review.values, selected) || !reason.trim() || !value.trim()}
          className={secondaryButton}
          onClick={() => guard(() => { void send("propose"); })}>Propose correction</button>
        {proposals.map(([difference, proposal]) => proposal && <div key={difference}>
          <p>{valueLabel(proposal.field)} · Proposed value · <strong>{displayValue(proposal.field, proposal.value)}</strong>.
            {" "}Finding to resolve · {valueLabel(difference)}</p>
          {review.accounting && <button disabled={!reason.trim()} className={secondaryButton}
            onClick={() => guard(() => { void send("confirm", { difference, field: proposal.field, value: proposal.value }); })}>
            Confirm original value {displayValue(proposal.field, proposal.value)}
          </button>}
        </div>)}
        <button disabled={!selected || field === "other" || !reason.trim()} className={secondaryButton}
          onClick={() => guard(() => { void send("report_field"); })}>Report another difference</button>
        <button disabled={!reason.trim()} className={secondaryButton}
          onClick={() => guard(() => { void send("request_copy"); })}>Request a legible copy</button>
        {review.canRequestSupplier && <button disabled={!reason.trim()} className={secondaryButton}
          onClick={() => guard(() => { void send("request_supplier"); })}>Record request for a corrected invoice</button>}
      </fieldset>}
    {review.current && review.canLink && review.documentWait === "supplier_document" && <fieldset disabled={busy} className="space-y-2">
      <label className="block">Corrected invoice ID <input inputMode="numeric" value={replacement}
        onChange={e => setReplacement(e.target.value)} className={inputStyle} /></label>
      <label className="block">Reason for linking <textarea value={reason} maxLength={1000} onChange={e => setReason(e.target.value)}
        className={inputStyle} /></label>
      <button disabled={!/^[1-9][0-9]{0,8}$/.test(replacement) || !reason.trim()} className={secondaryButton}
        onClick={() => guard(() => { void send("link_supplier"); })}>Link corrected invoice</button>
    </fieldset>}
  </div>;
}
