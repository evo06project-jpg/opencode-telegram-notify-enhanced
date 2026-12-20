/**
 * Build a self-contained plugin entry.
 *
 * The OpenCode host re-imports `index.ts` when the config changes, but keeps
 * the rest of the ESM graph in its module cache: a changed `src2/*.ts` file
 * would otherwise never reach the running plugin (the host even reports
 * `Export named ... not found` for functions added to cached modules).
 *
 * Bundling every module into `index.ts` makes the single file the host
 * re-reads the whole plugin, so a rebuild is a real hot reload.
 *
 * Usage:
 *   node scripts/bundle.mjs
 *
 * Requires esbuild. Resolution order:
 *   1. ESBUILD_PATH env var (file or directory containing esbuild)
 *   2. esbuild installed in node_modules next to this repo
 *   3. fallback to normal module resolution
 */

import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const entry = path.join(root, "src2", "index.ts");
const target = path.join(root, "index.ts");

const candidates = [
  process.env.ESBUILD_PATH,
  path.join(root, "node_modules", "esbuild"),
  path.join(root, "buildtools", "node_modules", "esbuild"),
].filter(Boolean);

async function loadEsbuild() {
  for (const candidate of candidates) {
    try {
      const resolved = fs.existsSync(path.join(candidate, "package.json"))
        ? pathToFileURL(path.join(candidate, "lib", "main.js")).href
        : candidate;
      const mod = await import(resolved);
      if (mod.build) return mod;
    } catch {
      // try the next candidate
    }
  }
  // Last resort: normal resolution (works if esbuild is a dependency).
  const require = createRequire(import.meta.url);
  return require("esbuild");
}

const esbuild = await loadEsbuild();
const revision = new Date().toISOString();

const result = await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  write: false,
  legalComments: "none",
  banner: {
    js: `/**
 * opencode-telegram-notify — generated bundle, do not edit by hand.
 * Source of truth: src2/ (entry src2/index.ts)
 * Rebuild: node scripts/bundle.mjs
 * rev ${revision}
 */`,
  },
});

const code = result.outputFiles?.[0]?.text;
if (!code) throw new Error("esbuild produced no output");
if (!/export\s*\{[^}]*\bas default\b/.test(code)) {
  throw new Error("bundle lost the default export");
}

const temp = `${target}.tmp`;
fs.writeFileSync(temp, code, "utf8");
fs.renameSync(temp, target);
console.log(`bundled ${path.relative(root, entry)} -> ${path.relative(root, target)} (${code.length} bytes)`);
console.log(`rev ${revision}`);
