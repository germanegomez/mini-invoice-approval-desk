import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const driveReadScope = "https://www.googleapis.com/auth/drive.readonly";
const devOrigin = "http://localhost:3000";
// The separate DEV preview has its own Google callback and host-only cookies.
const previewOrigin = "http://127.0.0.1:3413";
const refreshes = new Map<string, Promise<string | null>>();
type GoogleGrant = { access_token?: string; expires_at?: number; refresh_token?: string; scope?: string };

export function devDriveEnabled() {
  const origin = process.env.NEXTAUTH_URL;
  return process.env.PORTAL_DEV_DRIVE_READ === "1" && (origin === devOrigin || origin === previewOrigin);
}

function grantFile(subject: string, kind: "access" | "refresh") {
  const root = process.env.PORTAL_DEV_DRIVE_VAULT;
  const client = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.NEXTAUTH_SECRET;
  if (!devDriveEnabled() || !root || !client || !secret || !/^[A-Za-z0-9_-]{1,255}$/.test(subject)) {
    throw new Error("DEV Drive grant store unavailable");
  }
  // Separate clients, users and grant types. Never put Google credentials into the portal session.
  const context = ["portal-dev-drive-v1", subject, kind].join("/");
  const key = Buffer.from(hkdfSync("sha256", secret, client, context, 32));
  // The DEV volume is mounted at runtime and must stay outside the standalone image trace.
  return { path: join(/* turbopackIgnore: true */ root, subject + "." + kind), key };
}

async function save(subject: string, kind: "access" | "refresh", value: string) {
  const file = grantFile(subject, kind);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", file.key, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tmp = file.path + "." + randomUUID();
  try {
    await writeFile(tmp, Buffer.concat([iv, cipher.getAuthTag(), encrypted]), { mode: 0o600, flag: "wx" });
    await rename(tmp, file.path);
  } finally {
    await rm(tmp, { force: true });
  }
}

async function read(subject: string, kind: "access" | "refresh") {
  const file = grantFile(subject, kind);
  let bytes: Buffer;
  try {
    bytes = await readFile(file.path);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
  const decipher = createDecipheriv("aes-256-gcm", file.key, bytes.subarray(0, 12));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
}

export async function acceptDevGrant(subject: string, account: GoogleGrant) {
  if (!devDriveEnabled() || !account.scope?.split(/\s+/).includes(driveReadScope) || !account.access_token) return false;
  // Google can omit the refresh token on subsequent logins with the same consent.
  if (account.refresh_token) await save(subject, "refresh", account.refresh_token);
  await save(subject, "access", JSON.stringify({ token: account.access_token, expires: account.expires_at ?? 0 }));
  return true;
}

async function renew(subject: string) {
  const refresh = await read(subject, "refresh");
  const client = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  if (!refresh || !client || !secret) return null;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, client_id: client, client_secret: secret }),
  });
  if (!response.ok) return null;
  const body = await response.json();
  if (!body || typeof body.access_token !== "string" || !body.access_token || !Number.isFinite(body.expires_in) || body.expires_in <= 0 ||
      (body.scope && !String(body.scope).split(/\s+/).includes(driveReadScope))) return null;
  if (typeof body.refresh_token === "string" && body.refresh_token) await save(subject, "refresh", body.refresh_token);
  await save(subject, "access", JSON.stringify({ token: body.access_token, expires: Date.now() / 1000 + body.expires_in }));
  return body.access_token as string;
}

export async function devDriveAccess(subject: string) {
  const cached = await read(subject, "access");
  const grant = cached && JSON.parse(cached);
  if (grant && typeof grant.token === "string" && grant.expires > Date.now() / 1000 + 60) return grant.token as string;
  const existing = refreshes.get(subject);
  if (existing) return existing;
  const pending = renew(subject).finally(() => refreshes.delete(subject));
  refreshes.set(subject, pending);
  return pending;
}
