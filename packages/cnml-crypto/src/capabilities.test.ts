/**
 * Tests for the CNML capability report and deterministic CycloneDX CBOM.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  capabilityReport,
  buildCBOM,
  primitiveOf,
  CNML_CAPABILITIES_SCHEMA,
  CYCLONEDX_CBOM_SCHEMA,
  CNML_PQC_PROFILE,
} from "./capabilities.ts";
import { DEFAULT_ALGORITHM_REGISTRY } from "./algorithms.ts";
import type { AlgorithmRegistry } from "./algorithms.ts";

test("capability report carries PQC profile and NIST quantum levels", () => {
  const report = capabilityReport();
  assert.equal(report.schema, CNML_CAPABILITIES_SCHEMA);
  assert.equal(report.profile, CNML_PQC_PROFILE);
  const byId = new Map(report.algorithms.map((a) => [a.id, a]));
  assert.equal(byId.get("ml-dsa-65")?.nistQuantumSecurityLevel, 3);
  assert.equal(byId.get("ml-dsa-87")?.nistQuantumSecurityLevel, 5);
  assert.equal(byId.get("slh-dsa-shake-256s")?.nistQuantumSecurityLevel, 5);
  assert.equal(byId.get("ml-kem-1024")?.primitive, "kem");
  assert.equal(byId.get("ml-kem-1024")?.nistQuantumSecurityLevel, 5);
  assert.equal(byId.get("ecdsa-p256")?.nistQuantumSecurityLevel, 0);
});

test("capability report is deterministic", () => {
  assert.deepEqual(capabilityReport(), capabilityReport());
  assert.equal(JSON.stringify(capabilityReport()), JSON.stringify(capabilityReport()));
});

test("primitiveOf derives a primitive when the entry omits it", () => {
  assert.equal(primitiveOf({ id: "h", family: "hash", status: "active" }), "hash");
  assert.equal(primitiveOf({ id: "s", family: "classical", status: "active" }), "signature");
});

test("CBOM is a deterministic CycloneDX 1.6 document", async () => {
  const first = await buildCBOM();
  const second = await buildCBOM();
  assert.equal(first.bomFormat, "CycloneDX");
  assert.equal(first.specVersion, "1.6");
  assert.equal(first.$schema, CYCLONEDX_CBOM_SCHEMA);
  assert.match(String(first.serialNumber), /^urn:uuid:[0-9a-f-]{36}$/);
  assert.equal(JSON.stringify(first), JSON.stringify(second));

  const components = first.components as Array<Record<string, unknown>>;
  assert.equal(components.length, DEFAULT_ALGORITHM_REGISTRY.algorithms.length);
  for (const component of components) {
    assert.equal(component.type, "cryptographic-asset");
    const cryptoProperties = component.cryptoProperties as Record<string, unknown>;
    assert.equal(cryptoProperties.assetType, "algorithm");
  }
  const dependencies = first.dependencies as Array<Record<string, unknown>>;
  assert.equal(dependencies[0].provides instanceof Array, true);
  assert.equal(
    (dependencies[0].provides as string[]).length,
    DEFAULT_ALGORITHM_REGISTRY.algorithms.length,
  );
});

test("changing the algorithm inventory changes the CBOM serial", async () => {
  const registry: AlgorithmRegistry = {
    ...DEFAULT_ALGORITHM_REGISTRY,
    algorithms: DEFAULT_ALGORITHM_REGISTRY.algorithms.map((a) =>
      a.id === "ecdsa-p256" ? { ...a, status: "deprecated" as const } : a,
    ),
  };
  const first = await buildCBOM();
  const changed = await buildCBOM(registry);
  assert.notEqual(first.serialNumber, changed.serialNumber);
});

test("committed well-known capability artifacts match registry-generated output", async () => {
  const wellKnown = new URL(
    "../../../apps/cnml-web/public/.well-known/cnml/",
    import.meta.url,
  );
  const expected: Array<[string, string]> = [
    ["algorithms.json", `${JSON.stringify(DEFAULT_ALGORITHM_REGISTRY, null, 2)}\n`],
    ["capabilities.json", `${JSON.stringify(capabilityReport(), null, 2)}\n`],
    ["cbom.json", `${JSON.stringify(await buildCBOM(), null, 2)}\n`],
  ];
  for (const [name, generated] of expected) {
    const committed = readFileSync(new URL(name, wellKnown), "utf8");
    assert.equal(
      committed,
      generated,
      `${name} is out of sync with the registry; run pnpm gen:capabilities`,
    );
  }
});
