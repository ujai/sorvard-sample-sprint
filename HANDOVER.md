# Ledgerline hardening sprint: handover

This is a written handover for a synthetic one-week Sorvard hardening sprint on Ledgerline, a small Next.js App Router and Cloudflare Workers app. Ledgerline is a demo built by Sorvard to show the deliverables. It is not a client engagement, and every organisation, user, invoice and domain in the repository is fictional.

## Scope and what was reviewed

Reviewed at the baseline commit `baseline: initial AI-built multi-tenant app`:

- `src/app/api/invoices/[id]/route.ts`: `GET` and `DELETE` only checked that a session existed and then looked up or removed the invoice by id alone. Any signed-in user from any workspace could read or delete another workspace's invoice (classic IDOR).
- `src/app/api/workspace/export/route.ts`: `POST` had no authentication, trusted `orgId` from the request body, echoed any `Origin` back in `Access-Control-Allow-Origin` with `Access-Control-Allow-Credentials: true`, and had no rate or abuse limit. `OPTIONS` reflected the same unsafe headers.
- `wrangler.jsonc`: `workers_dev` and `preview_urls` were unset, which leaves both enabled on a production Worker.

## What was fixed

The hardening commit changes both handlers and the Worker config:

- Invoice `GET` and `DELETE` derive `orgId` from the verified session and call `getInvoiceForOrg` or `deleteInvoiceForOrg`. A missing id and another workspace's id return the same `404` body, so the route reveals nothing about whether the id exists. A cross-tenant delete removes nothing.
- Workspace export now requires `requireSession` and `requireOrgAdmin`, refuses with `403` a request whose `Origin` is absent or does not match its own origin exactly, and limits admin requests to five per minute per workspace with `checkRateLimit` and `429` plus `Retry-After`.
- The export body is validated before use. An empty body means the session workspace. Malformed JSON, a body that is not a JSON object, or an `orgId` that is not a string returns `400`. A body `orgId` that does not match the session's workspace returns `403`. The response exports only the session workspace and includes `orgId`.
- The reflected credentialed CORS headers are gone. Export and preflight send no `Access-Control-Allow-Origin` or `Access-Control-Allow-Credentials` header. The app has no cross-origin browser consumer, so strict same-origin is the allowlist. If a partner integration needs access later, add an explicit origin allowlist with token auth and no credentials.
- `wrangler.jsonc` sets `workers_dev: false` and `preview_urls: false`.
- The store no longer exports an unscoped invoice lookup. Handlers can only reach invoices through `getInvoiceForOrg`, `deleteInvoiceForOrg` and `listInvoicesByOrg`.

## Verified handler workflows

Two customer-data workflows are locked in by `tests/cross-tenant.test.ts`. Both fail on the baseline handlers and pass on `main`.

1. **Invoice read and delete isolation.** Signed in as a Tenant A admin, the test reads and deletes Tenant A's own invoice (`200` then `204`), then tries to `GET` and `DELETE` Tenant B's invoice. Both return `404`, the response body names no Tenant B fields, and Tenant B's invoice is still in the store afterwards. An unknown id returns the same `404` status and `{ error: "Invoice not found" }` body as another workspace's id, for both `GET` and `DELETE`. Anonymous reads and deletes return `401`.
2. **Workspace export access control.** Anonymous export returns `401` with no CORS headers. A workspace member returns `403` with `{ error: "Workspace admin access required" }`. A Tenant A admin asking for Tenant B returns `403` with `{ error: "Workspace access denied" }` and no Tenant B invoice names. A cross-origin request and a request with no `Origin` header each return `403` with `{ error: "Cross-origin request refused" }`, and no origin or credentials header is reflected. Malformed JSON returns `400` with `{ error: "Invalid JSON body" }`; a non-object body or a non-string `orgId` returns `400` with `{ error: "Invalid orgId" }`; an empty body exports the session workspace. The preflight returns `204` without reflecting an arbitrary origin. An own-workspace export returns only Tenant A invoices and no CORS headers. The sixth export in a minute returns `429` with `Retry-After`, another workspace still gets `200` in the same window, and refused member attempts do not spend the workspace quota.

Verification run after the final edit:

```text
$ pnpm test
 Test Files  2 passed (2)
      Tests  22 passed (22)

$ pnpm typecheck
(no output, exit 0)
```

