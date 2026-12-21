import "server-only";

import { randomUUID } from "node:crypto";
import { requireAuthenticatedUser } from "@/lib/auth/guard";
import { resolveInvoiceReadScope } from "./scope-resolver";
import {
  readListMetadata,
  getInvoiceDetail,
  getInvoiceStats,
  listInvoices,
  postgresQuery,
  recordInvoiceDetailAudit,
} from "./server-repository";
import type { InvoiceControllerDependencies } from "./controller";

export const invoiceControllerDependencies: InvoiceControllerDependencies = {
  authenticate: requireAuthenticatedUser,
  resolveScope: resolveInvoiceReadScope,
  list: (scope, filters, actor) => listInvoices(postgresQuery, scope, filters, actor),
  detail: (scope, id, actor) => getInvoiceDetail(postgresQuery, scope, id, actor),
  listMetadata: (user, scope) => readListMetadata(user.id, scope),
  stats: (scope) => getInvoiceStats(postgresQuery, scope),
  audit: (actor, id, result, requestId) =>
    recordInvoiceDetailAudit(postgresQuery, actor, id, result, requestId),
  createRequestId: randomUUID,
  now: () => new Date(),
};
