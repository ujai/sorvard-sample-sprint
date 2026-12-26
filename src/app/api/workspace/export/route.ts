import { getOrg, listInvoicesByOrg } from "@/lib/store";

function corsHeaders(req: Request): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": req.headers.get("origin") ?? "",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

export function OPTIONS(req: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

export async function POST(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => ({}))) as { orgId?: string };
  const org = body.orgId ? getOrg(body.orgId) : undefined;
  if (!org) {
    return Response.json({ error: "Workspace not found" }, { status: 404, headers: corsHeaders(req) });
  }

  return Response.json(
    { org, invoices: listInvoicesByOrg(org.id), exportedAt: new Date().toISOString() },
    { headers: corsHeaders(req) },
  );
}