The full test suite (the 3 original tests in `tests/invoices.test.ts` plus the 19 tests in `tests/cross-tenant.test.ts`, 22 in total) was run against the baseline commit `e36aee4` with `tests/cross-tenant.test.ts` copied in to a fresh worktree and produced `Test Files 1 failed | 1 passed (2)` and `Tests 17 failed | 5 passed (22)`: every cross-tenant read, delete, export access, origin, body validation and rate-limit case failed as expected, and only the 3 original invoice tests and the 2 tests that use the app's own workspace or no session at all passed.

## Static gate: rimlatch

`rimlatch` 0.3.2 is pinned in `devDependencies`. `rimlatch.policy.json` names the app's symbols (`requireSession`, `requireOrgAdmin`, `checkOrigin`, `checkRateLimit`) and `rimlatch.lock.json` records the four route entries and the Worker config. CI runs the gate on pushes to `main` and pull requests.

```text
$ pnpm exec rimlatch check
rimlatch: PASS - 0 blocking, 0 for review, 0 suppressed (no --base: ratchet skipped)
```

The baseline commit has no lockfile, so the first ratchet baseline starts at this hardening commit. The gate fails as it should when a guard is removed: in a scratch checkout of the hardening state with the lock committed, removing the `requireOrgAdmin` call made `rimlatch check --base HEAD` exit `1` with `BLOCK AUTH001 POST /api/workspace/export lost guard requireOrgAdmin` and `BLOCK SURF001 rimlatch.lock.json lockfile is out of sync with the code`. Without a base, the same edit still exited `1` on `SURF001`.

### What rimlatch proves and what it does not

rimlatch `check` is static and offline. It parses source syntax and the wrangler config, compares the declared surface and policy with the committed lock and base branch, and blocks changes such as a lost guard, a new unguarded server route, an abuse control removed from a write route, reflected credentialed CORS, secret-shaped Worker vars, and CSP or CORS header drift. It catches the regressions it is configured for on every run.

It does not prove the app is secure:

- It cannot prove authorisation is correct. A handler that calls `requireSession` and then loads a record without an ownership check passes every rule. The cross-tenant tests are the proof for that class of bug, and every new tenant-scoped route needs its own test.
- It does not run the app. No runtime behaviour, database, deployed configuration, WAF rules or rate-limit rules set in a dashboard are checked.
- It does not follow imports or types for guard discovery. Guards are matched by name where the handler calls them, so the symbol list in `rimlatch.policy.json` needs updating when helper names change.
- Not every route is an entry. Static pages, routes outside the supported Next.js, Astro and Cloudflare adapters, and some framework patterns are outside the lock.
- `probe` (not used here) checks one anonymous response and a handful of files. It does not sign in, submit forms or inspect account hygiene, secret rotation or dependencies.

A green gate means no unsuppressed blocking findings, not a secure application.

## Out of scope and unfixed items

These were left out of this sprint on purpose. Estimates are rough engineering effort, not quotes.

| Item | Why it matters | Estimate |
| --- | --- | --- |
| Durable, shared rate limit | `checkRateLimit` is per-isolate memory, so limits reset on recycle and are not shared across locations. Use a Cloudflare WAF rate-limiting rule plus a KV or Durable Object counter keyed to the session workspace. | 0.5 to 1 day plus Cloudflare config |
| Real sessions | `createSession` is a test seam. Production needs an identity provider, `HttpOnly`, `Secure` and `SameSite` cookies, expiry, rotation and revocation on logout. | 2 to 4 days depending on provider |
| Export audit trail | No record of who exported which workspace or when. Log structured events (identity, workspace, route, status, counts) to a log sink without invoice payloads. | 0.5 day plus logging sink |
| Delete role policy | Any workspace member can delete its own workspace's invoice. Decide whether deletes are admin-only and add a test. | 1 to 2 hours |
| Explicit CSRF token | Export relies on same-origin checks and writes rely on browser preflights. A double-submit or header token adds defence in depth for cookie sessions. | 0.5 day |
| Security headers | CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy` and frame ancestors are not set yet. Configure in middleware or `_headers` and check with `rimlatch probe`. | 0.5 day plus verification |
| Real data layer | The in-memory synthetic store is not production code. A real database needs org-scoped queries or row-level security and its own migration and backup plan. | Design dependent |

## Handover checklist

- `pnpm install --frozen-lockfile && pnpm typecheck && pnpm test && pnpm check` passes on `main`.
- Both handler workflows above are covered by `tests/cross-tenant.test.ts` and were shown to fail on the baseline commit.
- `rimlatch.lock.json` and `rimlatch.policy.json` are committed and the CI workflow runs the gate.
- The repository is published at https://github.com/ujai/sorvard-sample-sprint; no production deployment exists.
- `ROLLBACK.md` covers triage, rollback and containment if either the tests or the gate fail later.
