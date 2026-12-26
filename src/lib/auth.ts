import { getSession, getUser, saveSession, type Session } from "./store";

export const SESSION_COOKIE = "ledgerline_session";

/**
 * Stands in for the identity provider: Ledgerline has no sign-in page, so a session is minted for a seeded user.
 */
export function createSession(userId: string): Session {
  const user = getUser(userId);
  if (!user) throw new Error(`unknown user ${userId}`);
  const session: Session = { token: crypto.randomUUID(), userId: user.id, orgId: user.orgId, role: user.role };
  saveSession(session);
  return session;
}

function readSessionToken(req: Request): string | undefined {
  const header = req.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === SESSION_COOKIE) return value.join("=");
  }
  return undefined;
}

/** The caller's session, or the 401 response to return. */
export function requireSession(req: Request): Session | Response {
  const token = readSessionToken(req);
  const session = token ? getSession(token) : undefined;
  if (!session) return Response.json({ error: "Not signed in" }, { status: 401 });
  return session;
}

/** The 403 response when the caller is not a workspace admin; undefined when allowed. */
export function requireOrgAdmin(session: Session): Response | undefined {
  if (session.role === "admin") return undefined;
  return Response.json({ error: "Workspace admin access required" }, { status: 403 });
}
