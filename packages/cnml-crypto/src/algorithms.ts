/**
 * Algorithm agility registry (SIGNATIF Phase 5).
 *
 * A signed, versioned registry of the algorithms CNML recognizes,
 * each with a status: active, deprecated, or retired. Verifiers
 * enforce it — active accepts normally, deprecated downgrades the
 * classification one label, retired hard-fails — so post-quantum
 * migration proceeds on a governed timeline rather than a flag day.
 *
 * The canonical registry is published at the well-known URL
 * (/.well-known/cnml/algorithms.json) and mirrored in the deployment
 * manifest's [algorithms] section, which also declares the scheme's
 * migration phase (classical-only → composite → post-quantum-only).
 */

export type AlgorithmStatus = "active" | "deprecated" | "retired";
export type AlgorithmFamily = "classical" | "post-quantum" | "composite" | "hash";
export type AlgorithmPrimitive = "signature" | "kem" | "hash";

export interface AlgorithmEntry {
  id: string;
  family: AlgorithmFamily;
  status: AlgorithmStatus;
  reference?: string;
  /** Primitive type. Derived from family when absent. */
  primitive?: AlgorithmPrimitive;
  /** Classical security level in bits where the parameters fix it. */
  classicalSecurityLevel?: number;
  /** NIST PQC security category (1, 3 or 5); 0 for classical algorithms. */
  quantumSecurityLevel?: number;
  /** XMLDSig SignatureMethod URIs that map to this algorithm. */
  signatureMethodUris?: readonly string[];
  /** When set: the scheduled deprecation / retirement date (ISO-8601). */
  deprecationDate?: string;
  retirementDate?: string;
}

export interface AlgorithmRegistry {
  version: number;
  published: string;
  algorithms: readonly AlgorithmEntry[];
  /** P-1363 raw r||s hex over registryString() — present when the
   *  scheme operator has signed the registry. */
  signature?: string;
  /** SPKI PEM of the signing key. */
  public_key?: string;
}

export const ALGORITHMS_WELL_KNOWN_URL = "/.well-known/cnml/algorithms.json";

export const DEFAULT_ALGORITHM_REGISTRY: AlgorithmRegistry = {
  version: 2,
  published: "2026-12-20",
  algorithms: [
    {
      id: "ecdsa-p256",
      family: "classical",
      primitive: "signature",
      status: "active",
      reference: "FIPS 186-4",
      classicalSecurityLevel: 128,
      quantumSecurityLevel: 0,
      signatureMethodUris: [
        "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256",
      ],
    },
    {
      id: "ed25519",
      family: "classical",
      primitive: "signature",
      status: "active",
      reference: "RFC 8032",
      classicalSecurityLevel: 128,
      quantumSecurityLevel: 0,
      signatureMethodUris: [
        "http://www.w3.org/2021/04/xmldsig#ed25519",
        "urn:ietf:params:xml:ns:cite:ed25519",
      ],
    },
    {
      id: "rsa-4096-sha512",
      family: "classical",
      primitive: "signature",
      status: "active",
      reference: "RFC 8017",
    },
    {
      id: "ecdsa-p384-sha512",
      family: "classical",
      primitive: "signature",
      status: "active",
      reference: "FIPS 186-4",
    },
    {
      id: "ml-dsa-65",
      family: "post-quantum",
      primitive: "signature",
      status: "active",
      reference: "FIPS 204",
      quantumSecurityLevel: 3,
      signatureMethodUris: [
        "http://www.w3.org/2007/05/xmldsig-more#ml-dsa-65",
      ],
    },
    {
      id: "ml-dsa-87",
      family: "post-quantum",
      primitive: "signature",
      status: "active",
      reference: "FIPS 204",
      quantumSecurityLevel: 5,
    },
    {
      id: "slh-dsa-shake-256s",
      family: "post-quantum",
      primitive: "signature",
      status: "active",
      reference: "FIPS 205",
      quantumSecurityLevel: 5,
    },
    {
      id: "composite-ed25519-ml-dsa-65",
      family: "composite",
      primitive: "signature",
      status: "active",
      reference: "IETF LAMPS composite signatures (draft); FIPS 204 + RFC 8032",
      quantumSecurityLevel: 3,
    },
    {
      id: "composite-ml-dsa-65-rsa-4096",
      family: "composite",
      primitive: "signature",
      status: "active",
      reference: "IETF LAMPS composite signatures (draft); FIPS 204 + RFC 8017",
      quantumSecurityLevel: 3,
    },
    {
      id: "composite-ml-dsa-87-ed448",
      family: "composite",
      primitive: "signature",
      status: "active",
      reference: "IETF LAMPS composite signatures (draft); FIPS 204 + RFC 8032",
      quantumSecurityLevel: 5,
    },
    {
      id: "ml-kem-768",
      family: "post-quantum",
      primitive: "kem",
      status: "active",
      reference: "FIPS 203",
      quantumSecurityLevel: 3,
    },
    {
      id: "ml-kem-1024",
      family: "post-quantum",
      primitive: "kem",
      status: "active",
      reference: "FIPS 203",
      quantumSecurityLevel: 5,
    },
    {
      id: "sha256",
      family: "hash",
      primitive: "hash",
      status: "active",
      reference: "FIPS 180-4",
    },
    {
      id: "sha512",
      family: "hash",
      primitive: "hash",
      status: "active",
      reference: "FIPS 180-4",
    },
  ],
};

