/**
 * Trust-anchor discovery artifacts derived from trust-anchors.json.
 *
 * The published manifest (trust-anchors.json) is the single source:
 *   - jwks.json           RFC 7517 JWK Set of the anchor public keys
 *   - did.json            did:web document for did:web:www.oimlsmart.org:cnml
 *   - trust-status.json   key rotation metadata and validity windows
 *
 * Pure functions over the manifest; deterministic given the manifest.
 * No private key material is ever derived or emitted.
 */

import { SUBTLE } from "./shared/crypto.ts";
import { pemToDer } from "./pem.ts";

export interface TrustAnchorEntry {
  readonly id: string;
  readonly role: string;
  readonly public_key_pem: string;
  readonly fingerprint_sha256: string;
  readonly valid_from?: string;
  readonly valid_until?: string;
  readonly threshold?: { readonly t: number; readonly n: number };
  readonly transparency_log_url?: string;
}

export interface TrustAnchorManifest {
  readonly version: string;
  readonly schema_version: string;
  readonly published_at: string;
  readonly anchors: readonly TrustAnchorEntry[];
  readonly previous_version?: string | null;
  readonly previous_version_signature?: string | null;
}

export interface Jwk extends Record<string, string> {
  readonly kty: string;
  readonly crv: string;
  readonly x: string;
  readonly y: string;
  readonly kid: string;
  readonly use: string;
  readonly alg: string;
}

export interface JwksDocument {
  readonly keys: readonly Jwk[];
  readonly version: string;
  readonly schema_version: string;
  readonly published_at: string;
}

export interface DidDocument {
  readonly "@context": readonly string[];
  readonly id: string;
  readonly verificationMethod: readonly Record<string, unknown>[];
  readonly assertionMethod: readonly string[];
  readonly service: readonly Record<string, unknown>[];
}

export interface TrustStatusDocument {
  readonly schema: string;
  readonly manifest_version: string;
  readonly schema_version: string;
  readonly published_at: string;
  readonly anchors: readonly Record<string, unknown>[];
  readonly previous_version: string | null;
  readonly previous_version_signature: string | null;
  readonly jwks: string;
  readonly did: string;
}

export interface TrustDiscovery {
  readonly jwks: JwksDocument;
  readonly did: DidDocument;
  readonly trustStatus: TrustStatusDocument;
}

export const CNML_DID = "did:web:www.oimlsmart.org:cnml";
export const CNML_JWKS_URL =
  "https://www.oimlsmart.org/cnml/.well-known/jwks.json";
export const CNML_TRUST_ANCHORS_URL =
  "https://www.oimlsmart.org/cnml/trust-anchors.json";

/** Convert an anchor's SPKI PEM public key into an RFC 7517 JWK. */
export async function anchorToJwk(anchor: TrustAnchorEntry): Promise<Jwk> {
  const { der } = pemToDer(anchor.public_key_pem);
  const key = await SUBTLE.importKey(
    "spki",
    der,
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["verify"],
  );
  const exported = (await SUBTLE.exportKey("jwk", key)) as JsonWebKey;
  if (exported.kty !== "EC" || exported.crv !== "P-256" || !exported.x || !exported.y) {
    throw new Error(`anchor ${anchor.id}: expected an EC P-256 public key`);
  }
  return {
    kty: "EC",
    crv: "P-256",
    x: exported.x,
    y: exported.y,
    kid: anchor.fingerprint_sha256,
    use: "sig",
    alg: "ES256",
  };
}

function anchorStatus(anchor: TrustAnchorEntry, publishedAt: string): string {
  if (anchor.valid_from && publishedAt < anchor.valid_from) return "pending";
  if (anchor.valid_until && publishedAt >= anchor.valid_until) return "expired";
  return "active";
}

/** Derive all three discovery documents from a trust-anchor manifest. */
export async function buildTrustDiscovery(
  manifest: TrustAnchorManifest,
): Promise<TrustDiscovery> {
  const keys = await Promise.all(manifest.anchors.map(anchorToJwk));
  const jwks: JwksDocument = {
    keys,
    version: manifest.version,
    schema_version: manifest.schema_version,
    published_at: manifest.published_at,
  };

  const verificationMethod = manifest.anchors.map((anchor, i) => {
    const jwk = keys[i]!;
    return {
      id: `${CNML_DID}#${anchor.id}`,
      type: "JsonWebKey2020",
      controller: CNML_DID,
      publicKeyJwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y },
      ...(anchor.valid_from ? { validFrom: anchor.valid_from } : {}),
      ...(anchor.valid_until ? { validUntil: anchor.valid_until } : {}),
    };
  });

  const did: DidDocument = {
    "@context": ["https://www.w3.org/ns/did/v1"],
    id: CNML_DID,
    verificationMethod,
    assertionMethod: verificationMethod.map((method) => method.id as string),
    service: [
      { id: `${CNML_DID}#jwks`, type: "JsonWebKeySet", serviceEndpoint: CNML_JWKS_URL },
      {
        id: `${CNML_DID}#trust-anchors`,
        type: "TrustAnchorManifest",
        serviceEndpoint: CNML_TRUST_ANCHORS_URL,
      },
    ],
  };

  const trustStatus: TrustStatusDocument = {
    schema: "cnml-trust-status/1",
    manifest_version: manifest.version,
    schema_version: manifest.schema_version,
    published_at: manifest.published_at,
    anchors: manifest.anchors.map((anchor) => ({
      id: anchor.id,
      role: anchor.role,
      kid: anchor.fingerprint_sha256,
      status: anchorStatus(anchor, manifest.published_at),
      ...(anchor.valid_from ? { valid_from: anchor.valid_from } : {}),
      ...(anchor.valid_until ? { valid_until: anchor.valid_until } : {}),
      ...(anchor.threshold ? { threshold: anchor.threshold } : {}),
      ...(anchor.transparency_log_url
        ? { transparency_log_url: anchor.transparency_log_url }
        : {}),
    })),
    previous_version: manifest.previous_version ?? null,
    previous_version_signature: manifest.previous_version_signature ?? null,
    jwks: CNML_JWKS_URL,
    did: CNML_DID,
  };

  return { jwks, did, trustStatus };
}
