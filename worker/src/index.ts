interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
}

interface Env {
  CNML_CERT_INDEX: KVNamespaceLike;
  PUBLIC_ORIGIN?: string;
  CERTIFICATES_API?: string;
}

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept",
};

function withoutTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === "/") end--;
  return value.slice(0, end);
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(typeof body === "string" ? body : `${JSON.stringify(body, null, 2)}\n`, {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS, ...headers },
  });
}

function error(status: number, code: string, message: string): Response {
  return json({ schema: "cnml-trust-error/1", error: { code, message } }, status, { "Cache-Control": "no-store" });
}

function normalizePath(pathname: string): string {
  let p = pathname;
  if (p === "/cnml" || p.startsWith("/cnml/")) p = p.slice("/cnml".length) || "/";
  if (p === "/api" || p.startsWith("/api/")) p = p.slice("/api".length) || "/";
  return withoutTrailingSlashes(p) || "/";
}

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function mapCertificateStatus(raw: unknown): "valid" | "revoked" | "expired" | "unknown" {
  const s = String(raw ?? "").toLowerCase();
  if (s.includes("withdraw") || s.includes("revok") || s.includes("cancel")) return "revoked";
  if (s.includes("expir")) return "expired";
  if (s.includes("valid") || s.includes("active") || s.includes("current")) return "valid";
  return "unknown";
}

async function proxyStatic(env: Env, path: string): Promise<Response> {
  const base = withoutTrailingSlashes(env.PUBLIC_ORIGIN ?? "https://www.oimlsmart.org/cnml");
  try {
    const upstream = await fetch(`${base}${path}`, { headers: { accept: "application/json" } });
    if (!upstream.ok) return error(upstream.status === 404 ? 404 : 502, "upstream_error", `Static upstream returned HTTP ${upstream.status}`);
    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": upstream.headers.get("content-type") ?? "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=300",
        ...CORS,
      },
    });
  } catch (e) {
    return error(502, "upstream_error", e instanceof Error ? e.message : String(e));
  }
}

async function handlePassport(env: Env, id: string): Promise<Response> {
  if (!id || hasControlChars(id)) return error(400, "invalid_id", "Invalid certificate identifier");
  let raw: string | null = null;
  try {
    raw = await env.CNML_CERT_INDEX.get(`cert:${id}`);
  } catch (e) {
    return error(503, "kv_unavailable", e instanceof Error ? e.message : String(e));
  }
  if (!raw) return error(404, "not_found", `No passport for certificate "${id}"`);
  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return error(500, "corrupt_record", "Stored passport is not valid JSON");
  }
  try {
    const statusRaw = await env.CNML_CERT_INDEX.get(`status:${id}`);
    if (statusRaw) {
      const st = JSON.parse(statusRaw) as Record<string, unknown>;
      if (typeof st.status === "string") doc.status = st.status;
      if (typeof st.checkedAt === "string") doc.statusCheckedAt = st.checkedAt;
    }
  } catch {
    // Status enrichment is best-effort; the passport remains readable.
  }
  return json(doc, 200, {
    "Content-Type": "application/ld+json; charset=utf-8",
    "Cache-Control": "public, max-age=300",
    "X-Passport-Context": "https://www.oimlsmart.org/cnml/passport/v1",
  });
}

