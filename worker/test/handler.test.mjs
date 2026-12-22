import test from "node:test";
import assert from "node:assert/strict";
import { handleFetch } from "../src/index.ts";

function kv(entries) {
  const store = new Map(Object.entries(entries));
  return { async get(key) { return store.get(key) ?? null; } };
}
const passport = JSON.stringify({
  "@context": "https://www.oimlsmart.org/cnml/passport/v1",
  certificateId: "CNML-DEMO-INSTANCE",
  status: "valid",
  statusCheckedAt: "2026-01-01T00:00:00Z",
});
const env = {
  CNML_CERT_INDEX: kv({
    "cert:CNML-DEMO-INSTANCE": passport,
    "status:CNML-DEMO-INSTANCE": JSON.stringify({ certificateId: "CNML-DEMO-INSTANCE", status: "valid", checkedAt: "2026-12-22T00:00:00Z" }),
  }),
  PUBLIC_ORIGIN: "https://www.oimlsmart.org/cnml",
  CERTIFICATES_API: "https://certs.example.test",
};
const originalFetch = globalThis.fetch;
function stubFetch(handler) {
  globalThis.fetch = async (input) => handler(String(input));
}
function req(path, init) {
  return handleFetch(new Request(`https://cnml-api.example.test${path}`, init), env);
}

test("healthz reports KV status", async () => {
  const res = await req("/healthz");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.kv, "ok");
});

test("passport reads KV and enriches status; api prefix is stripped", async () => {
  const res = await req("/api/passport/CNML-DEMO-INSTANCE.json");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^application\/ld\+json/);
  const body = await res.json();
  assert.equal(body.certificateId, "CNML-DEMO-INSTANCE");
  assert.equal(body.statusCheckedAt, "2026-12-22T00:00:00Z");
  const missing = await req("/passport/UNKNOWN.json");
  assert.equal(missing.status, 404);
});

test("status falls back to the certificates API and maps status", async () => {
  stubFetch(() => new Response(JSON.stringify({ certificate: { id: 2689, num: "R049/2006", status: "Valid", recommendation: "R49" } }), { status: 200, headers: { "content-type": "application/json" } }));
  const res = await req("/cnml/api/status/2689.json");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, "valid");
  assert.equal(body.source, "certificates-api");
});

test("transparency monitor and static proxy resources", async () => {
  stubFetch((url) => {
    if (url.endsWith("/transparency/manifest.json")) return new Response(JSON.stringify({ logs: [] }), { status: 200 });
    if (url.endsWith("/transparency/log/head.json")) return new Response(JSON.stringify({ root: "abc", size: 1 }), { status: 200 });
    if (url.endsWith("/transparency/log-b/head.json")) return new Response(JSON.stringify({ root: "def", size: 2 }), { status: 200 });
    if (url.endsWith("/transparency/mirror/head.json")) return new Response(JSON.stringify({ root: "abc", size: 1 }), { status: 200 });
    if (url.endsWith("/transparency/log/proof/0.json")) return new Response(JSON.stringify({ sequence: 0 }), { status: 200 });
    return new Response("not found", { status: 404 });
  });
  const monitor = await req("/api/transparency");
  assert.equal(monitor.status, 200);
  const body = await monitor.json();
  assert.equal(body.logs.length, 2);
  const proof = await req("/api/transparency/log/proof/0.json");
  assert.equal(proof.status, 200);
  const bad = await req("/transparency/evil/head");
  assert.equal(bad.status, 404);
  globalThis.fetch = originalFetch;
});

test("trust discovery files proxy from the static origin", async () => {
  stubFetch(() => new Response(JSON.stringify({ keys: [] }), { status: 200, headers: { "content-type": "application/json" } }));
  const res = await req("/.well-known/jwks.json");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { keys: [] });
  globalThis.fetch = originalFetch;
});

test("status accepts encoded certificate numbers containing slashes", async () => {
  stubFetch(() => new Response(JSON.stringify({ certificate: { id: 2689, num: "R049/2006-GB1-2009.01 Rev. 2", status: "Valid" } }), { status: 200, headers: { "content-type": "application/json" } }));
  const res = await req("/cnml/api/status/R049%2F2006-GB1-2009.01%20Rev.%202.json");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, "valid");
  assert.equal(body.certificate.number, "R049/2006-GB1-2009.01 Rev. 2");
  globalThis.fetch = originalFetch;
});

test("root index and OpenAPI discovery", async () => {
  const root = await req("/");
  assert.equal(root.status, 200);
  const idx = await root.json();
  assert.equal(idx.schema, "cnml-trust-index/1");
  assert.equal(idx.openapi, "/openapi.json");
  const oa = await req("/openapi.json");
  assert.equal(oa.status, 200);
  assert.equal((await oa.json()).openapi, "3.1.0");
});
