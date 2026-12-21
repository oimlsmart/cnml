/**
 * Content-Security-Policy builder.
 *
 * Extracted from Base.astro so the dev/prod CSP split is unit-testable.
 * Two constraints drive the shape:
 *
 * - frame-ancestors, report-uri, sandbox are NOT enforceable via <meta>
 *   (they require an HTTP header). Omitted rather than carrying dead
 *   directives that give a false sense of protection.
 *
 * - Astro generates inline scripts for island hydration (the
 *   astro-island custom element registration, the FOUC prevention,
 *   the Vue runtime bootstrap). These inline scripts are essential for
 *   every Vue island to work. On static hosting (GitHub Pages) there
 *   is no server to generate nonces, so 'unsafe-inline' is required
 *   for scripts in both dev and production. The default-src 'self'
 *   still prevents loading external scripts from untrusted origins.
 */

export interface CspOptions {
  /** Whether the CSP is for dev mode (looser) or production (strict). */
  dev: boolean;
}

/** The demo CA server origin: the machine API the browser calls in the
 * demo deployment (the credential-exchange collect flow). Dev/demo
 * only; production's connect-src stays pinned to the exact set. */
const DEMO_CA_ORIGIN = "http://localhost:4455";

// Edge-injected Cloudflare Web Analytics beacon (owner-approved).
const ANALYTICS_SCRIPT_ORIGIN = "https://static.cloudflareinsights.com";
const ANALYTICS_CONNECT_ORIGIN = "https://cloudflareinsights.com";

export function buildCsp(opts: CspOptions): string {
  const connectSrc = opts.dev
    ? `connect-src 'self' ${DEMO_CA_ORIGIN} https://www.oimlsmart.org https://alice.btc.calendar.opentimestamps.org https://finney.calendar.opentimestamps.org ${ANALYTICS_CONNECT_ORIGIN}`
    : `connect-src 'self' https://www.oimlsmart.org https://alice.btc.calendar.opentimestamps.org https://finney.calendar.opentimestamps.org ${ANALYTICS_CONNECT_ORIGIN}`;
  // The house shell's brand marks are front-door absolute (the shell
  // contract: the logos resolve from any host). In production that IS
  // 'self' (the site serves under www.oimlsmart.org/cnml/); on the dev
  // server (http://127.0.0.1:4455) it is cross-origin, so dev names the
  // front door explicitly or every page logs an img-src violation.
  const imgSrc = opts.dev
    ? "img-src 'self' data: https://www.oimlsmart.org"
    : "img-src 'self' data:";
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' 'unsafe-eval' ${ANALYTICS_SCRIPT_ORIGIN}`,
    "style-src 'self' 'unsafe-inline'",
    imgSrc,
    "font-src 'self'",
    connectSrc,
    // The two OTS calendar origins: the CNML time attestation (required)
    // stamps the signed document's digest from the browser — the calendar
    // protocol's POST /digest + the upgrade's GET /timestamp/<hex>. A
    // digest submission is never a custody event; the origins are exactly
    // the calendars, nothing wider.
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");
}
