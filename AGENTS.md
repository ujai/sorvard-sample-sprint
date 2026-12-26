# Ledgerline agent notes

Ledgerline is a synthetic demo app built by Sorvard to show a one-week hardening sprint. It is not a client engagement and must never hold real customer data, real credentials or real personal information. Keep seeded names and invoice values obviously fictional.

## Commands

- Install: `pnpm install --frozen-lockfile`
- Typecheck: `pnpm typecheck`
- Tests: `pnpm test`
- Surface gate: `pnpm exec rimlatch check --base origin/main` (locally without a remote base, `pnpm check` compares the working tree with `rimlatch.lock.json`)

## Security rules

- Derive `orgId` from the verified session on every tenant-scoped read or write. Never trust `orgId`, `userId` or `role` from a request body, query or header.
- A record that exists in another workspace must answer the same way as an unknown id: `404` for invoice reads and deletes. Do not leak whether the id exists.
- Keep `POST /api/workspace/export` behind `requireSession`, `requireOrgAdmin`, `checkOrigin` and `checkRateLimit`. It sends no CORS headers and never reflects `Origin`.
- Add a cross-tenant test for every new tenant-scoped route: sign in as one workspace, confirm its own access works, then attack another workspace's record through the handler and assert `404` or `403`.
- Do not regenerate `rimlatch.lock.json` to silence a finding, and do not add suppressions or widen `rimlatch.policy.json` symbols without a reason in the PR. Regenerate the lock only when the surface change is intentional, and show the lock diff in review.
- Never add a credential-shaped public env var (no `NEXT_PUBLIC_*` secrets). Never commit `.env`, `.dev.vars` or `.open-next` output.
- Keep docs and comments in UK English with no em or en dashes.
