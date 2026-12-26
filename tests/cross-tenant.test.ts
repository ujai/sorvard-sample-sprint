import { beforeEach, describe, expect, it } from "vitest";
import { DELETE, GET } from "@/app/api/invoices/[id]/route";
import { OPTIONS, POST as exportWorkspace } from "@/app/api/workspace/export/route";
import { SESSION_COOKIE, createSession } from "@/lib/auth";
import { resetRateLimits } from "@/lib/rate-limit";
import { getInvoice, resetStore } from "@/lib/store";

const BASE = "https://app.ledgerline.example";
const EXPORT_RATE_LIMIT = 5;

function cookieFor(userId: string): string {
  return `${SESSION_COOKIE}=${createSession(userId).token}`;
}

function invoiceRequest(id: string, userId?: string): Request {
  const headers: Record<string, string> = {};
  if (userId) headers.cookie = cookieFor(userId);
  return new Request(`${BASE}/api/invoices/${id}`, { headers });
}

function exportRequest(options: { userId?: string; orgId?: string; origin?: string } = {}): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.userId) headers.cookie = cookieFor(options.userId);
  if (options.origin) headers.origin = options.origin;
  return new Request(`${BASE}/api/workspace/export`, {
    method: "POST",
    headers,
    body: JSON.stringify({ orgId: options.orgId ?? "org-alpha" }),
  });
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

    const removed = await DELETE(invoiceRequest("inv-alpha-1002", "user-alpha-admin"), {
      params: Promise.resolve({ id: "inv-alpha-1002" }),
    });
    expect(removed.status).toBe(204);
    expect(getInvoice("inv-alpha-1002")).toBeUndefined();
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
    expect(getInvoice("inv-beta-2001")).toMatchObject({ orgId: "org-beta" });
  });

  it("returns 404 when another workspace tries to delete an invoice and leaves it intact", async () => {
    const res = await DELETE(invoiceRequest("inv-beta-2001", "user-alpha-admin"), {
      params: Promise.resolve({ id: "inv-beta-2001" }),
    });

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Invoice not found" });
    expect(getInvoice("inv-beta-2001")).toMatchObject({ id: "inv-beta-2001", orgId: "org-beta" });
  });

  it("rejects anonymous reads and deletes", async () => {
    const read = await GET(invoiceRequest("inv-alpha-1001"), { params: Promise.resolve({ id: "inv-alpha-1001" }) });
    const removed = await DELETE(invoiceRequest("inv-alpha-1001"), { params: Promise.resolve({ id: "inv-alpha-1001" }) });

    expect(read.status).toBe(401);
    expect(removed.status).toBe(401);
    expect(getInvoice("inv-alpha-1001")).toBeDefined();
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
  });

  it("rejects an admin asking for another workspace and names no invoices", async () => {
    const res = await exportWorkspace(exportRequest({ userId: "user-alpha-admin", orgId: "org-beta" }));
    const text = await res.text();

    expect(res.status).toBe(403);
    expect(text).not.toContain("Kestrel");
    expect(text).not.toContain("org-beta");
  });

  it("refuses a cross-origin export and never reflects the origin or credentials", async () => {
    const res = await exportWorkspace(
      exportRequest({ userId: "user-alpha-admin", orgId: "org-alpha", origin: "https://evil.example" }),
    );

    expect(res.status).toBe(403);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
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

  it("rate limits repeated exports", async () => {
    for (let attempt = 0; attempt < EXPORT_RATE_LIMIT; attempt += 1) {
      const res = await exportWorkspace(exportRequest({ userId: "user-alpha-admin", orgId: "org-alpha" }));
      expect(res.status).toBe(200);
    }

    const limited = await exportWorkspace(exportRequest({ userId: "user-alpha-admin", orgId: "org-alpha" }));
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});
