import "server-only";

import { client } from "@/db";
import { getListMetadata, type QueryExecutor } from "./repository";
import type { InvoiceReadScope } from "./scope";

export const postgresQuery: QueryExecutor = async <T extends Record<string, unknown>>(
  text: string,
  parameters: readonly unknown[],
): Promise<T[]> => client.unsafe(text, parameters as never[]) as unknown as Promise<T[]>;

type ListMetadata = Awaited<ReturnType<typeof getListMetadata>>;

// One entry per server process. A different scope, actor or database snapshot
// misses immediately. Concurrent misses can only replace the entry under their own key.
let lastMetadata: { key: string; value: ListMetadata } | undefined;

export async function readListMetadata(actorId: string, scope: InvoiceReadScope): Promise<ListMetadata> {
  return client.begin("isolation level repeatable read read only", async (tx) => {
    const [state] = await tx`SELECT pg_postmaster_start_time()::text AS started,
                                  pg_current_snapshot()::text AS snapshot`;
    const key = JSON.stringify([actorId, scope, state.started, state.snapshot]);
    if (lastMetadata?.key === key) return lastMetadata.value;

    const query: QueryExecutor = async (text, parameters) => tx.unsafe(text, parameters as never[]);
    const value = await getListMetadata(query, scope);
    lastMetadata = { key, value };
    return value;
  });
}

export {
  getInvoiceDetail,
  getInvoiceStats,
  listInvoices,
  recordInvoiceDetailAudit,
} from "./repository";
