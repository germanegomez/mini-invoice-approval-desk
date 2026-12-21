import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ExtractionReviewPanel } from "../src/components/ExtractionReviewPanel";
import { SupplierFieldReview } from "../src/components/SupplierFieldReview";
import type { ExtractionReview, InvoiceDetail, SupplierFieldPoint } from "../src/types/invoice";

const review: ExtractionReview = {
  caseId: "test-case", revision: 1, warnings: ["confidence_below_auto_approval"], observedFields: [],
  values: { importe_total: "200", moneda: "USD" }, current: true, posted: true, canDecide: true,
  status: "pending", referral: null,
};
const invoice = { hasOriginal: true, allowedActions: [], task: null } as unknown as InvoiceDetail;
const shared = { invoice, guard: () => {}, onChanged: () => {} };
const renderCase = (changes: Partial<ExtractionReview> = {}) =>
  renderToStaticMarkup(createElement(ExtractionReviewPanel, { ...shared, review: { ...review, ...changes } }));

test("a posted general review opens a single document row with case-level actions", () => {
  const html = renderCase();
  assert.match(html, /Document review/);
  assert.match(html, /aria-expanded="true"/);
  assert.match(html, /Compare the posted invoice/);
  assert.match(html, /Value matches · close review/);
  assert.match(html, /Report a difference/);
  assert.doesNotMatch(html, /confidence_below_auto_approval|Correct value|Also approve/);
  assert.doesNotMatch(renderCase({ canDecide: false }), /Value matches · close review|Report a difference/);
});

test("two observed fields start collapsed and show English names", () => {
  const html = renderCase({ observedFields: ["/importes/importe_total", "/comprobante/moneda/codigo"] });
  assert.equal(html.match(/aria-expanded="false"/g)?.length, 2);
  assert.match(html, /Invoice total/);
  assert.match(html, /Currency/);
  assert.doesNotMatch(html, /Document review/);
});

test("accounting and correction referrals keep their own decisions", () => {
  const referral = { referral: "regularization", accounting: true } as const;
  assert.match(renderCase(referral), /Complete regularization/);
  assert.doesNotMatch(renderCase({ ...referral, accounting: false }), /Complete regularization/);
  const correction = renderCase({ posted: false, referral: "correction", canRequestSupplier: true });
  assert.match(correction, /Propose correction/);
  assert.match(correction, /Request a legible copy/);
  assert.match(correction, /Record request for a corrected invoice/);
  assert.doesNotMatch(correction, /Value matches · close review/);
});

test("the single outstanding supplier field opens even with another completed field", () => {
  const point: SupplierFieldPoint = { field_key: "/items/0/precio_unitario", label: "Precio unitario · renglón 1",
    read_value: "200", case_instance: "test", state: "match", can_answer: true, absent_allowed: null, price_source: null };
  const html = renderToStaticMarkup(createElement(SupplierFieldReview, { ...shared, review,
    points: [point, { ...point, field_key: "/subtotales_iva", label: "Desglose de IVA", state: "pending" }],
    openOriginal: () => {}, onPlacement: () => {} }));
  assert.match(html, /aria-expanded="false"[^>]*>[\s\S]*?Unit price \(line 1\)/);
  assert.match(html, /aria-expanded="true"[^>]*>[\s\S]*?VAT breakdown/);
  assert.match(html, /Confirm value/);
  assert.match(html, /Correct value/);
});
