import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const jsonFiles = [
  "package.json",
  "apps/server/package.json",
  "apps/mobile-pwa/package.json",
  "apps/mobile-pwa/manifest.webmanifest",
  "packages/shared/package.json"
];

for (const file of jsonFiles) {
  JSON.parse(readFileSync(file, "utf8"));
}

console.log("SecondBrain project checks passed.");
