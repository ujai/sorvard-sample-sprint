# Security policy

Ledgerline is a synthetic demo app built by Sorvard to show the deliverables of a one-week hardening sprint. It is not a client engagement. It has no production deployment and holds no customer data: every organisation, user, invoice and domain in this repository is fictional, and the store is in-process memory that resets on restart.

## Reporting a vulnerability

Report privately through GitHub Security Advisories:

https://github.com/ujai/sorvard-sample-sprint/security/advisories/new

Please do not open a public issue for a suspected vulnerability. Include the commit SHA you tested, the route or file involved, the steps to reproduce and what you expected to happen instead. A failing Vitest case against the route handler is the most useful reproduction.

This is a sample repository maintained on a best-effort basis, with no bounty and no guaranteed response time.

## In scope

- A flaw in the hardened handlers on `main` that breaks a control the repository claims: cross-tenant invoice reads or deletes, a workspace export without an admin session, a cross-origin or missing `Origin` export that is accepted, reflected CORS headers, or a bypass of the export rate limit within one process.
- A gap in `tests/cross-tenant.test.ts` that lets one of those regressions pass.
- A problem in the CI workflow or the rimlatch policy and lock that would let a lost guard merge unnoticed.
- A secret or real personal data committed to the repository by mistake.

## Out of scope

- The baseline commit `e36aee4`. It is vulnerable on purpose so that the tests can be shown failing against it.
- Items already listed as out of scope and unfixed in `HANDOVER.md`, such as the per-process rate limiter, the test-only session seam, missing security headers and the absence of an audit trail.
- Findings that need a production deployment, a real identity provider or a real database. None exists for this demo.
- Vulnerabilities in third-party dependencies with no demonstrated effect on this code. Report those to the upstream project.
- Denial of service, social engineering and automated scanner output without a working reproduction.
