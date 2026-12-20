/**
 * Deterministic known-answer tests (KATs) for the CNML post-quantum
 * profile v2: ML-DSA-65, ML-DSA-87, the Ed25519 + ML-DSA-65 composite
 * suite and hybrid AND semantics (ADR-0008).
 *
 * Fixture provenance:
 * - @noble/post-quantum 0.6.1 and @noble/ed25519 3.1.0 (the pinned
 *   dependencies in this repository).
 * - ML-DSA key generation takes a 32-byte FIPS 204 seed. The test seeds
 *   are fixed, documented constants, not production keys:
 *     ML-DSA-65: bytes 0x00..0x1f
 *     ML-DSA-87: bytes 0x20..0x3f
 *     Ed25519:    bytes 0x80..0x9f
 * - Deterministic ML-DSA signatures use noble's `extraEntropy: false`
 *   (the FIPS 204 deterministic signing variant with rnd = 0^32).
 * - The pinned SHA-256 digests below are regression answers produced
 *   from those fixed inputs with the pinned library versions. Official
 *   NIST ACVP vectors and cross-implementation verification remain a
 *   separate, owner-gated item.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import * as ed from "@noble/ed25519";
import { ml_dsa65, ml_dsa87 } from "@noble/post-quantum/ml-dsa.js";
import { mlDsaSign, mlDsaVerify, hybridVerify } from "./pqc.ts";
import {
  compositeSign,
  compositeVerify,
  encodeCompositeSignature,
  decodeCompositeSignature,
} from "./keys/composite.ts";
import type { CompositeKeyMaterial } from "./keys/composite.ts";

const text = (value: string): Uint8Array => new TextEncoder().encode(value);

const SEED_ML_DSA_65 = Uint8Array.from({ length: 32 }, (_, i) => i);
const SEED_ML_DSA_87 = Uint8Array.from({ length: 32 }, (_, i) => 0x20 + i);
const SEED_ED25519 = Uint8Array.from({ length: 32 }, (_, i) => 0x80 + i);

const KAT_MESSAGE_65 = text("CNML PQ profile v2 KAT: ML-DSA-65");
const KAT_MESSAGE_87 = text("CNML PQ profile v2 KAT: ML-DSA-87");
const COMPOSITE_PAYLOAD = text(
  "CNML PQ profile v2 KAT: composite Ed25519+ML-DSA-65",
);

const KAT_DIGESTS = {
  mlDsa65PublicKey:
    "d666806e11cee19a7c989f7445f90dd419cf4d2d51db8c0fdb4c0f0a542238c9",
  mlDsa65Signature:
    "04e7e8e7f2dcfde4b1efe83dd87e28bb77734496bfab499c3b63f032472f9dd4",
  mlDsa87PublicKey:
    "7fb4a11ecf3aea688ac97022a7cdb27cf0ac9c3ab1ab69df13cb53391d2af9e6",
  mlDsa87Signature:
    "7dbe52c7d0d40ea8d885b1e7c1a5ec3de27b22f77e15aac0752c4f71ca6f5de2",
  ed25519PublicKey:
    "519cae93e93ad011d785355894405ed8fa8162c6e54ada133bbb6dbb932df57b",
  ed25519Signature:
    "e7d986c87ba88e0404537e9fb1c5ab0eb4cda82dc4948a11901bf80c054c1529",
  compositePayload:
    "177e6d5e5bb3812e112352fcd94138730f23a0ebcc64323ac3858caf7702085e",
  compositeMlDsa65Signature:
    "64eebb90ee50eab548450cae7cb316b5c8d22e9d27935fc3a374affd339788f7",
} as const;

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function fixedCompositeKeys(): Promise<CompositeKeyMaterial> {
  const edPublicKey = await ed.getPublicKeyAsync(SEED_ED25519);
  const mlDsa = ml_dsa65.keygen(SEED_ML_DSA_65);
  return {
    ed25519: {
      publicKey: new Uint8Array(edPublicKey),
      secretKey: SEED_ED25519,
    },
    mlDsa65: {
      publicKey: new Uint8Array(mlDsa.publicKey),
      secretKey: new Uint8Array(mlDsa.secretKey),
    },
  };
}

test("ML-DSA-65 deterministic KAT: fixed seed keypair and signature", () => {
  const keyPair = ml_dsa65.keygen(SEED_ML_DSA_65);
  assert.equal(keyPair.publicKey.length, 1952);
  assert.equal(keyPair.secretKey.length, 4032);
  assert.equal(sha256Hex(keyPair.publicKey), KAT_DIGESTS.mlDsa65PublicKey);

  const signature = ml_dsa65.sign(KAT_MESSAGE_65, keyPair.secretKey, {
    extraEntropy: false,
  });
  assert.equal(signature.length, 3309);
  assert.equal(sha256Hex(signature), KAT_DIGESTS.mlDsa65Signature);

  assert.equal(mlDsaVerify(signature, KAT_MESSAGE_65, keyPair.publicKey), true);
  assert.equal(mlDsaVerify(signature, text("different payload"), keyPair.publicKey), false);
  const tampered = new Uint8Array(signature);
  tampered[0] ^= 0xff;
  assert.equal(mlDsaVerify(tampered, KAT_MESSAGE_65, keyPair.publicKey), false);

  const repeatedKeyPair = ml_dsa65.keygen(SEED_ML_DSA_65);
  assert.deepEqual(repeatedKeyPair.publicKey, keyPair.publicKey);
  assert.deepEqual(
    ml_dsa65.sign(KAT_MESSAGE_65, keyPair.secretKey, { extraEntropy: false }),
    signature,
  );
});

test("ML-DSA-65 wrapper signs and verifies with the fixed KAT key", () => {
  const keyPair = ml_dsa65.keygen(SEED_ML_DSA_65);
  const signature = mlDsaSign(KAT_MESSAGE_65, keyPair.secretKey);
  assert.equal(signature.length, 3309);
  assert.equal(mlDsaVerify(signature, KAT_MESSAGE_65, keyPair.publicKey), true);
  assert.equal(mlDsaVerify(signature, text("tampered message"), keyPair.publicKey), false);
});

test("ML-DSA-87 deterministic KAT: fixed seed keypair and signature", () => {
  const keyPair = ml_dsa87.keygen(SEED_ML_DSA_87);
  assert.equal(keyPair.publicKey.length, 2592);
  assert.equal(keyPair.secretKey.length, 4896);
  assert.equal(sha256Hex(keyPair.publicKey), KAT_DIGESTS.mlDsa87PublicKey);

  const signature = ml_dsa87.sign(KAT_MESSAGE_87, keyPair.secretKey, {
    extraEntropy: false,
  });
  assert.equal(signature.length, 4627);
  assert.equal(sha256Hex(signature), KAT_DIGESTS.mlDsa87Signature);
  assert.equal(ml_dsa87.verify(signature, KAT_MESSAGE_87, keyPair.publicKey), true);
  assert.equal(ml_dsa87.verify(signature, text("different payload"), keyPair.publicKey), false);
  const tampered = new Uint8Array(signature);
  tampered[0] ^= 0xff;
  assert.equal(ml_dsa87.verify(tampered, KAT_MESSAGE_87, keyPair.publicKey), false);
});

test("composite Ed25519+ML-DSA-65 deterministic KAT fixture verifies", async () => {
  const keys = await fixedCompositeKeys();
  assert.equal(sha256Hex(keys.ed25519.publicKey), KAT_DIGESTS.ed25519PublicKey);
  assert.equal(sha256Hex(COMPOSITE_PAYLOAD), KAT_DIGESTS.compositePayload);

  const ed25519 = await ed.signAsync(COMPOSITE_PAYLOAD, keys.ed25519.secretKey);
  const mlDsa65 = ml_dsa65.sign(COMPOSITE_PAYLOAD, keys.mlDsa65.secretKey, {
    extraEntropy: false,
  });
  assert.equal(ed25519.length, 64);
  assert.equal(sha256Hex(ed25519), KAT_DIGESTS.ed25519Signature);
  assert.equal(mlDsa65.length, 3309);
  assert.equal(sha256Hex(mlDsa65), KAT_DIGESTS.compositeMlDsa65Signature);

  const signature = { ed25519: new Uint8Array(ed25519), mlDsa65: new Uint8Array(mlDsa65) };
  const result = await compositeVerify(COMPOSITE_PAYLOAD, signature, keys);
  assert.deepEqual(result, { ed25519Valid: true, mlDsa65Valid: true, valid: true });

  const decoded = decodeCompositeSignature(encodeCompositeSignature(signature));
  assert.deepEqual(decoded.ed25519, signature.ed25519);
  assert.deepEqual(decoded.mlDsa65, signature.mlDsa65);
});

test("composite Ed25519+ML-DSA-65 enforces AND semantics on the fixed fixture", async () => {
  const keys = await fixedCompositeKeys();
  const signature = await compositeSign(COMPOSITE_PAYLOAD, keys);

  const bothValid = await compositeVerify(COMPOSITE_PAYLOAD, signature, keys);
  assert.deepEqual(bothValid, { ed25519Valid: true, mlDsa65Valid: true, valid: true });

  const badEd = new Uint8Array(signature.ed25519);
  badEd[0] ^= 0xff;
  const edOnlyFail = await compositeVerify(
    COMPOSITE_PAYLOAD,
    { ...signature, ed25519: badEd },
    keys,
  );
  assert.equal(edOnlyFail.ed25519Valid, false);
  assert.equal(edOnlyFail.mlDsa65Valid, true);
  assert.equal(edOnlyFail.valid, false);

  const badMl = new Uint8Array(signature.mlDsa65);
  badMl[0] ^= 0xff;
  const mlOnlyFail = await compositeVerify(
    COMPOSITE_PAYLOAD,
    { ...signature, mlDsa65: badMl },
    keys,
  );
  assert.equal(mlOnlyFail.ed25519Valid, true);
  assert.equal(mlOnlyFail.mlDsa65Valid, false);
  assert.equal(mlOnlyFail.valid, false);

  const badPayload = text("tampered composite payload");
  const payloadFail = await compositeVerify(badPayload, signature, keys);
  assert.equal(payloadFail.ed25519Valid, false);
  assert.equal(payloadFail.mlDsa65Valid, false);
  assert.equal(payloadFail.valid, false);
});

test("hybridVerify enforces Ed25519 and ML-DSA-65 AND semantics on fixed inputs", async () => {
  const keys = await fixedCompositeKeys();
  const edSignature = await ed.signAsync(COMPOSITE_PAYLOAD, keys.ed25519.secretKey);
  const mlSignature = ml_dsa65.sign(COMPOSITE_PAYLOAD, keys.mlDsa65.secretKey, {
    extraEntropy: false,
  });
  const classicalVerify = (sig: Uint8Array, data: Uint8Array) =>
    ed.verifyAsync(sig, data, keys.ed25519.publicKey);

  const accepted = await hybridVerify(
    COMPOSITE_PAYLOAD,
    edSignature,
    classicalVerify,
    mlSignature,
    keys.mlDsa65.publicKey,
  );
  assert.deepEqual(accepted, { classical: true, pqc: true, accepted: true });

  const missingPqc = await hybridVerify(
    COMPOSITE_PAYLOAD,
    edSignature,
    classicalVerify,
    null,
    keys.mlDsa65.publicKey,
  );
  assert.deepEqual(missingPqc, { classical: true, pqc: false, accepted: false });

  const badPqc = new Uint8Array(mlSignature);
  badPqc[0] ^= 0xff;
  const pqcFail = await hybridVerify(
    COMPOSITE_PAYLOAD,
    edSignature,
    classicalVerify,
    badPqc,
    keys.mlDsa65.publicKey,
  );
  assert.deepEqual(pqcFail, { classical: true, pqc: false, accepted: false });

  const badClassical = new Uint8Array(edSignature);
  badClassical[0] ^= 0xff;
  const classicalFail = await hybridVerify(
    COMPOSITE_PAYLOAD,
    badClassical,
    classicalVerify,
    mlSignature,
    keys.mlDsa65.publicKey,
  );
  assert.deepEqual(classicalFail, { classical: false, pqc: true, accepted: false });
});
