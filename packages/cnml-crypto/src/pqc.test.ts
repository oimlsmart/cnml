/**
 * Tests for ML-DSA-65 helpers and the mandatory AND semantics of
 * hybrid verification (CNML PQ profile v2, ADR-0008).
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateMlDsaKeyPair,
  mlDsaSign,
  mlDsaVerify,
  hybridSign,
  hybridVerify,
} from "./pqc.ts";

test("ML-DSA-65 sign and verify round trip", () => {
  const keyPair = generateMlDsaKeyPair();
  const message = new TextEncoder().encode("cnml post-quantum profile");
  const signature = mlDsaSign(message, keyPair.secretKey);
  assert.equal(mlDsaVerify(signature, message, keyPair.publicKey), true);
  const tampered = new Uint8Array(signature);
  tampered[0] ^= 0xff;
  assert.equal(mlDsaVerify(tampered, message, keyPair.publicKey), false);
});

test("hybridVerify accepts only when both components verify", async () => {
  const keyPair = generateMlDsaKeyPair();
  const message = new TextEncoder().encode("payload");
  const { classical, pqc } = await hybridSign(
    message,
    async () => new Uint8Array([1, 2, 3]),
    keyPair.secretKey,
  );
  assert.ok(pqc);
  const result = await hybridVerify(
    message,
    classical,
    async () => true,
    pqc,
    keyPair.publicKey,
  );
  assert.deepEqual(result, { classical: true, pqc: true, accepted: true });
});

test("hybridVerify rejects when the PQC component is missing", async () => {
  const message = new TextEncoder().encode("payload");
  const result = await hybridVerify(
    message,
    new Uint8Array([1]),
    async () => true,
    null,
    null,
  );
  assert.equal(result.classical, true);
  assert.equal(result.pqc, false);
  assert.equal(result.accepted, false);
});

test("hybridVerify rejects when the classical component fails", async () => {
  const keyPair = generateMlDsaKeyPair();
  const message = new TextEncoder().encode("payload");
  const pqc = mlDsaSign(message, keyPair.secretKey);
  const result = await hybridVerify(
    message,
    new Uint8Array([1]),
    async () => false,
    pqc,
    keyPair.publicKey,
  );
  assert.equal(result.classical, false);
  assert.equal(result.pqc, true);
  assert.equal(result.accepted, false);
});
