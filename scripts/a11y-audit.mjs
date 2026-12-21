#!/usr/bin/env node
/**
 * Estate accessibility audit: runs axe-core (Playwright) against built site
 * dists. Each site is served under its canonical base path on a local
 * ephemeral port; key pages per site are scanned with WCAG A/AA tags and the
 * report is printed as JSON (or --json file).
 *
 * Usage: node scripts/a11y-audit.mjs [--sites-root /Users/mulgogi/src/oimlsmart]
 *                                    [--only site1,site2] [--out report.json]
 */
import http from "node:http";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";

const ROOT = "/Users/mulgogi/src/oimlsmart";
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".xml": "application/xml",
  ".txt": "text/plain",
};

const SITES = [
  { id: "front-door", dir: `${ROOT}/oimlsmart.github.io/dist`, base: "/", pages: ["/", "/docs/api-catalogue/", "/about/"] },
  { id: "cnml", dir: `${ROOT}/cnml/apps/cnml-web/dist`, base: "/cnml/", pages: ["/cnml/", "/cnml/docs/", "/cnml/verify/"] },
  { id: "publications", dir: `${ROOT}/publications/site/dist`, base: "/publications/", pages: ["/publications/", "/publications/browse/", "/publications/search/"] },
  { id: "certificates", dir: `${ROOT}/certificates/dist`, base: "/certificates/", pages: ["/certificates/browse/"] },
  { id: "recs", dir: `${ROOT}/recs/dist`, base: "/recs/", pages: ["/recs/", "/recs/docs/"] },
  { id: "studio", dir: `${ROOT}/studio/dist`, base: "/studio/", pages: ["/studio/", "/studio/view/"] },
  { id: "smi", dir: `${ROOT}/smi/dist`, base: "/smi/", pages: ["/smi/", "/smi/docs/"] },
  { id: "concepts-management", dir: `${ROOT}/concepts-management/web/dist`, base: "/concepts-management/", pages: ["/concepts-management/", "/concepts-management/g18/current/"] },
  { id: "resolutions", dir: `${ROOT}/resolutions/browser/dist`, base: "/resolutions/", pages: ["/resolutions/en/", "/resolutions/en/about/"] },
];

function parseArgs(argv) {
  const args = { root: ROOT, only: null, out: null };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--sites-root") args.root = argv[++i];
    else if (argv[i] === "--only") args.only = argv[++i].split(",");
    else if (argv[i] === "--out") args.out = argv[++i];
  }
  return args;
}

function serveSite(dir, base) {
  return new Promise((resolvePromise) => {
    const server = http.createServer((req, res) => {
      let pathname;
      try {
        pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      } catch {
        res.writeHead(400); res.end(); return;
      }
      if (base !== "/") {
        if (!pathname.startsWith(base)) { res.writeHead(404); res.end("not found"); return; }
        pathname = "/" + pathname.slice(base.length);
      }
      let filePath = resolve(join(dir, pathname));
      if (!filePath.startsWith(resolve(dir))) { res.writeHead(403); res.end(); return; }
      const candidates = [filePath];
      if (!extname(filePath)) candidates.push(join(filePath, "index.html"));
      let body;
      for (const candidate of candidates) {
        try { body = readFileSync(candidate); filePath = candidate; break; } catch { /* try next candidate */ }
      }
      if (!body) { res.writeHead(404); res.end("not found"); return; }
      res.writeHead(200, { "content-type": MIME[extname(filePath)] ?? "application/octet-stream" });
      res.end(body);
    });
    server.listen(0, "127.0.0.1", () => resolvePromise({ server, port: server.address().port }));
  });
}

const args = parseArgs(process.argv);
const sites = SITES.filter((s) => !args.only || args.only.includes(s.id));
const browser = await chromium.launch({ headless: true });
const report = { generated: new Date().toISOString(), axeTags: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"], sites: [] };

for (const site of sites) {
  if (!existsSync(site.dir)) {
    report.sites.push({ id: site.id, status: "missing-dist", dir: site.dir });
    continue;
  }
  const { server, port } = await serveSite(site.dir, site.base);
  const siteResult = { id: site.id, base: site.base, pages: [] };
  for (const pagePath of site.pages) {
    // Reduced motion settles entrance fades at their final opacity, so
    // axe measures the steady-state colors rather than a mid-animation blend.
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    const url = `http://127.0.0.1:${port}${pagePath}`;
    let result;
    try {
      const response = await page.goto(url, { waitUntil: "load", timeout: 30000 });
      if (!response || response.status() >= 400) {
        siteResult.pages.push({ path: pagePath, status: "http-" + (response?.status() ?? "error") });
        await context.close();
        continue;
      }
      const axe = await new AxeBuilder({ page }).withTags(report.axeTags).analyze();
      result = {
        path: pagePath,
        status: "scanned",
        violations: axe.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          nodes: v.nodes.length,
        })),
        passes: axe.passes.length,
        incomplete: axe.incomplete.length,
      };
    } catch (error) {
      result = { path: pagePath, status: "error", error: String(error) };
    }
    await context.close();
    siteResult.pages.push(result);
  }
  server.close();
  report.sites.push(siteResult);
}

await browser.close();
const text = JSON.stringify(report, null, 2);
if (args.out) writeFileSync(args.out, text + "\n");
else console.log(text);
