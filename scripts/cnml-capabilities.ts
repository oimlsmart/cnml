/**
 * CLI companion to the registry-generated capability artifacts.
 *
 * Prints the deterministic machine-readable capability report as JSON,
 * or the CycloneDX 1.6 CBOM with --cbom. Identical registry input
 * produces byte-identical output.
 *
 * Run: pnpm capabilities
 *      pnpm capabilities -- --cbom
 */

import { capabilityReport, buildCBOM } from "../packages/cnml-crypto/src/capabilities.ts";

const args = process.argv.slice(2).filter((arg) => arg !== "--");

if (args.includes("--help") || args.includes("-h")) {
  console.log("usage: cnml-capabilities [--cbom]");
  process.exit(0);
}

const unknown = args.filter((arg) => arg !== "--cbom");
if (unknown.length > 0) {
  console.error(`unknown argument(s): ${unknown.join(" ")}`);
  console.error("usage: cnml-capabilities [--cbom]");
  process.exit(2);
}

if (args.includes("--cbom")) {
  console.log(JSON.stringify(await buildCBOM(), null, 2));
} else {
  console.log(JSON.stringify(capabilityReport(), null, 2));
}
