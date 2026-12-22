import { client } from "@/db";
import { requireAuthenticatedUser } from "@/lib/auth/guard";
import { parseUniversalRawId } from "@/lib/invoices/validation";
import { ZodError } from "zod";
import { devDriveAccess, devDriveEnabled } from "@/lib/auth/dev-drive";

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
      portal.review_field_original(u.id,${invoice}::integer,${revision}::integer,${field}::text) AS original
      FROM portal.users u WHERE u.id=${actor.id}::bigint AND u.enabled`;
    if (!row?.subject) return empty(404);
    const location = row.original;
    const fileHash = location?.fileHash;
    if (!location?.url || !Number.isInteger(location.page) || location.page < 1 ||
        !/^[a-f0-9]{64}$/.test(fileHash) || query.get("sha256") !== fileHash ||
        query.get("page") !== String(location.page)) return empty(409);
    const match = String(location.url).match(/^https:\/\/drive\.google\.com\/file\/d\/([\w-]{1,255})\/view(?:\?resourcekey=([\w-]{1,255}))?$/);
    if (!match) return empty(409);
    // The private renderer must perform a fresh Drive read as this Google subject,
    // hash the retrieved original and render the requested physical page.
    const endpoint = process.env.ORIGINAL_PAGE_RENDERER_URL;
    const secret = process.env.ORIGINAL_PAGE_RENDERER_TOKEN;
    if (!endpoint || !secret) return empty(503);
    const target = new URL(endpoint);
    if (target.protocol !== "https:" && !(target.protocol === "http:" && target.hostname === "127.0.0.1")) return empty(503);
    const headers: Record<string,string> = {Authorization:"Bearer "+secret,"Content-Type":"application/json"};
    if (devDriveEnabled()) {
      // The DEV renderer shares the portal's network namespace. Never forward the grant to a configurable origin.
      if (target.href !== "http://127.0.0.1:8001/v1/original-page") return empty(503);
      if (!actor.devDriveSubject || actor.devDriveSubject !== row.subject) return empty(403);
      const access = await devDriveAccess(actor.devDriveSubject);
      if (!access) return empty(403);
      headers["X-Operator-Drive-Authorization"] = "Bearer "+access;
    }
    const upstream = await fetch(target,{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000),
      headers,
      body:JSON.stringify({subject:row.subject,fileId:match[1],resourceKey:match[2],page:location.page,sha256:fileHash})});
    if (!upstream.ok) return empty([403,404].includes(upstream.status) ? 403 : upstream.status === 409 ? 409 : 503);
    if (upstream.headers.get("Content-Type") !== "image/png" || upstream.headers.get("X-Original-SHA256") !== fileHash ||
        upstream.headers.get("X-Original-Page") !== String(location.page)) return empty(409);
    return new Response(upstream.body,{headers:{...privateHeaders,"Content-Type":"image/png",
      "X-Original-SHA256":fileHash,"X-Original-Page":String(location.page)}});
  } catch (e) {
    if (e instanceof ZodError) return empty(400);
    const status = e instanceof Error && "status" in e ? e.status : undefined;
    return empty(status === 401 || status === 403 ? status : 503);
  }
}