async function handleStatus(env: Env, id: string): Promise<Response> {
  if (!id || hasControlChars(id)) return error(400, "invalid_id", "Invalid certificate identifier");
  try {
    const kvStatus = await env.CNML_CERT_INDEX.get(`status:${id}`);
    if (kvStatus) {
      const st = JSON.parse(kvStatus) as Record<string, unknown>;
      return json({
        schema: "cnml-cert-status/1",
        certificateId: id,
        status: mapCertificateStatus(st.status ?? "valid"),
        checkedAt: st.checkedAt ?? new Date().toISOString(),
        source: st.source ?? "cnml-kv",
      }, 200, { "Cache-Control": "public, max-age=60" });
    }
  } catch {
    // Fall through to the certificates API.
  }
  const api = withoutTrailingSlashes(env.CERTIFICATES_API ?? "https://certificates.oimlsmart.org");
  try {
    const res = await fetch(`${api}/v1/certificates/${encodeURIComponent(id)}`, { headers: { accept: "application/json" } });
    if (res.ok) {
      const data = await res.json() as { certificate?: Record<string, unknown> } & Record<string, unknown>;
      const cert = data.certificate ?? data;
      const status = mapCertificateStatus(cert.status);
      return json({
        schema: "cnml-cert-status/1",
        certificateId: id,
        status,
        checkedAt: new Date().toISOString(),
        source: "certificates-api",
        certificate: {
          id: cert.id ?? null,
          number: cert.num ?? null,
          recommendation: cert.recommendation ?? null,
          status: cert.status ?? null,
          issuer: cert.issuer ?? null,
          year: cert.year ?? null,
        },
      }, 200, { "Cache-Control": "public, max-age=60" });
    }
    if (res.status === 404) {
      return json({
        schema: "cnml-cert-status/1",
        certificateId: id,
        status: "unknown",
        checkedAt: new Date().toISOString(),
        source: "certificates-api",
        note: "not found in the OIML-CS certificates service",
      }, 200, { "Cache-Control": "public, max-age=60" });
    }
    return error(502, "certificates_api_error", `Certificates API returned HTTP ${res.status}`);
  } catch (e) {
    return error(502, "certificates_api_error", e instanceof Error ? e.message : String(e));
  }
}

async function handleTransparency(env: Env, path: string): Promise<Response> {
  if (path === "/transparency" || path === "/transparency/") {
    const base = withoutTrailingSlashes(env.PUBLIC_ORIGIN ?? "https://www.oimlsmart.org/cnml");
    try {
      const [manifestRes, logRes, logBRes, mirrorRes] = await Promise.all([
        fetch(`${base}/transparency/manifest.json`),
        fetch(`${base}/transparency/log/head.json`),
        fetch(`${base}/transparency/log-b/head.json`),
        fetch(`${base}/transparency/mirror/head.json`),
      ]);
      const manifest = manifestRes.ok ? await manifestRes.json() : null;
      const logs = [];
      if (logRes.ok) logs.push({ name: "log", head: await logRes.json() });
      if (logBRes.ok) logs.push({ name: "log-b", head: await logBRes.json() });
      const mirror = mirrorRes.ok ? await mirrorRes.json() : null;
      return json({
        schema: "cnml-transparency-monitor/1",
        observedAt: new Date().toISOString(),
        manifest,
        logs,
        mirror,
      }, 200, { "Cache-Control": "public, max-age=60" });
    } catch (e) {
      return error(502, "upstream_error", e instanceof Error ? e.message : String(e));
    }
  }
  const m = /^\/transparency\/(log|log-b|mirror)\/(head|leaf\/\d+|proof\/\d+(?:\.json)?|consistency\/\d+(?:\.json)?|by-hash\/[0-9a-f]{64}(?:\.json)?)$/.exec(path);
  if (!m) return error(404, "not_found", `No transparency resource at ${path}`);
  const [, log, rawResource] = m;
  const resource = rawResource.replace(/\.json$/, "");
  const suffix = resource === "head" ? "head.json" : resource.startsWith("leaf/") ? resource : `${resource}.json`;
  return proxyStatic(env, `/transparency/${log}/${suffix}`);
}

