import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildTrustDiscovery,
  type TrustAnchorManifest,
} from "./trust-discovery.ts";

const PUBLIC = new URL("../../../apps/cnml-web/public/", import.meta.url);

function manifest(): TrustAnchorManifest {
  return JSON.parse(
    readFileSync(new URL("trust-anchors.json", PUBLIC), "utf8"),
  ) as TrustAnchorManifest;
}

test("committed trust discovery artifacts match the manifest-generated output", async () => {
  const derived = await buildTrustDiscovery(manifest());
  const expected: Array<[string, unknown]> = [
    [".well-known/jwks.json", derived.jwks],
    ["did.json", derived.did],
    [".well-known/cnml/trust-status.json", derived.trustStatus],
  ];
  for (const [name, generated] of expected) {
    const committed = readFileSync(new URL(name, PUBLIC), "utf8");
    assert.equal(
      committed,
      `${JSON.stringify(generated, null, 2)}\n`,
      `${name} is out of sync with trust-anchors.json; run pnpm gen:trust`,
    );
  }
});

test("JWKS carries one public key per anchor and no private material", async () => {
  const m = manifest();
  const { jwks } = await buildTrustDiscovery(m);
  assert.equal(jwks.keys.length, m.anchors.length);
  for (const key of jwks.keys) {
    assert.equal(key.kty, "EC");
    assert.equal(key.crv, "P-256");
    assert.equal(key.alg, "ES256");
    assert.equal(key.use, "sig");
    assert.ok(key.x && key.y);
    for (const secret of ["d", "p", "q", "dp", "dq", "qi"]) {
      assert.ok(!(secret in key), `JWK must not carry ${secret}`);
    }
  }
  assert.deepEqual(
    jwks.keys.map((key) => key.kid),
    m.anchors.map((anchor) => anchor.fingerprint_sha256),
  );
});

test("DID document binds every anchor and points at the JWKS and manifest", async () => {
  const { did, trustStatus } = await buildTrustDiscovery(manifest());
  assert.equal(did.id, "did:web:www.oimlsmart.org:cnml");
  assert.ok(Array.isArray(did["@context"]));
  assert.equal(did.verificationMethod.length, manifest().anchors.length);
  assert.deepEqual(
    did.assertionMethod,
    did.verificationMethod.map((method) => method.id),
  );
  assert.ok(
    did.service.some(
      (service) =>
        service.type === "JsonWebKeySet" &&
        service.serviceEndpoint ===
          "https://www.oimlsmart.org/cnml/.well-known/jwks.json",
    ),
  );
  assert.equal(trustStatus.did, did.id);
  assert.equal(
    trustStatus.anchors.length,
    manifest().anchors.length,
  );
  for (const anchor of trustStatus.anchors) {
    assert.ok(["active", "pending", "expired"].includes(anchor.status as string));
  }
});
