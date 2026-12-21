import { client } from "@/db";
import { requireAuthenticatedUser } from "@/lib/auth/guard";
import { handleExtractionDecision } from "@/lib/tasks/controller";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleExtractionDecision(request, (await params).id, {
    authenticate: requireAuthenticatedUser,
    async decide(actor, invoice, input) {
      if (input.decision.startsWith("field_")) {
        let value = input.value;
        if (input.decision === "field_difference") value = JSON.stringify({ reason: input.reason });
        else if (input.decision === "field_regularize") value = JSON.stringify({ reason: input.reason, reference: input.value });
        else if (value && input.field !== "/subtotales_iva") value = JSON.stringify(value);
        else if (value) {
          try { JSON.parse(value); } catch { return { ok: false, status: 422, result: "invalid_vat" }; }
        }
        const [row] = await client`SELECT portal.answer_supplier_field(
          ${actor}::bigint, ${invoice}::integer, ${input.caseId}::text, ${input.expectedRevision}::integer,
          ${input.decision_id}::uuid, ${input.field}::text, ${input.decision.slice(6)}::text,
          ${value ?? null}::text::jsonb) AS result`;
        return row.result;
      }
      if (input.decision !== "match" && input.decision !== "difference") {
        const [row] = await client`SELECT portal.act_on_extraction_referral(
          ${actor}::bigint, ${invoice}::integer, ${input.caseId}::text, ${input.expectedRevision}::integer,
          ${input.decision_id}::uuid, ${input.decision}::text, ${input.field}::text,
          ${input.reason ?? null}::text, ${input.value ?? null}::text, ${input.difference ?? null}::text) AS result`;
        return row.result;
      }
      const [row] = await client`SELECT portal.decide_extraction_review(
        ${actor}::bigint, ${invoice}::integer, ${input.caseId}::text, ${input.expectedRevision}::integer,
        ${input.decision_id}::uuid, ${input.decision}::text, ${input.field}::text,
        ${input.reason ?? null}::text, ${input.approvalTask ?? null}::bigint) AS result`;
      return row.result;
    },
  });
}
