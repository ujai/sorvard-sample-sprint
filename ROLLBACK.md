# Ledgerline rollback and regression checklist

One page for operators and reviewers. Ledgerline is the synthetic demo app in this repository. For a real deployment with customer data, replace the placeholder paths, dashboards and backup names with your own before using this page.

## 1. Triage a failed gate or test

1. **Stop the pipeline.** Do not merge, and do not regenerate `rimlatch.lock.json`, add a suppression or widen `rimlatch.policy.json` to make a red run green.
2. **Reproduce locally** on the same commit:

   ```sh
   pnpm install --frozen-lockfile
   pnpm typecheck
   pnpm test
   pnpm exec rimlatch check --base origin/main
   ```

3. **Read the finding.** For rimlatch, note the rule code (`AUTH001`, `AUTH002`, `EDGE001`, `CF003`, `SURF001`), the route entry and the lost or new symbol. For a test, note the route, the calling workspace and the expected status (`404`, `403`, `401`, `429`).
4. **Classify.** A red `pnpm test` or a blocking rimlatch finding is treated as a release blocker until proven otherwise. If the failure already reached a deployed environment, go to section 3.

## 2. Affected-route audit

Check every route that touches customer data or the build config. Current surface on `main`:

| Surface | Expected control | Where to look |
| --- | --- | --- |
| `GET /api/invoices/[id]` | `requireSession`, then `getInvoiceForOrg(id, session.orgId)`; unknown and foreign ids both return `404` | `src/app/api/invoices/[id]/route.ts`, `src/lib/store.ts` |
| `DELETE /api/invoices/[id]` | `requireSession`, then `deleteInvoiceForOrg(id, session.orgId)`; foreign ids return `404` and remove nothing | Same files |
| `POST /api/workspace/export` | `requireSession`, `requireOrgAdmin`, `checkOrigin`, `checkRateLimit`; `403` on foreign `orgId`; no CORS headers | `src/app/api/workspace/export/route.ts`, `src/lib/auth.ts`, `src/lib/rate-limit.ts` |
| `OPTIONS /api/workspace/export` | `204` with `Allow: POST`; no `Access-Control-Allow-Origin`, no `Access-Control-Allow-Credentials` | Same file |
| `wrangler.jsonc` | `workers_dev: false`, `preview_urls: false`, no secret-shaped `vars` | Repository root |

Also check recent commits and deploys touching those files, the `rimlatch.lock.json` diff, and any new route or server action with no guard in the lock. Any new tenant-scoped route needs its own cross-tenant test before it is trusted.

## 3. Rollback or hotfix

**Roll back first when production may be serving cross-tenant reads or writes, accepting unauthenticated exports, or reflecting `Origin` with credentials.** Roll back to the last deployment whose commit passed `pnpm test` and `rimlatch check`, then fix forward through a reviewed pull request.

Rollback steps:

1. Identify the last green commit SHA (the deployment record or `git log` on `main`).
2. Revert the offending commit on `main` with `git revert <sha>` in a pull request, or redeploy the last green version using your host's rollback control. Do not force-push or rewrite `main`.
3. Confirm the replacement deployment is healthy before ending the incident.
4. Preserve the failed commit, CI logs and rimlatch report, then open a fix pull request that adds a failing test before the fix.

**Hotfix forward only when** the regression is caught before merge, or in staging with no sign of live exposure, or when a rollback would itself lose data or break a dependent service. In that case, reproduce the failure with a test, fix the handler, regenerate the rimlatch lock only for the intentional surface change, and get a second review of the lock diff.

## 4. Data exposure check

- If a cross-tenant `DELETE` ran against a real store, stop writes, identify the deleted rows from the audit log or backup, and restore them from point-in-time recovery or backup. For this demo the store is in memory and `resetStore()` restores the seed data on restart.
- If an unauthenticated export ran against a real store, list the affected workspaces and time window, notify the data owner, and rotate any secret that was reachable alongside the exported data.
- Record the incident time in UTC, the commit and deployment ids, the finding rule or failed assertion, and the affected workspaces.

## 5. Containment verification

Ledgerline has no HTTP sign-in route, so the steps and the curl below apply to a real deployment with a sign-in flow; against this demo app the curl returns `401` before `checkOrigin` runs.

After a rollback or hotfix, verify on the deployed build with two test workspaces and an anonymous session:

1. `GET` own invoice returns `200`; `GET` another workspace's invoice returns `404` with no customer fields; `DELETE` another workspace's invoice returns `404` and the invoice still exists.
2. Anonymous invoice read and delete return `401`.
3. Anonymous export returns `401`; a member export returns `403`; an admin asking for another workspace returns `403`; two different workspaces cannot see each other's invoice ids in any export.
4. Response headers on export and preflight contain no `Access-Control-Allow-Origin` and no `Access-Control-Allow-Credentials`. With curl:

   ```sh
   curl -si -X POST "https://<host>/api/workspace/export" \
     -H "Origin: https://evil.example" -H "Content-Type: application/json" \
     --data '{"orgId":"org-alpha"}'
   ```

5. Repeated valid exports return `429` with `Retry-After` after the configured limit (note that the demo limiter is per isolate, so a distributed deployment needs the durable control listed in `HANDOVER.md`).
6. Watch 4xx/5xx rates and export logs for the first hour, then re-run `pnpm test` and `pnpm exec rimlatch check --base origin/main` on `main`.
