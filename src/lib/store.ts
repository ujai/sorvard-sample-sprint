export type Role = "admin" | "member";

export interface Org {
  id: string;
  name: string;
}

export interface User {
  id: string;
  orgId: string;
  email: string;
  role: Role;
}

export interface Invoice {
  id: string;
  orgId: string;
  customer: string;
  amountCents: number;
  currency: string;
  status: "draft" | "sent" | "paid";
  issuedAt: string;
}

export interface Session {
  token: string;
  userId: string;
  orgId: string;
  role: Role;
}

const SEED_ORGS: Org[] = [
  { id: "org-alpha", name: "Alpha Freight Ltd" },
  { id: "org-beta", name: "Beta Dental Group" },
];

const SEED_USERS: User[] = [
  { id: "user-alpha-admin", orgId: "org-alpha", email: "amira@alpha.example", role: "admin" },
  { id: "user-alpha-member", orgId: "org-alpha", email: "tom@alpha.example", role: "member" },
  { id: "user-beta-admin", orgId: "org-beta", email: "priya@beta.example", role: "admin" },
  { id: "user-beta-member", orgId: "org-beta", email: "dan@beta.example", role: "member" },
];

const SEED_INVOICES: Invoice[] = [
  { id: "inv-alpha-1001", orgId: "org-alpha", customer: "Northwind Haulage", amountCents: 482_000, currency: "GBP", status: "sent", issuedAt: "2026-11-03" },
  { id: "inv-alpha-1002", orgId: "org-alpha", customer: "Harbour Cold Storage", amountCents: 129_950, currency: "GBP", status: "paid", issuedAt: "2026-11-17" },
  { id: "inv-beta-2001", orgId: "org-beta", customer: "Kestrel Orthodontics Lab", amountCents: 76_400, currency: "GBP", status: "sent", issuedAt: "2026-11-09" },
  { id: "inv-beta-2002", orgId: "org-beta", customer: "Brightsmile Supplies", amountCents: 18_250, currency: "GBP", status: "draft", issuedAt: "2026-11-21" },
];

const orgs = new Map<string, Org>(SEED_ORGS.map((org) => [org.id, org]));
const users = new Map<string, User>(SEED_USERS.map((user) => [user.id, user]));
const invoices = new Map<string, Invoice>();
const sessions = new Map<string, Session>();

/** Restores the seed data and signs everyone out. */
export function resetStore(): void {
  invoices.clear();
  for (const invoice of SEED_INVOICES) invoices.set(invoice.id, { ...invoice });
  sessions.clear();
}

resetStore();

export function getOrg(id: string): Org | undefined {
  return orgs.get(id);
}

export function getUser(id: string): User | undefined {
  return users.get(id);
}

export function getInvoice(id: string): Invoice | undefined {
  return invoices.get(id);
}

export function getInvoiceForOrg(id: string, orgId: string): Invoice | undefined {
  const invoice = invoices.get(id);
  return invoice && invoice.orgId === orgId ? invoice : undefined;
}

export function deleteInvoiceForOrg(id: string, orgId: string): boolean {
  const invoice = invoices.get(id);
  if (!invoice || invoice.orgId !== orgId) return false;
  return invoices.delete(id);
}

export function listInvoicesByOrg(orgId: string): Invoice[] {
  return [...invoices.values()].filter((invoice) => invoice.orgId === orgId);
}

export function saveSession(session: Session): void {
  sessions.set(session.token, session);
}

export function getSession(token: string): Session | undefined {
  return sessions.get(token);
}