/**
 * The canonical string covered by a registry signature: version,
 * publication date, and each algorithm's id and status in order.
 */
export function registryString(registry: AlgorithmRegistry): string {
  const algos = registry.algorithms
    .map((a) => `${a.id}:${a.status}`)
    .join(";");
  return `CNML-ALG-REGISTRY-v1|${registry.version}|${registry.published}|${algos}`;
}

export interface RegistryVerification {
  signed: boolean;
  verified: boolean;
  reason?: string;
}

/**
 * Verify the registry's operator signature. An unsigned registry is
 * reported as such (verified: true only when signing is not required
 * by the caller); a signed registry must verify or it is rejected.
 */
export async function verifyAlgorithmRegistry(
  registry: AlgorithmRegistry,
  requireSigned = false,
): Promise<RegistryVerification> {
  if (!registry.signature) {
    return requireSigned
      ? { signed: false, verified: false, reason: "registry is not signed" }
      : { signed: false, verified: true };
  }
  if (!registry.public_key) {
    return { signed: true, verified: false, reason: "signature without a public key" };
  }
  const b64 = registry.public_key
    .replace(/-----BEGIN [A-Z0-9 ]+-----/g, "")
    .replace(/-----END [A-Z0-9 ]+-----/g, "")
    .replace(/\s+/g, "");
  const spki = new Uint8Array(atob(b64).split("").map((c) => c.charCodeAt(0)));
  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey(
      "spki",
      spki,
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["verify"],
    );
  } catch (e) {
    return { signed: true, verified: false, reason: `bad public key: ${(e as Error).message}` };
  }
  const sig = new Uint8Array(registry.signature.match(/.{2}/g)?.map((h) => parseInt(h, 16)) ?? []);
  const ok = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    sig,
    new TextEncoder().encode(registryString(registry)),
  );
  return ok
    ? { signed: true, verified: true }
    : { signed: true, verified: false, reason: "signature mismatch" };
}

/** Look up an algorithm's registry status. Unknown → undefined. */
export function statusForAlgorithm(
  registry: AlgorithmRegistry,
  algorithmId: string,
): AlgorithmStatus | undefined {
  return registry.algorithms.find((a) => a.id === algorithmId)?.status;
}

/** Map an XMLDSig SignatureMethod URI to a registry algorithm id. */
export function algorithmIdForSignatureMethod(
  registry: AlgorithmRegistry,
  uri: string,
): string | undefined {
  return registry.algorithms.find(
    (a) => a.signatureMethodUris?.includes(uri),
  )?.id;
}

/**
 * Provisional / pre-final suite identifiers and their replacements.
 *
 * "PQ ML-768" is not a FIPS 204 ML-DSA parameter set: ML-DSA-65 is the
 * category-3 signature suite and ML-KEM-768 is a FIPS 203 key-encapsulation
 * mechanism. A provisional identifier must be rejected with a message that
 * names the replacement, never silently accepted.
 */
