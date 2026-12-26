import { requireOrgAdmin, requireSession } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { getOrg, listInvoicesByOrg } from "@/lib/store";

const EXPORT_LIMIT = 5;
const EXPORT_WINDOW_MS = 60_000;

/** Cookie-authenticated export: only the app's own origin may call it. No CORS headers are sent. */
function checkOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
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

  const body = (await req.json().catch(() => null)) as { orgId?: unknown } | null;
  const requestedOrgId = typeof body?.orgId === "string" ? body.orgId : session.orgId;
  if (requestedOrgId !== session.orgId) {
    return Response.json({ error: "Workspace not found" }, { status: 403 });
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
