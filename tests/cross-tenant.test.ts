import { beforeEach, describe, expect, it } from "vitest";
import { DELETE, GET } from "@/app/api/invoices/[id]/route";
import { OPTIONS, POST as exportWorkspace } from "@/app/api/workspace/export/route";
import { SESSION_COOKIE, createSession } from "@/lib/auth";
import { resetRateLimits } from "@/lib/rate-limit";
import { listInvoicesByOrg, resetStore } from "@/lib/store";

const BASE = "https://app.ledgerline.example";
const EXPORT_RATE_LIMIT = 5;

function cookieFor(userId: string): string {
  return `${SESSION_COOKIE}=${createSession(userId).token}`;
}

function invoiceRequest(id: string, userId?: string, method: "GET" | "DELETE" = "GET"): Request {
  const headers: Record<string, string> = {};
  if (userId) headers.cookie = cookieFor(userId);
  return new Request(`${BASE}/api/invoices/${id}`, { method, headers });
}

interface ExportOptions {
  userId?: string;
  orgId?: string;
  /** Defaults to the app's own origin. `null` sends no `Origin` header. */
  origin?: string | null;
  /** Raw request body, sent as is in place of the default `{ orgId }` JSON. */
  body?: string;
}

function exportRequest(options: ExportOptions = {}): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.userId) headers.cookie = cookieFor(options.userId);
  const origin = options.origin === undefined ? BASE : options.origin;
  if (origin !== null) headers.origin = origin;
  return new Request(`${BASE}/api/workspace/export`, {
    method: "POST",
    headers,
    body: options.body ?? JSON.stringify({ orgId: options.orgId ?? "org-alpha" }),
  });
}

/** Reads the store through the org-scoped list, the only invoice read that also exists on the baseline commit. */
function storedInvoiceIds(orgId: string): string[] {
  return listInvoicesByOrg(orgId).map((invoice) => invoice.id);
}

beforeEach(() => {
  resetStore();
  resetRateLimits();
});

describe("invoice tenant isolation", () => {
  it("lets a workspace read and delete its own invoice", async () => {
    const read = await GET(invoiceRequest("inv-alpha-1001", "user-alpha-admin"), {
      params: Promise.resolve({ id: "inv-alpha-1001" }),
    });
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({ id: "inv-alpha-1001", orgId: "org-alpha" });

    const removed = await DELETE(invoiceRequest("inv-alpha-1002", "user-alpha-admin", "DELETE"), {
      params: Promise.resolve({ id: "inv-alpha-1002" }),
    });
    expect(removed.status).toBe(204);
    expect(storedInvoiceIds("org-alpha")).toEqual(["inv-alpha-1001"]);
  });

  it("returns 404 when another workspace reads an invoice and leaks no fields", async () => {
    const res = await GET(invoiceRequest("inv-beta-2001", "user-alpha-admin"), {
      params: Promise.resolve({ id: "inv-beta-2001" }),
    });
    const text = await res.text();

    expect(res.status).toBe(404);
    expect(JSON.parse(text)).toEqual({ error: "Invoice not found" });
    expect(text).not.toContain("Kestrel");
    expect(text).not.toContain("org-beta");
    expect(storedInvoiceIds("org-beta")).toContain("inv-beta-2001");
  });

  it("returns 404 when another workspace tries to delete an invoice and leaves it intact", async () => {
    const res = await DELETE(invoiceRequest("inv-beta-2001", "user-alpha-admin", "DELETE"), {
      params: Promise.resolve({ id: "inv-beta-2001" }),
    });

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Invoice not found" });
    expect(storedInvoiceIds("org-beta")).toEqual(["inv-beta-2001", "inv-beta-2002"]);
  });

  it.each([
    ["GET", GET],
    ["DELETE", DELETE],
  ] as const)("answers %s for an unknown id exactly as for another workspace's id", async (method, handler) => {
    const unknown = await handler(invoiceRequest("inv-missing-9999", "user-alpha-admin", method), {
      params: Promise.resolve({ id: "inv-missing-9999" }),
    });
    const foreign = await handler(invoiceRequest("inv-beta-2001", "user-alpha-admin", method), {
      params: Promise.resolve({ id: "inv-beta-2001" }),
    });
    const unknownText = await unknown.text();

    expect(unknown.status).toBe(404);
    expect(JSON.parse(unknownText)).toEqual({ error: "Invoice not found" });
    expect(foreign.status).toBe(unknown.status);
    expect(await foreign.text()).toBe(unknownText);
    expect(storedInvoiceIds("org-beta")).toEqual(["inv-beta-2001", "inv-beta-2002"]);
  });

  it("rejects anonymous reads and deletes", async () => {
    const read = await GET(invoiceRequest("inv-alpha-1001"), { params: Promise.resolve({ id: "inv-alpha-1001" }) });
    const removed = await DELETE(invoiceRequest("inv-alpha-1001", undefined, "DELETE"), {
      params: Promise.resolve({ id: "inv-alpha-1001" }),
    });

    expect(read.status).toBe(401);
    expect(removed.status).toBe(401);
    expect(storedInvoiceIds("org-alpha")).toContain("inv-alpha-1001");
  });
});

