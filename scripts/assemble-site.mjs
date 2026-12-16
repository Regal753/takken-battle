import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import integrity from "./release-integrity.cjs";

const root = integrity.ROOT;
const destination = resolve(root, "_site");
const releaseFiles = [...integrity.collectReleaseAssetPaths(), "release-integrity.json"];
rmSync(destination, { recursive: true, force: true });
mkdirSync(destination, { recursive: true });
for (const localPath of releaseFiles) {
  const source = resolve(root, localPath);
  const target = resolve(destination, localPath);
  mkdirSync(dirname(target), { recursive: true });
  cpSync(source, target);
}
writeFileSync(resolve(destination, ".nojekyll"), "");
for (const required of ["index.html", "service-worker.js", "manifest.webmanifest", "release-integrity.json", "rules/index.html", "sitemap.xml"]) {
  assert.ok(existsSync(resolve(destination, required)), `assembled site missing ${required}`);
}
console.log(`assemble-site: OK (${releaseFiles.length} release files)`);
