import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { acceptDevGrant, devDriveAccess, devDriveEnabled, driveReadScope } from "../src/lib/auth/dev-drive";

test("DEV consent is scoped to the operator and reused across invoice reads", async (t) => {
  const vault = await mkdtemp(join(tmpdir(), "portal-drive-test-"));
  const settings = {
    PORTAL_DEV_DRIVE_READ: "1",
    PORTAL_DEV_DRIVE_VAULT: vault,
    NEXTAUTH_URL: "http://localhost:3000",
    GOOGLE_CLIENT_ID: "synthetic-client",
    GOOGLE_CLIENT_SECRET: "synthetic-client-secret",
    NEXTAUTH_SECRET: "synthetic-session-secret",
  };
  for (const [name, value] of Object.entries(settings)) {
    const original = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (original === undefined) delete process.env[name];
      else process.env[name] = original;
    });
  }
  t.after(() => rm(vault, { force: true, recursive: true }));
  const grant = { scope: driveReadScope, access_token: "synthetic-access", refresh_token: "synthetic-refresh" };
  process.env.NEXTAUTH_URL = "https://portal.example.test";
  assert.equal(devDriveEnabled(), false);
  assert.equal(await acceptDevGrant("operator", grant), false);
  process.env.NEXTAUTH_URL = "http://127.0.0.1:3413";
  assert.equal(devDriveEnabled(), true);
  process.env.NEXTAUTH_URL = settings.NEXTAUTH_URL;
  assert.equal(await acceptDevGrant("operator", { ...grant, scope: "openid profile" }), false);
  assert.equal(await acceptDevGrant("operator", grant), true);
  assert.equal((await readFile(join(vault, "operator.refresh"))).includes(grant.refresh_token), false);
  assert.equal(await acceptDevGrant("operator", { ...grant, refresh_token: undefined }), true);
  const refresh = t.mock.method(globalThis, "fetch", async (url: RequestInfo | URL, options?: RequestInit) => {
    assert.equal(url, "https://oauth2.googleapis.com/token");
    assert.ok(options?.body instanceof URLSearchParams);
    assert.equal(options.body.get("refresh_token"), grant.refresh_token);
    return Response.json({ access_token: "renewed", expires_in: 3600, scope: driveReadScope });
  });
  assert.deepEqual(await Promise.all([devDriveAccess("operator"), devDriveAccess("operator")]), ["renewed", "renewed"]);
  assert.equal(await devDriveAccess("operator"), "renewed");
  assert.equal(await devDriveAccess("another-operator"), null);
  assert.equal(refresh.mock.callCount(), 1);
  await acceptDevGrant("operator", grant);
  refresh.mock.mockImplementation(async () => Response.json({ error: "invalid_grant" }, { status: 400 }));
  assert.equal(await devDriveAccess("operator"), null);
});
