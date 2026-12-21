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
  assert.match(html, /Extraction confidence was too low for automatic approval/);
  assert.match(html, /No specific field was flagged/);
  assert.match(html, /Record a matching value/);
  assert.match(html, /I found a difference/);
  assert.doesNotMatch(html, /<select|<textarea|Value matches · close review/);
  assert.doesNotMatch(html, /confidence_below_auto_approval|Correct value|Also approve/);
  assert.doesNotMatch(renderCase({ canDecide: false }), /Record a matching value|I found a difference/);
});

test("a general warning with another reason does not claim low confidence", () => {
  const html = renderCase({ warnings: ["validator_warning"] });
  assert.match(html, /flagged the document for a manual check/);
  assert.doesNotMatch(html, /confidence was too low/);
});

test("two observed fields start collapsed and show English names", () => {
  const html = renderCase({ observedFields: ["/importes/importe_total", "/comprobante/moneda/codigo"] });
  assert.equal(html.match(/aria-expanded="false"/g)?.length, 2);
  assert.match(html, /Invoice total/);
  assert.match(html, /Currency/);
  assert.doesNotMatch(html, /Document review|<select/);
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
  const html = renderToStaticMarkup(createElement(SupplierFieldReview, { ...shared, review: { ...review, posted: false },
    points: [point, { ...point, field_key: "/subtotales_iva", label: "Desglose de IVA", state: "pending" }],
    openOriginal: () => {}, onPlacement: () => {} }));
  assert.match(html, /aria-expanded="false"[^>]*>[\s\S]*?Unit price \(line 1\)/);
  assert.match(html, /aria-expanded="true"[^>]*>[\s\S]*?VAT breakdown/);
  assert.match(html, /Matches/);
  assert.match(html, /Correct value/);
});

test("confidence reviews group extracted values in header and printed line order", () => {
  const criticalFields = [
    { path: "/comprobante/comp_nro", position: 0, line: null, value: "00000007", score: 0.949 },
    { path: "/items/0/descripcion", position: 1, line: "3", value: "Synthetic label", score: 0.85 },
    { path: "/items/0/precio_unitario", position: 1, line: "3", value: "123.4521", score: 0.9 },
  ];
  const html = renderCase({ criticalFields });
  assert.match(html, /3<\/span> fields to verify/);
  assert.equal(html.match(/aria-expanded="false"/g)?.length, 2);
  for (const text of ["Invoice header", "Line 3", "00000007", "94.9%", "Synthetic label", "123,4521", "2 pending"])
    assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /Document review|Other field|<select/);
  assert.doesNotMatch(renderCase({ criticalFields, canDecide: false }), /Record review outcome/);
});

test("critical fields expose independent decisions and keep reported differences visible", () => {
  const keys = ["/items/0/cantidad", "/items/0/precio_unitario", "/items/0/subtotal"];
  const states = ["match", "difference", "pending"] as const;
  const points = keys.map((field_key,i) => ({ field_key, label: field_key, read_value: "10", case_instance: "test",
    state: states[i], can_answer: true, absent_allowed: null, price_source: null }));
  for (const posted of [true, false]) {
    const html = renderToStaticMarkup(createElement(SupplierFieldReview, { ...shared, points, openOriginal() {}, onPlacement() {},
      review: { ...review, posted, fieldAccounting: true, fieldActivity: { [keys[1]]: { actor: "Reviewer", at: "", reportedReason: "Different price", proposal: null } },
        criticalFields: keys.map(path => ({ path, position: 1, line: "1", value: "10", score: 0.9 })) } }));
    assert.equal(html.match(/>Matches</g)?.length, 1);
    assert.equal(html.match(/>Report difference</g)?.length, 1);
    assert.match(html, /2<\/span> fields to verify/);
    assert.match(html, /Matched/);
    assert.match(html, /Different price/);
    assert.match(html, posted ? /With Accounting/ : /In correction/);
    assert.match(html, posted ? /Accounting resolution/ : /Propose correction/);
    assert.doesNotMatch(html, /close review/i);
  }
});
