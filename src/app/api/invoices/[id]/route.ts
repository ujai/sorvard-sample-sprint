import { requireSession } from "@/lib/auth";
import { deleteInvoice, getInvoice } from "@/lib/store";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const notFound = (): Response => Response.json({ error: "Invoice not found" }, { status: 404 });

export async function GET(req: Request, { params }: RouteContext): Promise<Response> {
  const session = requireSession(req);
  if (session instanceof Response) return session;

  const { id } = await params;
  const invoice = getInvoice(id);
  if (!invoice) return notFound();

  return Response.json(invoice);
}

export async function DELETE(req: Request, { params }: RouteContext): Promise<Response> {
  const session = requireSession(req);
  if (session instanceof Response) return session;

  const { id } = await params;
  if (!deleteInvoice(id)) return notFound();

  return new Response(null, { status: 204 });
}
