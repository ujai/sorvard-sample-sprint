import { beforeEach, describe, expect, it } from "vitest";
import { GET } from "@/app/api/invoices/[id]/route";
import { POST as exportWorkspace } from "@/app/api/workspace/export/route";
import { SESSION_COOKIE, createSession } from "@/lib/auth";
import { resetRateLimits } from "@/lib/rate-limit";
import { resetStore } from "@/lib/store";

const BASE = "https://app.ledgerline.example";

function cookieFor(userId: string): string {
  return `${SESSION_COOKIE}=${createSession(userId).token}`;
}

beforeEach(() => {
  resetStore();
  resetRateLimits();
});

describe("invoices", () => {
  it("returns an invoice to a signed-in user", async () => {
    const req = new Request(`${BASE}/api/invoices/inv-alpha-1001`, { headers: { cookie: cookieFor("user-alpha-admin") } });
    const res = await GET(req, { params: Promise.resolve({ id: "inv-alpha-1001" }) });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: "inv-alpha-1001", customer: "Northwind Haulage" });
  });

  it("asks an anonymous caller to sign in", async () => {
    const req = new Request(`${BASE}/api/invoices/inv-alpha-1001`);
    const res = await GET(req, { params: Promise.resolve({ id: "inv-alpha-1001" }) });

    expect(res.status).toBe(401);
  });
});

describe("workspace export", () => {
  it("exports the workspace invoices", async () => {
    const req = new Request(`${BASE}/api/workspace/export`, {
      method: "POST",
      headers: { cookie: cookieFor("user-alpha-admin"), "content-type": "application/json", origin: BASE },
      body: JSON.stringify({ orgId: "org-alpha" }),
    });
    const res = await exportWorkspace(req);
    const body = (await res.json()) as { invoices: { id: string }[] };

    expect(res.status).toBe(200);
    expect(body.invoices.map((invoice) => invoice.id)).toEqual(["inv-alpha-1001", "inv-alpha-1002"]);
  });
});
