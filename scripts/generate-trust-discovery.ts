/**
 * Generate the CNML trust-anchor discovery artifacts from
 * apps/cnml-web/public/trust-anchors.json:
 *
 *   - apps/cnml-web/public/.well-known/jwks.json
 *   - apps/cnml-web/public/did.json
 *   - apps/cnml-web/public/.well-known/cnml/trust-status.json
 *
 * Deterministic: no timestamps beyond the manifest's published_at, so
 * repeated runs are byte-identical. Run: pnpm gen:trust
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildTrustDiscovery,
  type TrustAnchorManifest,
} from "../packages/cnml-crypto/src/trust-discovery.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(__dirname, "../apps/cnml-web/public");
const manifest = JSON.parse(
  readFileSync(join(PUBLIC, "trust-anchors.json"), "utf8"),
) as TrustAnchorManifest;

const { jwks, did, trustStatus } = await buildTrustDiscovery(manifest);

mkdirSync(join(PUBLIC, ".well-known/cnml"), { recursive: true });
writeFileSync(
  join(PUBLIC, ".well-known/jwks.json"),
  `${JSON.stringify(jwks, null, 2)}\n`,
);
writeFileSync(join(PUBLIC, "did.json"), `${JSON.stringify(did, null, 2)}\n`);
writeFileSync(
  join(PUBLIC, ".well-known/cnml/trust-status.json"),
  `${JSON.stringify(trustStatus, null, 2)}\n`,
);

console.log("wrote jwks.json, did.json and trust-status.json");
