import { requireAuthenticatedUser } from "@/lib/auth/guard";
import { client } from "@/db";
import { serveOriginal } from "@/lib/invoices/original";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return serveOriginal(request, (await params).id, {
    authenticate: requireAuthenticatedUser,
    async resolveLink(actor, invoice) {
      const query = new URL(request.url).searchParams;
      if (query.has("field") || query.has("revision")) {
        const revision = Number(query.get("revision")), field = query.get("field");
        if (!Number.isSafeInteger(revision) || revision < 1 || revision > 2147483647 || !field || field.length > 256) return null;
        const [selected] = await client`SELECT coalesce(portal.review_field_original(${actor}::bigint,${invoice}::integer,
          ${revision}::integer,${field}::text)->>'url', portal.invoice_original_link(${actor}::bigint,${invoice}::integer)) AS file_link`;
        return selected?.file_link ?? null;
      }
      const [row] = await client`SELECT portal.invoice_original_link(${actor}::bigint, ${invoice}::integer) AS file_link`;
      return row?.file_link ?? null;
    },
  });
}
export const HEAD = GET;
