# Ledgerline: Sorvard hardening sprint sample

Ledgerline is a synthetic demo application built by Sorvard to show what a buyer receives from a one-week US$2,500 hardening sprint on a TypeScript Next.js App Router and Cloudflare Workers app. It is not a client engagement, not a real product and contains no real customer data.

Two reference commits on `main` carry the sprint:

1. `e36aee4` (`baseline: initial AI-built multi-tenant app`) is the vulnerable baseline: Tenant A can read or delete Tenant B's invoice, and the workspace export has no session check, reflects any `Origin` with credentials and has no abuse limit.
2. `44e1093` (`fix: harden invoice tenant isolation, workspace export auth, cross-tenant tests and rimlatch gate`) is the initial hardening: it fixes those handlers, adds runtime cross-tenant tests, wires the rimlatch surface gate and adds the written handover and rollback notes.

Compare the two at https://github.com/ujai/sorvard-sample-sprint/compare/e36aee4...44e1093. Later commits are housekeeping and polish: stricter request validation on the export, extra tests, pinned CI actions and the public repository files.

## Run it

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm typecheck
pnpm check
```

`pnpm dev` runs the Next.js app locally and `pnpm build` checks the production build. `pnpm exec rimlatch check --base origin/main` is the surface gate that CI runs against the base branch.

## Reproduce the baseline failure

Check out `e36aee4` in a fresh disposable directory, for example with `git worktree add --detach "$(mktemp -d)" e36aee4`, then copy `tests/cross-tenant.test.ts` from `main` into that directory's `tests/` folder. Run `pnpm install --frozen-lockfile` and `pnpm test` there. The test file only imports symbols that exist on `e36aee4`, including `listInvoicesByOrg` and `resetRateLimits`, so no edits are needed for the copy to compile. On that baseline the suite reports `Test Files 1 failed | 1 passed (2)` and `Tests 17 failed | 5 passed (22)`: the 3 original tests in `tests/invoices.test.ts` and the 2 tests that use the app's own workspace or no session at all pass, while every attack on another workspace fails. The same suite passes 22 of 22 on `main`.

## Routes

| Route | Access | Notes |
| --- | --- | --- |
| `GET /api/invoices/:id` | Any member of the invoice's workspace | Own workspace returns `200`; unknown id or another workspace's id returns `404`; anonymous returns `401` |
| `DELETE /api/invoices/:id` | Any member of the invoice's workspace | Own workspace returns `204`; unknown id or another workspace's id returns `404` and leaves the record intact |
| `POST /api/workspace/export` | Workspace admin, same origin | `401` anonymous, `403` non-admin, missing or cross-origin `Origin`, or foreign `orgId`, `400` malformed JSON or non-string `orgId`, `429` after five requests per minute per workspace |
| `OPTIONS /api/workspace/export` | Public preflight | Returns `204` with `Allow: POST` and no CORS headers |

## What the sprint delivers

- `tests/cross-tenant.test.ts`: runtime checks that sign in as one workspace and attack another. These fail on the baseline commit and pass on `main`.
- `rimlatch.policy.json` and `rimlatch.lock.json`: the declared surface lock for the four route entries and the Worker config. `pnpm check` passes on `main`.
- `.github/workflows/ci.yml`: install, typecheck, tests, production build and the rimlatch ratchet, with every action pinned to a commit SHA.
- `HANDOVER.md`: scope, fixes, verified workflows, static-check limits and out-of-scope items with effort estimates.
- `ROLLBACK.md`: one-page triage, rollback and containment checklist.
- `AGENTS.md`: rules for agents and contributors; `CLAUDE.md` is a symlink to it.

## Deliberately small

- The store in `src/lib/store.ts` is an in-memory synthetic dataset that resets when the process restarts. There is no database, seed script or migration.
- `src/lib/auth.ts` mints a session for a seeded user as a test seam. There is no sign-in page or identity provider, and no session can be minted over HTTP, so the authenticated paths are exercised by the Vitest suite rather than curl.
- The rate limiter is per-process memory. `HANDOVER.md` lists the durable version as out of scope with an estimate.
- All names, invoices and domains are fictional examples.
