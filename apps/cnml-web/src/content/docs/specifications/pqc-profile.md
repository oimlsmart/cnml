---
title: Post-quantum profile
description: The CNML post-quantum cryptography profile v2, its algorithm suites, dual-signature rule, verification steps and migration timeline.
coord: SPEC / 05
---

# Post-quantum profile

This document specifies CNML post-quantum profile v2. The profile follows
current CISA post-quantum migration guidance and the NIST post-quantum
standards FIPS 203, FIPS 204 and FIPS 205. The profile was last reviewed
on 2026-12-20.

## Dual-signature rule

Every CNML signature in profile v2 is a dual signature. A dual signature
contains a classical component and a post-quantum component over the same
canonicalized document. The verifier checks both components and accepts
the signature only when both verify. A signature with a missing, unknown
or invalid component is rejected. There is no silent downgrade to a
single-algorithm signature.

The verifier reports the status of each component separately. The report
is part of the verification result so that an operator can see which
suite is in use and when a suite enters deprecation or retirement.

## Algorithm suites

| Role | Classical component | Post-quantum component | Rule |
|---|---|---|---|
| Long-lived root | RSA-4096/SHA-512 and ECDSA P-384/SHA-512 fallback | ML-DSA-87 + Ed448 composite; SLH-DSA-SHAKE-256s evaluated for backup | Both components must verify |
| Issuing CA | RSA-4096/SHA-512 and ECDSA P-384/SHA-512 fallback | ML-DSA-65 composite | Both components must verify |
| Signer or instance | Ed25519 or RSA-4096/SHA-512 | ML-DSA-65 composite | Both components must verify |
| Transitional profile | Ed25519 | ML-DSA-65 | Composite is valid only when both components verify |

The transitional Ed25519 + ML-DSA-65 composite remains active. ECDSA P-256
remains the default classical algorithm while profile v2 rolls out.

### Signature algorithms

ML-DSA-65 is the FIPS 204 parameter set in NIST security category 3.
ML-DSA-87 is the FIPS 204 parameter set in category 5. ML-DSA-87 with an
Ed448-class composite is the root key suite, consistent with CNSA 2.0
planning. SLH-DSA-SHAKE-256s is the FIPS 205 hash-based signature option
in category 5, evaluated for root backup.

### Key encapsulation

ML-KEM-768 and ML-KEM-1024 are FIPS 203 key-encapsulation mechanisms.
They are used for key establishment, threshold encryption and hybrid TLS
(X25519MLKEM768 on the transport). They are not signature algorithms and
never appear in a certificate signature suite.

The shorthand "ML-768" is not an ML-DSA parameter set. The FIPS 204
ML-DSA parameter sets are ML-DSA-44, ML-DSA-65 and ML-DSA-87;
ML-KEM-768 is the FIPS 203 key-encapsulation parameter set.

## Verification steps

1. Parse the signature elements and identify the signature suite.
2. Look up the suite in the published algorithm registry.
3. Verify the classical component and the post-quantum component over the
   same canonicalized XML.
4. Reject the signature if either component is missing or fails. Report
   the status of each component.
5. Apply the registry lifecycle status. An active suite accepts normally,
   a deprecated suite downgrades the classification by one label, and a
   retired suite fails the verification.
6. Reject an unregistered or provisional suite identifier with a message
   that names the replacement suite.

## Capability publication

The algorithm registry is the single source of truth for suite metadata:
primitive type, specification references, classical and quantum security
levels, and lifecycle dates. Three artifacts are generated from it:

- `/.well-known/cnml/algorithms.json` is the signed algorithm agility
  registry.
- `/.well-known/cnml/capabilities.json` is the machine-readable capability
  report.
- `/.well-known/cnml/cbom.json` is the deterministic CycloneDX 1.6
  cryptography bill of materials.

The artifacts contain no timestamps, so identical inputs produce
byte-identical output and a diff between releases shows when an algorithm
appears, is deprecated or retires. The same registry generates the
documentation matrix.

## Key lifecycle and migration

Root and issuing keys remain on air-gapped machines or HSM-backed devices
and never enter CI. A key rotation uses an overlap period in which both
the old and the new key classes are valid. Expiry monitoring covers the
classical and post-quantum key classes. A retired signing subkey is
revoked rather than removed, so signatures it produced remain
attributable.

The migration timeline follows NIST IR 8547. Quantum-vulnerable public-key
algorithms are deprecated after 2030 and disallowed after 2035. The
multi-signature archival model preserves earlier signatures as historical
evidence when a new algorithm era is introduced.

## References

- NIST FIPS 203, Module-Lattice-Based Key-Encapsulation Mechanism
- NIST FIPS 204, Module-Lattice-Based Digital Signature Algorithm
- NIST FIPS 205, Stateless Hash-Based Digital Signature Algorithm
- NIST IR 8547, Transition to Post-Quantum Cryptography Standards
- CISA post-quantum cryptography guidance
- CNML XMLDSig profile
- ADR-0008, Post-quantum profile v2 based on the RNP model