const OPENAPI = {
  openapi: "3.1.0",
  info: {
    title: "CNML Trust API",
    version: "0.1.0",
    description: "CNML passport, certificate status, transparency monitor and trust discovery endpoints.",
  },
  paths: {
    "/healthz": { get: { summary: "Service and KV health", responses: { "200": { description: "ok" } } } },
    "/passport/{id}.json": { get: { summary: "KV-backed passport JSON-LD", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "passport" }, "404": { description: "not found" } } } },
    "/status/{id}.json": { get: { summary: "Certificate status (CNML KV then certificates Worker)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "status" } } } },
    "/transparency": { get: { summary: "Transparency monitor: manifest, log heads and mirror state", responses: { "200": { description: "monitor summary" } } } },
    "/transparency/{log}/{resource}": { get: { summary: "Published log head/leaf/proof/consistency/by-hash resource", parameters: [{ name: "log", in: "path", required: true, schema: { type: "string", enum: ["log", "log-b", "mirror"] } }, { name: "resource", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "resource" } } } },
    "/.well-known/jwks.json": { get: { summary: "Trust anchor JWKS", responses: { "200": { description: "JWKS" } } } },
    "/did.json": { get: { summary: "did:web DID document", responses: { "200": { description: "DID" } } } },
    "/trust-anchors.json": { get: { summary: "Trust anchor manifest", responses: { "200": { description: "anchors" } } } },
    "/.well-known/cnml/trust-status.json": { get: { summary: "Trust status and key rotation metadata", responses: { "200": { description: "status" } } } },
  },
};

export async function handleFetch(request: Request, env: Env): Promise<Response> {
  const method = request.method.toUpperCase();
  if (method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (method !== "GET" && method !== "HEAD") return error(405, "method_not_allowed", "Method not allowed");
  const url = new URL(request.url);
  const path = normalizePath(url.pathname);

  if (path === "/" || path === "/index.json") {
    return json({
      schema: "cnml-trust-index/1",
      service: "cnml-trust-worker",
      version: "0.1.0",
      description: "CNML verification, passport, status and transparency trust service",
      docs: "https://www.oimlsmart.org/cnml/",
      openapi: "/openapi.json",
      endpoints: {
        health: "/healthz",
        passport: "/passport/{id}.json",
        status: "/status/{id}.json",
        transparency: "/transparency",
        jwks: "/.well-known/jwks.json",
        did: "/did.json",
        trustStatus: "/.well-known/cnml/trust-status.json",
      },
    }, 200, { "Cache-Control": "public, max-age=300" });
  }
  if (path === "/openapi.json") return json(OPENAPI, 200, { "Cache-Control": "public, max-age=300" });

  if (path === "/healthz") {
    try {
      const demo = await env.CNML_CERT_INDEX.get("cert:CNML-DEMO-INSTANCE");
      return json({
        schema: "cnml-trust-health/1",
        status: "ok",
        service: "cnml-trust-worker",
        kv: "ok",
        passportEntries: demo ? 1 : 0,
      }, 200, { "Cache-Control": "no-store" });
    } catch (e) {
      return json({ schema: "cnml-trust-health/1", status: "error", kv: "error", error: e instanceof Error ? e.message : String(e) }, 503, { "Cache-Control": "no-store" });
    }
  }

  if (path.startsWith("/passport/") && path.endsWith(".json")) {
    const id = decodeURIComponent(path.slice("/passport/".length, -".json".length));
    return handlePassport(env, id);
  }
  if (path.startsWith("/status/") && path.endsWith(".json")) {
    const id = decodeURIComponent(path.slice("/status/".length, -".json".length));
    return handleStatus(env, id);
  }
  if (path === "/trust-anchors.json") return proxyStatic(env, "/trust-anchors.json");
  if (path === "/trust-status.json" || path === "/.well-known/cnml/trust-status.json") return proxyStatic(env, "/.well-known/cnml/trust-status.json");
  if (path === "/.well-known/jwks.json") return proxyStatic(env, "/.well-known/jwks.json");
  if (path === "/did.json") return proxyStatic(env, "/did.json");
  if (path === "/transparency" || path.startsWith("/transparency/")) return handleTransparency(env, path);

  return error(404, "not_found", `No route for ${method} ${path}`);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return handleFetch(request, env);
  },
};
