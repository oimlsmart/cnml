#!/usr/bin/env node
/**
 * Reproducible scripted demo walkthrough recorder (playwright video).
 * Serves local built front-door and CNML dists under canonical paths,
 * navigates key pages with captions, and writes a WebM to --out.
 */
import http from "node:http";
import { existsSync, readFileSync, mkdirSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";

const ROOT = "/Users/mulgogi/src/oimlsmart";
const OUT = process.argv.includes("--out")
  ? process.argv[process.argv.indexOf("--out") + 1]
  : "/tmp/demo-walkthrough.webm";
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".ico": "image/x-icon" };

function serve(dir, base) {
  return new Promise((ok) => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      if (base !== "/") { if (!p.startsWith(base)) { res.writeHead(404); res.end(); return; } p = "/" + p.slice(base.length); }
      let file = resolve(join(dir, p));
      if (!file.startsWith(resolve(dir))) { res.writeHead(403); res.end(); return; }
      const candidates = [file];
      if (!extname(file)) candidates.push(join(file, "index.html"));
      let body;
      for (const c of candidates) { try { body = readFileSync(c); file = c; break; } catch { /* try next candidate */ } }
      if (!body) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
      res.end(body);
    });
    server.listen(0, "127.0.0.1", () => ok({ server, port: server.address().port }));
  });
}

const sites = [
  { id: "front", dir: `${ROOT}/oimlsmart.github.io/dist`, base: "/" },
  { id: "cnml", dir: `${ROOT}/cnml/apps/cnml-web/dist`, base: "/cnml/" },
  { id: "vocab", dir: `${ROOT}/vocab/dist`, base: "/vocab/" },
];
for (const s of sites) if (!existsSync(s.dir)) throw new Error(`missing dist: ${s.dir}`);
for (const s of sites) Object.assign(s, await serve(s.dir, s.base));

const videoDir = "/tmp/demo-video-raw";
mkdirSync(videoDir, { recursive: true });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: videoDir, size: { width: 1280, height: 720 } } });
const page = await context.newPage();

async function caption(text) {
  await page.evaluate((t) => {
    let el = document.getElementById("demo-caption");
    if (!el) {
      el = document.createElement("div");
      el.id = "demo-caption";
      el.style.cssText = "position:fixed;left:24px;right:24px;bottom:24px;padding:12px 16px;background:#0b2a4a;color:#fff;font:600 18px/1.4 system-ui,sans-serif;border-radius:8px;z-index:2147483647";
      document.body.appendChild(el);
    }
    el.textContent = t;
  }, text);
}

async function step(url, wait, text) {
  await page.goto(url, { waitUntil: "load", timeout: 30000 });
  await page.waitForTimeout(wait);
  await caption(text);
  await page.waitForTimeout(1800);
}

try {
  await step(`http://127.0.0.1:${sites[0].port}/docs/api-catalogue/`, 1000, "OIML SMART — machine-readable API catalogue");
  await page.mouse.wheel(0, 500);
  await page.waitForTimeout(1200);
  await step(`http://127.0.0.1:${sites[1].port}/cnml/`, 1000, "CNML — signed digital certificates (PQC profile v2)");
  await page.mouse.wheel(0, 500);
  await page.waitForTimeout(1200);
  await step(`http://127.0.0.1:${sites[1].port}/cnml/verify/`, 1000, "CNML verifier — browser-side verification pipeline");
  await step(`http://127.0.0.1:${sites[2].port}/vocab/`, 1500, "Vocabulary — VIM/VIML, OIML Complete, CIE, SI, 16 registers");
  await page.mouse.wheel(0, 500);
  await page.waitForTimeout(1200);
} finally {
  await context.close();
  await browser.close();
  for (const s of sites) s.server.close();
}
console.log("recorded video in", videoDir, "target", OUT);
