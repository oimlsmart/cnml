/**
 * Capability report and CycloneDX 1.6 CBOM for CNML.
 *
 * Generated from the single algorithm registry (algorithms.ts), which is
 * also the source for the published algorithm agility registry and the
 * versioned docs. This mirrors the RNP algorithm registry capability
 * model: a single metadata source feeds the machine-readable capability
 * report, the deterministic CBOM and the human-readable matrix.
 *
 * The report carries no timestamps, so identical registry input produces
 * byte-identical output and a diff between releases shows exactly when an
 * algorithm appears, changes status or retires.
 */

import { DEFAULT_ALGORITHM_REGISTRY } from "./algorithms.ts";
import type {
  AlgorithmEntry,
  AlgorithmPrimitive,
  AlgorithmRegistry,
} from "./algorithms.ts";

export const CNML_CAPABILITIES_SCHEMA = "cnml-capabilities/1";
export const CYCLONEDX_CBOM_SCHEMA = "http://cyclonedx.org/schema/bom-1.6.schema.json";
export const CNML_PQC_PROFILE = "CNML-PQ-v2";

export interface CapabilityEntry {
  id: string;
  primitive: AlgorithmPrimitive;
  family: AlgorithmEntry["family"];
  status: AlgorithmEntry["status"];
  reference: string | null;
  signatureMethodUris: readonly string[];
  classicalSecurityLevel: number | null;
  nistQuantumSecurityLevel: number;
  deprecationDate: string | null;
  retirementDate: string | null;
}

export interface CapabilityReport {
  schema: string;
  profile: string;
  registryVersion: number;
  published: string;
  algorithms: CapabilityEntry[];
}

export function primitiveOf(entry: AlgorithmEntry): AlgorithmPrimitive {
  if (entry.primitive) return entry.primitive;
  if (entry.family === "hash") return "hash";
  return "signature";
}

/** Deterministic machine-readable capability report for a registry. */
export function capabilityReport(
  registry: AlgorithmRegistry = DEFAULT_ALGORITHM_REGISTRY,
): CapabilityReport {
  return {
    schema: CNML_CAPABILITIES_SCHEMA,
    profile: CNML_PQC_PROFILE,
    registryVersion: registry.version,
    published: registry.published,
    algorithms: registry.algorithms.map((a) => ({
      id: a.id,
      primitive: primitiveOf(a),
      family: a.family,
      status: a.status,
      reference: a.reference ?? null,
      signatureMethodUris: a.signatureMethodUris ?? [],
      classicalSecurityLevel: a.classicalSecurityLevel ?? null,
      nistQuantumSecurityLevel: a.quantumSecurityLevel ?? 0,
      deprecationDate: a.deprecationDate ?? null,
      retirementDate: a.retirementDate ?? null,
    })),
  };
}

function cryptoFunctions(primitive: AlgorithmPrimitive): string[] {
  if (primitive === "kem") return ["encapsulate", "decapsulate"];
  if (primitive === "hash") return ["digest"];
  return ["sign", "verify"];
}

function assetComponent(entry: AlgorithmEntry): Record<string, unknown> {
  const primitive = primitiveOf(entry);
  const algorithmProperties: Record<string, unknown> = {
    primitive,
    cryptoFunctions: cryptoFunctions(primitive),
    nistQuantumSecurityLevel: entry.quantumSecurityLevel ?? 0,
  };
  if (entry.classicalSecurityLevel !== undefined) {
    algorithmProperties.classicalSecurityLevel = entry.classicalSecurityLevel;
  }
  const properties: Array<{ name: string; value: string }> = [
    { name: "cnml:algorithm-family", value: entry.family },
    { name: "cnml:status", value: entry.status },
    { name: "cnml:pqc-profile", value: CNML_PQC_PROFILE },
  ];
  if (entry.reference) {
    properties.push({ name: "cnml:reference", value: entry.reference });
  }
  return {
    type: "cryptographic-asset",
    "bom-ref": `cnml-alg:${entry.id}`,
    name: entry.id,
    properties,
    cryptoProperties: {
      assetType: "algorithm",
      algorithmProperties,
    },
  };
}

async function contentUuid(input: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input)),
  );
  const bytes = digest.slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** Deterministic CycloneDX 1.6 CBOM generated from the same registry. */
export async function buildCBOM(
  registry: AlgorithmRegistry = DEFAULT_ALGORITHM_REGISTRY,
  componentVersion = "0.1.0",
): Promise<Record<string, unknown>> {
  const assets = registry.algorithms.map(assetComponent);
  const inventory = JSON.stringify(assets);
  const serial = await contentUuid(`cnml-cbom:v1:${registry.version}:${inventory}`);
  const ref = `cnml-crypto@${componentVersion}`;
  return {
    $schema: CYCLONEDX_CBOM_SCHEMA,
    bomFormat: "CycloneDX",
    specVersion: "1.6",
    serialNumber: `urn:uuid:${serial}`,
    version: 1,
    metadata: {
      component: {
        type: "library",
        "bom-ref": ref,
        name: "cnml-crypto",
        version: componentVersion,
        description: "CNML cryptographic profile and algorithm capability inventory.",
        properties: [
          { name: "cnml:pqc-profile", value: CNML_PQC_PROFILE },
          { name: "cnml:algorithm-registry-version", value: String(registry.version) },
        ],
      },
    },
    components: assets,
    dependencies: [
      {
        ref,
        provides: assets.map((a) => String(a["bom-ref"])),
      },
    ],
  };
}
