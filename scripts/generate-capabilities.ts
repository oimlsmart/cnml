/**
 * Generate the published CNML capability artifacts from the single
 * algorithm registry (packages/cnml-crypto/src/algorithms.ts):
 *
 *   - apps/cnml-web/public/.well-known/cnml/algorithms.json
 *   - apps/cnml-web/public/.well-known/cnml/capabilities.json
 *   - apps/cnml-web/public/.well-known/cnml/cbom.json
 *
 * Deterministic: no timestamps, so repeated runs are byte-identical.
 * Run: pnpm gen:capabilities
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_ALGORITHM_REGISTRY } from "../packages/cnml-crypto/src/algorithms.ts";
import {
  capabilityReport,
  buildCBOM,
} from "../packages/cnml-crypto/src/capabilities.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const WELL_KNOWN = join(__dirname, "../apps/cnml-web/public/.well-known/cnml");

mkdirSync(WELL_KNOWN, { recursive: true });
writeFileSync(
  join(WELL_KNOWN, "algorithms.json"),
  `${JSON.stringify(DEFAULT_ALGORITHM_REGISTRY, null, 2)}\n`,
);
writeFileSync(
  join(WELL_KNOWN, "capabilities.json"),
  `${JSON.stringify(capabilityReport(), null, 2)}\n`,
);
writeFileSync(
  join(WELL_KNOWN, "cbom.json"),
  `${JSON.stringify(await buildCBOM(), null, 2)}\n`,
);

console.log("wrote algorithms.json, capabilities.json and cbom.json");
