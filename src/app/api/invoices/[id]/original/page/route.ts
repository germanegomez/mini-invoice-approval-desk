import { client } from "@/db";
import { requireAuthenticatedUser } from "@/lib/auth/guard";
import { parseUniversalRawId } from "@/lib/invoices/validation";
import { ZodError } from "zod";

export const dynamic = "force-dynamic";
const privateHeaders = { "Cache-Control":"private, no-store", Vary:"Cookie", "X-Content-Type-Options":"nosniff" };
const empty = (status: number) => new Response(null,{status,headers:privateHeaders});

export async function GET(request: Request, {params}: {params: Promise<{id:string}>}) {
  try {
    const actor = await requireAuthenticatedUser();
    const invoice = parseUniversalRawId((await params).id);
    const query = new URL(request.url).searchParams;
    const revision = Number(query.get("revision")), field = query.get("field");
    if (!Number.isSafeInteger(revision) || revision < 1 || revision > 2147483647 || !field || field.length > 256) return empty(400);
    const [row] = await client`SELECT u.google_subject AS subject,
      portal.invoice_original_link(u.id,${invoice}::integer) AS original,
      portal.review_field_locations(u.id,${invoice}::integer,${revision}::integer) AS locations
      FROM portal.users u WHERE u.id=${actor.id}::bigint AND u.enabled`;
    if (!row?.subject || !row.original) return empty(404);
    const index = row.locations, location = Object.hasOwn(index?.fields ?? {},field) ? index.fields[field] : null;
    if (index?.revision !== revision || !location || !Number.isInteger(location.page) || location.page < 1 ||
        !/^[a-f0-9]{64}$/.test(index.fileHash) || query.get("sha256") !== index.fileHash ||
        query.get("page") !== String(location.page)) return empty(409);
    const match = String(row.original).match(/^https:\/\/drive\.google\.com\/file\/d\/([\w-]{1,255})\/view(?:\?resourcekey=([\w-]{1,255}))?$/);
    if (!match) return empty(409);
    // The private renderer must perform a fresh Drive read as this Google subject,
    // hash the retrieved original and render the requested physical page.
    const endpoint = process.env.ORIGINAL_PAGE_RENDERER_URL;
    const secret = process.env.ORIGINAL_PAGE_RENDERER_TOKEN;
    if (!endpoint || !secret) return empty(503);
    const target = new URL(endpoint);
    if (target.protocol !== "https:" && !(target.protocol === "http:" && target.hostname === "127.0.0.1")) return empty(503);
    const upstream = await fetch(target,{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000),
      headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"},
      body:JSON.stringify({subject:row.subject,fileId:match[1],resourceKey:match[2],page:location.page,sha256:index.fileHash})});
    if (!upstream.ok) return empty([403,404].includes(upstream.status) ? 403 : upstream.status === 409 ? 409 : 503);
    if (upstream.headers.get("Content-Type") !== "image/png" || upstream.headers.get("X-Original-SHA256") !== index.fileHash ||
        upstream.headers.get("X-Original-Page") !== String(location.page)) return empty(409);
    return new Response(upstream.body,{headers:{...privateHeaders,"Content-Type":"image/png",
      "X-Original-SHA256":index.fileHash,"X-Original-Page":String(location.page)}});
  } catch (e) {
    if (e instanceof ZodError) return empty(400);
    const status = e instanceof Error && "status" in e ? e.status : undefined;
    return empty(status === 401 || status === 403 ? status : 503);
  }
}
