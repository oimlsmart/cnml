# ADR-0009: Cloudflare Pages front door for the OIML SMART static estate

## Status

Accepted (2026-12-20). Supersedes [ADR-0004](0004-stay-on-github-pages.md).

## Context

ADR-0004 kept the CNML static site on GitHub Pages until one of four
explicit triggers fired. The 2026-12 SOTA 2027 estate audit revisited the
whole `oimlsmart` static estate and selected a single architecture:

- static sites move from GitHub Pages to Cloudflare Pages;
- one front-door Pages project owns `www.oimlsmart.org` and
  `oimlsmart.org` and routes child path prefixes to the per-site Pages
  projects;
- dynamic apps stay on Cloudflare Workers under their own subdomains;
- the zone DNS remains single-owner in Cloudflare with no GitHub Pages
  challenge records.

The audit also recorded the bulletin production-domain decision in
`bulletin` ADR-0003 as provisional pending OIML sign-off. This ADR does
not change that status.

## Decision

1. The front-door Pages project `oimlsmart-front-door` is built from
   the `oimlsmart.github.io` repository. A Pages Function middleware
   holds a path-prefix route table for `/recs`, `/studio`, `/smi`,
   `/cnml`, `/certificates`, `/publications`, `/resolutions`,
   `/concepts-management`, `/specs`, `/sst`, `/branding` and
   `/bulletin-data`. Each prefix routes to the matching per-site Pages
   project (or, during the transition, to
   `https://oimlsmart.github.io/<prefix>`).
2. `/vocab` remains served by its Cloudflare zone redirect to the vocab
   Worker. Dynamic apps are Workers, never Pages.
3. CNML's dormant Cloudflare scaffolding (the `deploy-cloudflare.yml`
   workflow, `wrangler.toml` and Pages Function) is activated for the
   migration. The GitHub Pages deployment stays warm until the cutover
   is verified, then is disabled.
4. DNS, TLS and the Cloudflare token scope are configured only with
   owner approval. The front-door middleware, `_headers` and deploy
   workflow can land before the DNS cutover without changing
   production resolution.

## Consequences

**Easier:** real HTTP security headers, Pages Functions at the edge,
edge redirects and one canonical entry point for the static estate;
the CNML passport endpoint can query a live transparency log.

**Harder:** the path-prefix middleware becomes a request-path
dependency. It falls back to the front-door asset or the GitHub origin
while the migration warms, and its errors are monitored during cutover.

**Migration:** per-prefix flip order is `specs`, `branding`, `sst`,
`recs`, `smi`, `studio`, `certificates`, `publications`, `resolutions`,
`concepts-management`, `cnml`; `cnml` may go first as a canary through
its existing scaffold. Each retired prefix keeps a redirect and the
GitHub Pages repositories are disabled only after sign-off.

## References

- ADR-0004 (superseded)
- `TODO.sota-2027/01-estate-migration-and-dns.md` (session-local plan)
- `oimlsmart/bulletin` ADR-0003 (production domain, provisional)
