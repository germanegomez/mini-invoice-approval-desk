import { requireAuthenticatedUser, AuthAccessError } from "@/lib/auth/guard";
import { metricConfig, sample } from "@/lib/list-metrics";

export async function POST(request: Request) {
  const config = metricConfig();
  if (!config) return new Response(null, { status: 404 });
  if (request.headers.get("origin") !== new URL(process.env.NEXTAUTH_URL!).origin ||
      request.headers.get("content-type") !== "application/json") return new Response(null, { status: 403 });
  const length = Number(request.headers.get("content-length"));
  if (!(length > 0 && length <= 256)) return new Response(null, { status: 413 });
  try {
    await requireAuthenticatedUser();
    const result = sample.safeParse(await request.json().catch(() => null));
    if (!result.success) return new Response(null, { status: 400 });
    console.info(JSON.stringify({ stream: "portal-list-metrics", day: new Date().toISOString().slice(0,10),
      ...config, ...result.data }));
    return new Response(null, { status: 204 });
  } catch (error) {
    return new Response(null, { status: error instanceof AuthAccessError ? error.status : 503 });
  }
}
