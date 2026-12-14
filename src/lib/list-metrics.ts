import "server-only";
import { z } from "zod";

const ms = z.number().int().min(0).max(86400000);
const journey = z.object({ kind: z.literal("journey"), journey: z.enum(["open", "return", "tab", "search", "vendor", "page"]),
  source: z.enum(["cache", "load"]), ms });
export const sample = z.union([
  z.object({ kind: z.literal("inp"), ms }).strict(),
  journey.extend({ outcome: z.enum(["rows", "empty"]), totalsMs: ms }).strict(),
  journey.extend({ outcome: z.enum(["error", "superseded"]) }).strict(),
]);

export function metricConfig() {
  const environment = process.env.PORTAL_METRICS_ENV;
  const version = process.env.PORTAL_METRICS_VERSION;
  if (!environment || !["dev", "prod", "synthetic"].includes(environment) ||
      !version || !/^[0-9a-f]{40}$/.test(version)) return null;
  return { environment, version };
}

export function sampleVisit() {
  const config = metricConfig();
  return config !== null && (config.environment === "synthetic" || Math.random() < 0.1);
}
