# Ledgerline: Sorvard hardening sprint sample

Ledgerline is a synthetic demo application built by Sorvard to show what a buyer receives from a one-week US$2,500 hardening sprint on a TypeScript Next.js App Router and Cloudflare Workers app. It is not a client engagement, not a real product and contains no real customer data.

The repository has two commits on `main`:

1. `baseline: initial AI-built multi-tenant app` is the vulnerable state: Tenant A can read or delete Tenant B's invoice, and the workspace export has no session check, reflects any `Origin` with credentials and has no abuse limit.
2. `fix: harden invoice tenant isolation, workspace export auth, cross-tenant tests and rimlatch gate` fixes those handlers, adds runtime cross-tenant tests, wires the rimlatch surface gate and adds the written handover and rollback notes.

`sorvard-sample-sprint` has no remote yet. Publishing is a separate approval step.

## Run it

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm typecheck
pnpm check
```

`pnpm dev` runs the Next.js app locally and `pnpm build` checks the production build. `pnpm exec rimlatch check --base origin/main` is the CI gate once a remote exists.

## Routes

| Route | Access | Notes |
| --- | --- | --- |
| `GET /api/invoices/:id` | Any member of the invoice's workspace | Own workspace returns `200`; unknown id or another workspace's id returns `404`; anonymous returns `401` |
| `DELETE /api/invoices/:id` | Any member of the invoice's workspace | Own workspace returns `204`; unknown id or another workspace's id returns `404` and leaves the record intact |
| `POST /api/workspace/export` | Workspace admin, same origin | `401` anonymous, `403` non-admin or cross-origin or foreign `orgId`, `429` after five requests per minute per workspace |
| `OPTIONS /api/workspace/export` | Public preflight | Returns `204` with `Allow: POST` and no CORS headers |

## What the sprint delivers

- `tests/cross-tenant.test.ts`: runtime checks that sign in as one workspace and attack another. These fail on the baseline commit and pass on `main`.
- `rimlatch.policy.json` and `rimlatch.lock.json`: the declared surface lock for the four route entries and the Worker config. `pnpm check` passes on `main`.
- `.github/workflows/ci.yml`: install, typecheck, tests and the rimlatch ratchet.
- `HANDOVER.md`: scope, fixes, verified workflows, static-check limits and out-of-scope items with effort estimates.
- `ROLLBACK.md`: one-page triage, rollback and containment checklist.
- `AGENTS.md`: rules for agents and contributors; `CLAUDE.md` is a symlink to it.

## Deliberately small

- The store in `src/lib/store.ts` is an in-memory synthetic dataset that resets when the process restarts. There is no database, seed script or migration.
- `src/lib/auth.ts` mints a session for a seeded user as a test seam. There is no sign-in page or identity provider.
- The rate limiter is per-process memory. `HANDOVER.md` lists the durable version as out of scope with an estimate.
- All names, invoices and domains are fictional examples.
