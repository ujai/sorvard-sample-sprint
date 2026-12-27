import { requireOrgAdmin, requireSession } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { getOrg, listInvoicesByOrg } from "@/lib/store";

const EXPORT_LIMIT = 5;
const EXPORT_WINDOW_MS = 60_000;

/**
 * Cookie-authenticated export: only the app's own origin may call it, and a request with no `Origin` is refused.
 * No CORS headers are sent.
 */
function checkOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(req.url).origin;
  } catch {
    return false;
  }
}

export function OPTIONS(_req: Request): Response {
  return new Response(null, { status: 204, headers: { Allow: "POST" } });
}

export async function POST(req: Request): Promise<Response> {
  const session = requireSession(req);
  if (session instanceof Response) return session;

  const denied = requireOrgAdmin(session);
  if (denied) return denied;

  if (!checkOrigin(req)) {
    return Response.json({ error: "Cross-origin request refused" }, { status: 403 });
  }

  const limit = checkRateLimit(`export:${session.orgId}`, EXPORT_LIMIT, EXPORT_WINDOW_MS);
  if (!limit.allowed) {
    return Response.json(
      { error: "Too many exports. Try again later." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  // An empty body means the session workspace. Anything else must be a JSON object whose `orgId`, if sent, is a string.
  let requestedOrgId = session.orgId;
  const raw = await req.text();
  if (raw.trim() !== "") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return Response.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return Response.json({ error: "Invalid orgId" }, { status: 400 });
    }
    const { orgId } = parsed as { orgId?: unknown };
    if (orgId !== undefined) {
      if (typeof orgId !== "string") return Response.json({ error: "Invalid orgId" }, { status: 400 });
      requestedOrgId = orgId;
    }
  }
  if (requestedOrgId !== session.orgId) {
    return Response.json({ error: "Workspace access denied" }, { status: 403 });
  }

  const org = getOrg(session.orgId);
  if (!org) return Response.json({ error: "Workspace not found" }, { status: 404 });

  return Response.json({
    orgId: org.id,
    org,
    invoices: listInvoicesByOrg(org.id),
    exportedAt: new Date().toISOString(),
  });
}
