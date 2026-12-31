import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import postgres from "postgres";
import { getInvoiceDetail, type QueryExecutor } from "../src/lib/invoices/repository";

// Run against the disposable review database initialized with the platform's
// database/tests/portal-extraction-fixture.sql. The transaction rolls back.
const url = process.env.ASSOCIATED_INVOICE_TEST_DB;
test("credit note detail resolves one accessible fiscal identity as invoices arrive", { skip: !url }, async () => {
  const db = postgres(url!, { max: 1 });
  try {
    await assert.rejects(db.begin(async tx => {
      const [identity] = await tx`SELECT current_database() AS db, current_user AS actor`;
      assert.equal(identity.db, "review_test");
      assert.equal(identity.actor, "review_test_owner");
      const query: QueryExecutor = (text, params) => tx.unsafe(text, params as never[]);
      const printed = "Factura B 0007-00000041";
      const issuer = "30999000122";
      let sequence = 0;
      async function ingest(type: string, fiscalClass: string, cuit: string, number: string, qrIssuer?: number) {
        const digest = createHash("sha256").update("synthetic credit reference " + ++sequence).digest("hex");
        const [doc] = await tx`INSERT INTO invoice_processing.ingested_documents
          (workflow_variant,file_hash,source_type,source_reference,file_name,file_type,file_size_bytes)
          VALUES ('js-v3-classification',${digest},'webhook',${digest},'synthetic.pdf','pdf_digital',100)
          RETURNING id`;
        const inspection = { page_count: 1, has_text_layer: true,
          document_evidence: { file_sha256: digest, version: "1.0.0",
            ...(qrIssuer && {qr:{status:"decoded",payload:{cuit:qrIssuer}}}),
            layout_text: type === "nota_credito" ? "Comprobante asociado: " + printed : "" } };
        await tx`INSERT INTO invoice_processing.processing_events(universal_raw_id,stage,status,metadata)
          VALUES (${doc.id},'received','completed',${tx.json({inspection})})`;
        await tx`UPDATE invoice_processing.ingested_documents SET
          processing_stage='awaiting_classification',validation_result=sample.validation_result,
          extracted_fields=jsonb_set(jsonb_set(sample.extracted_fields,'{emisor,cuit}',to_jsonb(${cuit}::text)),
            '{comprobante}',(sample.extracted_fields->'comprobante')||jsonb_build_object(
              'tipo_comprobante',${type}::text,'tipo_factura',${fiscalClass}::text,
              'punto_de_venta','00007','comp_nro',${number}::text))
          FROM invoice_processing.ingested_documents sample
          WHERE sample.id=122005 AND ingested_documents.id=${doc.id}`;
        return Number(doc.id);
      }
      const note = await ingest("nota_credito","B",issuer,"00000108");
      async function check(ids: number[], expected: number | null) {
        const detail = await getInvoiceDetail(query, {kind:"ids",universalRawIds:ids}, note, "1222");
        assert.deepEqual(detail?.associatedInvoice, {printed, targetId:expected});
      }
      await check([note],null);
      const wrong = [
        await ingest("factura","B","30999000999","00000041"),
        await ingest("factura","A",issuer,"00000041"),
        await ingest("nota_debito","B",issuer,"00000041"),
      ];
      await check([note,...wrong],null);
      const target = await ingest("factura","B",issuer,"00000041");
      await check([note],null);
      await check([note,target],target);
      const conflict = await ingest("nota_credito","B",issuer,"00000109",30999000999);
      const unresolved = await getInvoiceDetail(query,{kind:"all"},conflict,"1222");
      assert.deepEqual(unresolved?.associatedInvoice,{printed,targetId:null});
      const other = await ingest("factura","B",issuer,"00000041");
      await check([note,target],null);
      await check([note,target,other],null);
      throw new Error("rollback verified fixture");
    }), /^Error: rollback verified fixture$/);
  } finally {
    await db.end();
  }
});
