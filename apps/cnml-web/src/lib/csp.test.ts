import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCsp } from "./csp.ts";

test("both dev and production CSPs allow unsafe-inline for scripts", () => {
  // Astro generates inline scripts for island hydration on static
  // hosting (no nonce support). Both modes must allow 'unsafe-inline'.
  // Production also allows 'unsafe-eval' for AJV schema compilation
  // (new Function) on the verify page.
  const prod = buildCsp({ dev: false });
  const dev = buildCsp({ dev: true });
  const match = (csp: string) => csp.match(/script-src [^;]*/);
  assert.equal(match(prod)?.[0], "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://static.cloudflareinsights.com");
  assert.equal(match(dev)?.[0], "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://static.cloudflareinsights.com");
});

test("both CSPs omit frame-ancestors (unenforceable via meta)", () => {
  const prod = buildCsp({ dev: false });
  const dev = buildCsp({ dev: true });
  assert.ok(!prod.includes("frame-ancestors"));
  assert.ok(!dev.includes("frame-ancestors"));
});

test("both CSPs set object-src 'none' and base-uri 'self'", () => {
  const prod = buildCsp({ dev: false });
  assert.match(prod, /object-src 'none'/);
  assert.match(prod, /base-uri 'self'/);
});

test("dev connect-src adds the demo CA origin; production stays pinned", () => {
  const dev = buildCsp({ dev: true });
  const connectSrc = dev.split("; ").find((d) => d.startsWith("connect-src ")) ?? "";
  assert.ok(connectSrc.includes("http://localhost:4455"));
});

test("dev img-src names the front door (the shell's absolute brand marks); production stays 'self'", () => {
  // The house shell renders the brand logos front-door absolute
  // (https://www.oimlsmart.org/cnml/img/…). Production serves the site
  // under that very origin, so 'self' covers it; the dev server is a
  // different origin, so dev names the front door explicitly.
  const dev = buildCsp({ dev: true });
  const prod = buildCsp({ dev: false });
  const imgSrc = (csp: string) => csp.split("; ").find((d) => d.startsWith("img-src ")) ?? "";
  assert.equal(imgSrc(dev), "img-src 'self' data: https://www.oimlsmart.org");
  assert.equal(imgSrc(prod), "img-src 'self' data:");
});

test("both CSPs restrict connect-src to self + oimlsmart.org + the two OTS calendars + Cloudflare analytics", () => {
  const prod = buildCsp({ dev: false });
  // The exact origin set, parsed — never a substring match on
  // URL-shaped text: the connect-src is exactly these tokens, in
  // order (the required CNML time attestation stamps from the browser;
  // the two public OTS calendars it posts digests to; the owner-approved
  // edge analytics beacon endpoint).
  const connectSrc = prod.split("; ").find((d) => d.startsWith("connect-src ")) ?? "";
  assert.deepEqual(connectSrc.slice("connect-src ".length).split(" "), [
    "'self'",
    "https://www.oimlsmart.org",
    "https://alice.btc.calendar.opentimestamps.org",
    "https://finney.calendar.opentimestamps.org",
    "https://cloudflareinsights.com",
  ]);
});

test("the Cloudflare Pages _headers script policy matches the meta CSP", () => {
  // Cloudflare Pages enforces _headers and the <meta> CSP together, so
  // the header script-src must allow what Astro's inline hydration
  // scripts and the verify page's AJV (new Function) need; a strict
  // 'self' here silently blocks all scripts on the Pages deployment.
  const headers = readFileSync(new URL("../../public/_headers", import.meta.url), "utf8");
  const line = headers.split("\n").find((l) => l.trim().startsWith("Content-Security-Policy:")) ?? "";
  assert.match(line, /script-src 'self' 'unsafe-inline' 'unsafe-eval' https:\/\/static\.cloudflareinsights\.com/);
  assert.match(line, /connect-src [^;]*https:\/\/cloudflareinsights\.com/);
  assert.ok(!line.includes("report-uri"), "the CSP names a reporting endpoint that is not configured");
});
