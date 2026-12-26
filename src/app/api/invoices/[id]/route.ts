import { requireSession } from "@/lib/auth";
import { deleteInvoiceForOrg, getInvoiceForOrg } from "@/lib/store";

interface RouteContext {
  params: Promise<{ id: string }>;
}

// A missing id and another workspace's id get the same answer, so the route is no existence oracle.
const notFound = (): Response => Response.json({ error: "Invoice not found" }, { status: 404 });

export async function GET(req: Request, { params }: RouteContext): Promise<Response> {
  const session = requireSession(req);
  if (session instanceof Response) return session;

  const { id } = await params;
  const invoice = getInvoiceForOrg(id, session.orgId);
  if (!invoice) return notFound();

  return Response.json(invoice);
}

export async function DELETE(req: Request, { params }: RouteContext): Promise<Response> {
  const session = requireSession(req);
  if (session instanceof Response) return session;

  const { id } = await params;
  if (!deleteInvoiceForOrg(id, session.orgId)) return notFound();

  return new Response(null, { status: 204 });
}