describe("workspace export access control", () => {
  it("rejects anonymous exports without credentialed CORS headers", async () => {
    const res = await exportWorkspace(exportRequest({ orgId: "org-alpha", origin: "https://evil.example" }));

    expect(res.status).toBe(401);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
  });

  it("rejects a workspace member", async () => {
    const res = await exportWorkspace(exportRequest({ userId: "user-alpha-member", orgId: "org-alpha" }));

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Workspace admin access required" });
  });

  it("rejects an admin asking for another workspace and names no invoices", async () => {
    const res = await exportWorkspace(exportRequest({ userId: "user-alpha-admin", orgId: "org-beta" }));
    const text = await res.text();

    expect(res.status).toBe(403);
    expect(JSON.parse(text)).toEqual({ error: "Workspace access denied" });
    expect(text).not.toContain("Kestrel");
    expect(text).not.toContain("org-beta");
  });

  it("refuses a cross-origin export and never reflects the origin or credentials", async () => {
    const res = await exportWorkspace(
      exportRequest({ userId: "user-alpha-admin", orgId: "org-alpha", origin: "https://evil.example" }),
    );

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Cross-origin request refused" });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
  });

  it("refuses an export that sends no Origin header", async () => {
    const res = await exportWorkspace(exportRequest({ userId: "user-alpha-admin", orgId: "org-alpha", origin: null }));

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Cross-origin request refused" });
  });

  it("does not reflect an arbitrary origin on preflight", async () => {
    const res = OPTIONS(
      new Request(`${BASE}/api/workspace/export`, { method: "OPTIONS", headers: { origin: "https://evil.example" } }),
    );

    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
  });

  it("exports only the caller's workspace", async () => {
    const res = await exportWorkspace(exportRequest({ userId: "user-alpha-admin", orgId: "org-alpha" }));
    const body = (await res.json()) as { orgId: string; invoices: { id: string; orgId: string }[] };

    expect(res.status).toBe(200);
    expect(body.orgId).toBe("org-alpha");
    expect(body.invoices.map((invoice) => invoice.id)).toEqual(["inv-alpha-1001", "inv-alpha-1002"]);
    expect(body.invoices.every((invoice) => invoice.orgId === "org-alpha")).toBe(true);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
  });

  it("exports the session workspace when the body is empty", async () => {
    const res = await exportWorkspace(exportRequest({ userId: "user-alpha-admin", body: "" }));
    const body = (await res.json()) as { orgId: string; invoices: { id: string }[] };

    expect(res.status).toBe(200);
    expect(body.orgId).toBe("org-alpha");
    expect(body.invoices.map((invoice) => invoice.id)).toEqual(["inv-alpha-1001", "inv-alpha-1002"]);
  });

  it("rejects a malformed JSON body with 400", async () => {
    const res = await exportWorkspace(exportRequest({ userId: "user-alpha-admin", body: '{"orgId": "org-alpha"' }));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid JSON body" });
  });

  it("rejects a non-string orgId or a non-object body with 400", async () => {
    for (const body of [JSON.stringify({ orgId: 123 }), JSON.stringify(["org-alpha"]), "null"]) {
      const res = await exportWorkspace(exportRequest({ userId: "user-alpha-admin", body }));

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "Invalid orgId" });
    }
  });

  it("rate limits repeated exports", async () => {
    for (let attempt = 0; attempt < EXPORT_RATE_LIMIT; attempt += 1) {
      const res = await exportWorkspace(exportRequest({ userId: "user-alpha-admin", orgId: "org-alpha" }));
      expect(res.status).toBe(200);
    }

    const limited = await exportWorkspace(exportRequest({ userId: "user-alpha-admin", orgId: "org-alpha" }));
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("keeps the export rate limit separate for each workspace", async () => {
    for (let attempt = 0; attempt < EXPORT_RATE_LIMIT; attempt += 1) {
      const res = await exportWorkspace(exportRequest({ userId: "user-alpha-admin", orgId: "org-alpha" }));
      expect(res.status).toBe(200);
    }
    const limited = await exportWorkspace(exportRequest({ userId: "user-alpha-admin", orgId: "org-alpha" }));
    expect(limited.status).toBe(429);

    const other = await exportWorkspace(exportRequest({ userId: "user-beta-admin", orgId: "org-beta" }));
    const body = (await other.json()) as { orgId: string; invoices: { orgId: string }[] };

    expect(other.status).toBe(200);
    expect(body.orgId).toBe("org-beta");
    expect(body.invoices.every((invoice) => invoice.orgId === "org-beta")).toBe(true);
  });

  it("does not spend the workspace export quota on refused member requests", async () => {
    for (let attempt = 0; attempt <= EXPORT_RATE_LIMIT; attempt += 1) {
      const refused = await exportWorkspace(exportRequest({ userId: "user-alpha-member", orgId: "org-alpha" }));
      expect(refused.status).toBe(403);
      expect(await refused.json()).toEqual({ error: "Workspace admin access required" });
    }

    for (let attempt = 0; attempt < EXPORT_RATE_LIMIT; attempt += 1) {
      const res = await exportWorkspace(exportRequest({ userId: "user-alpha-admin", orgId: "org-alpha" }));
      expect(res.status).toBe(200);
    }
  });
});
