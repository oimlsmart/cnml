# ADR-0008: Post-quantum profile v2 based on the RNP model

## Status

Accepted (2026-12-20).

## Context

On 2026-12-20 the owner directed CNML to adopt the current CISA
post-quantum cryptography advice and to base the CNML post-quantum design
on the RNP post-quantum programme. The shorthand "PQ ML-768" was clarified:
the FIPS 204 ML-DSA parameter sets are ML-DSA-44, ML-DSA-65 and
ML-DSA-87, while ML-KEM-768 (FIPS 203) is a key-encapsulation mechanism
and not a signature algorithm.

CNML already ships composite Ed25519 + ML-DSA-65 signatures under AND
semantics, with a signed algorithm agility registry. Some older
documentation described the composite as valid if either component
verified. That contradicted the implementation and the composite
contract, and it was corrected in this change.

The RNP post-quantum programme provides an engineering model for the
profile: RFC 9980 composite suites, mandatory dual classical and
post-quantum release signatures, a single-source algorithm registry that
drives a machine-readable capability report and a deterministic
CycloneDX CBOM, explicit algorithm tiering (ML-DSA-65 standard,
ML-DSA-87 for long-lived roots, ML-KEM for key establishment only,
SLH-DSA as a conservative backup), local key custody and rotation
checks, provisional identifier rejection, and known-answer and
cross-implementation tests.

## Decision

1. CNML adopts post-quantum profile v2, aligned with the RNP model:
   - Standard certificates use dual RSA-4096/SHA-512 and ML-DSA-65
     (FIPS 204, NIST security category 3) signatures. The existing
     Ed25519 + ML-DSA-65 composite remains active for the transitional
     profile.
   - Long-lived BIML roots use an ML-DSA-87 + Ed448-class composite
     (FIPS 204, category 5, CNSA 2.0) with RSA-4096/SHA-512 and
     ECDSA P-384/SHA-512 classical fallback signatures. SLH-DSA-SHAKE-256s
     (FIPS 205, category 5) is evaluated for root backup.
   - ML-KEM-768 and ML-KEM-1024 (FIPS 203) are key-encapsulation
     mechanisms used for key establishment and hybrid TLS
     (X25519MLKEM768 on the transport). They are never certificate
     signature algorithms.
2. Every dual or composite signature requires both the classical and the
   post-quantum components to verify. A missing or invalid component
   rejects the signature. There is no silent fallback or downgrade; the
   verifier reports per-suite status.
3. The algorithm registry is the single source of truth for suite
   metadata: primitive type, classical and quantum security levels,
   specification references and lifecycle dates. It generates the signed
   algorithm agility registry, the capability report
   (`capabilities.json`), the deterministic CycloneDX 1.6 CBOM
   (`cbom.json`) and the documentation matrix.
4. Key custody and lifecycle: root and issuing keys remain offline or
   HSM-backed and never enter CI. Expiry monitoring and rotation
   ceremonies apply to both classical and post-quantum key classes.
   Retired subkeys are revoked rather than deleted. The classical classes
   are retired by 2035, with deprecation after 2030, per NIST IR 8547.
5. Migration hygiene: provisional or unregistered suite identifiers are
   rejected with a message naming the replacement. Known-answer vectors
   and cross-implementation checks cover every supported suite. Existing
   signatures remain as historical evidence under the multi-signature
   archival model.

## Consequences

**Easier:** one verification rule for all profile v2 signatures;
machine-readable capability and CBOM artifacts generated from one
registry; consistent algorithm metadata across the library, the web
site and the well-known endpoints; a clear migration timeline.

**Harder:** signatures and XML payloads are larger; signing ceremonies
run two suites; verifiers that predate profile v2 must be updated to
require both components.

**Compatibility:** the existing Ed25519 + ML-DSA-65 composite remains
active, and ECDSA P-256 remains the default classical algorithm while
profile v2 rolls out. The algorithm agility registry governs deprecated
and retired suites on the published timeline.

## References

- NIST FIPS 203 (ML-KEM), FIPS 204 (ML-DSA), FIPS 205 (SLH-DSA)
- NIST IR 8547 (transition to post-quantum cryptography standards)
- CISA post-quantum cryptography guidance
- RNP post-quantum programme: RFC 9980, RFC 9881, single algorithm
  registry, capability report and CycloneDX CBOM
- `packages/cnml-crypto/src/algorithms.ts`,
  `packages/cnml-crypto/src/capabilities.ts`
- `apps/cnml-web/src/content/docs/specifications/pqc-profile.md`