const PROVISIONAL_SUITE_REPLACEMENTS = new Map<string, string>([
  [
    "ml-dsa-768",
    "ML-DSA-65 (FIPS 204 signature) or ML-KEM-768 (FIPS 203 key encapsulation)",
  ],
  [
    "pq-ml-768",
    "ML-DSA-65 (FIPS 204 signature) or ML-KEM-768 (FIPS 203 key encapsulation)",
  ],
  [
    "pq-ml-dsa-768",
    "ML-DSA-65 (FIPS 204 signature) or ML-KEM-768 (FIPS 203 key encapsulation)",
  ],
  [
    "ml-768",
    "ML-DSA-65 (FIPS 204 signature) or ML-KEM-768 (FIPS 203 key encapsulation)",
  ],
]);

const GENERIC_PROVISIONAL_REPLACEMENT =
  "a registered CNML signature suite (see /.well-known/cnml/algorithms.json)";

function normalizeSuiteId(suiteId: string): string {
  return suiteId.trim().toLowerCase();
}

/**
 * True for provisional-style suite identifiers that must never be accepted:
 * the documented "ML-768" aliases and any `pq-` / `pq_` provisional namespace.
 */
export function isProvisionalSuite(suiteId: string): boolean {
  const id = normalizeSuiteId(suiteId);
  return (
    PROVISIONAL_SUITE_REPLACEMENTS.has(id) ||
    id.startsWith("pq-") ||
    id.startsWith("pq_")
  );
}

export interface ResolvedSignatureSuite {
  ok: true;
  id: string;
  entry: AlgorithmEntry;
  status: AlgorithmStatus;
}

export interface RejectedSignatureSuite {
  ok: false;
  id: string;
  kind: "unknown" | "provisional" | "not-signature";
  reason: string;
  replacement?: string;
}

export type SignatureSuiteResolution =
  | ResolvedSignatureSuite
  | RejectedSignatureSuite;

/**
 * Resolve a signature suite identifier against the registry.
 *
 * Provisional identifiers are rejected first (with a replacement named in
 * the reason), then unregistered identifiers, then entries whose primitive
 * is not a signature (for example ML-KEM or a hash). Registered signature
 * suites resolve with their lifecycle status, leaving policy enforcement
 * (active / deprecated / retired) to the verifier.
 */
export function resolveSignatureSuite(
  registry: AlgorithmRegistry,
  suiteId: string,
): SignatureSuiteResolution {
  if (isProvisionalSuite(suiteId)) {
    const replacement =
      PROVISIONAL_SUITE_REPLACEMENTS.get(normalizeSuiteId(suiteId)) ??
      GENERIC_PROVISIONAL_REPLACEMENT;
    return {
      ok: false,
      id: suiteId,
      kind: "provisional",
      replacement,
      reason: `unsupported provisional suite ${suiteId}; use ${replacement}`,
    };
  }
  const entry = registry.algorithms.find((a) => a.id === suiteId);
  if (!entry) {
    return {
      ok: false,
      id: suiteId,
      kind: "unknown",
      reason: `unsupported unknown signature suite ${suiteId}`,
    };
  }
  const primitive =
    entry.primitive ?? (entry.family === "hash" ? "hash" : "signature");
  if (primitive !== "signature") {
    return {
      ok: false,
      id: suiteId,
      kind: "not-signature",
      reason: `unsupported suite ${suiteId}: ${primitive} is not a signature suite`,
    };
  }
  return { ok: true, id: entry.id, entry, status: entry.status };
}

/** Fetch a published registry from its well-known URL. */
export async function loadAlgorithmRegistry(url: string): Promise<AlgorithmRegistry> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`algorithm registry at ${url} answered ${res.status}`);
  const registry = (await res.json()) as AlgorithmRegistry;
  if (typeof registry.version !== "number" || !Array.isArray(registry.algorithms)) {
    throw new Error(`algorithm registry at ${url} is malformed`);
  }
  return registry;
}

/**
 * Migration phases (manifest [algorithms].phase):
 *   classical-only — only classical signatures accepted
 *   composite      — composite (AND) signatures required at root/IA
 *   post-quantum-only — classical signatures retired
 */
export type MigrationPhase = "classical-only" | "composite" | "post-quantum-only";

export function isMigrationPhase(value: string): value is MigrationPhase {
  return value === "classical-only" || value === "composite" || value === "post-quantum-only";
}
