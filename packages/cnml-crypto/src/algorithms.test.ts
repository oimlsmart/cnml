/**
 * Tests for signature suite resolution and provisional/unknown suite
 * rejection (ADR-0008 migration hygiene).
 */

import "./checks/_test-polyfill.ts";

import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ALGORITHM_REGISTRY } from "./algorithms.ts";
import type { AlgorithmRegistry } from "./algorithms.ts";
import { resolveSignatureSuite, isProvisionalSuite } from "./index.ts";

test("registered signature suites resolve with their lifecycle status", () => {
  const resolved = resolveSignatureSuite(DEFAULT_ALGORITHM_REGISTRY, "ml-dsa-65");
  assert.equal(resolved.ok, true);
  if (resolved.ok) {
    assert.equal(resolved.id, "ml-dsa-65");
    assert.equal(resolved.status, "active");
    assert.equal(resolved.entry.family, "post-quantum");
  }

  const deprecated: AlgorithmRegistry = {
    ...DEFAULT_ALGORITHM_REGISTRY,
    algorithms: DEFAULT_ALGORITHM_REGISTRY.algorithms.map((a) =>
      a.id === "ecdsa-p256" ? { ...a, status: "deprecated" as const } : a,
    ),
  };
  const downgraded = resolveSignatureSuite(deprecated, "ecdsa-p256");
  assert.equal(downgraded.ok, true);
  if (downgraded.ok) assert.equal(downgraded.status, "deprecated");
});

test("provisional ML-768 style suites are rejected with a named replacement", () => {
  for (const suiteId of ["ml-dsa-768", "pq-ml-768"]) {
    assert.equal(isProvisionalSuite(suiteId), true);
    const resolved = resolveSignatureSuite(DEFAULT_ALGORITHM_REGISTRY, suiteId);
    assert.equal(resolved.ok, false);
    if (!resolved.ok) {
      assert.equal(resolved.kind, "provisional");
      assert.match(resolved.reason, /unsupported provisional suite/);
      assert.ok(resolved.reason.includes(suiteId));
      assert.ok(resolved.reason.includes("ML-DSA-65"));
      assert.ok(resolved.reason.includes("ML-KEM-768"));
      assert.ok(resolved.replacement?.includes("ML-DSA-65"));
      assert.ok(resolved.replacement?.includes("ML-KEM-768"));
    }
  }
});

test("provisional detection is case-insensitive and covers the pq namespace", () => {
  assert.equal(isProvisionalSuite("ML-DSA-768"), true);
  assert.equal(isProvisionalSuite(" pq-experimental-suite "), true);
  assert.equal(isProvisionalSuite("ml-dsa-65"), false);
  assert.equal(isProvisionalSuite("composite-ed25519-ml-dsa-65"), false);
  assert.equal(isProvisionalSuite("ml-kem-768"), false);

  const resolved = resolveSignatureSuite(
    DEFAULT_ALGORITHM_REGISTRY,
    "pq-experimental-suite",
  );
  assert.equal(resolved.ok, false);
  if (!resolved.ok) {
    assert.equal(resolved.kind, "provisional");
    assert.match(resolved.reason, /registered CNML signature suite/);
  }
});

test("unknown suites are rejected with an unsupported reason", () => {
  const resolved = resolveSignatureSuite(DEFAULT_ALGORITHM_REGISTRY, "no-such-suite");
  assert.equal(resolved.ok, false);
  if (!resolved.ok) {
    assert.equal(resolved.kind, "unknown");
    assert.equal(resolved.reason, "unsupported unknown signature suite no-such-suite");
  }
});

test("non-signature registry entries are not resolvable as signature suites", () => {
  for (const id of ["ml-kem-768", "sha256"]) {
    const resolved = resolveSignatureSuite(DEFAULT_ALGORITHM_REGISTRY, id);
    assert.equal(resolved.ok, false);
    if (!resolved.ok) {
      assert.equal(resolved.kind, "not-signature");
      assert.match(resolved.reason, /is not a signature suite/);
    }
  }
});
