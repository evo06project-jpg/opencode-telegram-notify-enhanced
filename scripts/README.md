# Building the plugin bundle

`index.ts` in the repository root is a **generated bundle**, not a source file.
The TypeScript sources live in `src2/`.

## Why a bundle?

OpenCode re-reads `index.ts` when the configuration changes, but other modules
in the ESM graph can stay in the host's module cache. Bundling all local modules
into one file makes the host load the complete updated plugin on a rebuild, and
avoids stale-module errors for newly added exports.

## Rebuild

Install development dependencies once (only `esbuild` is required):

```bash
npm install
npm run bundle
```

Alternatively, call the script directly:

```bash
node scripts/bundle.mjs
```

`scripts/bundle.mjs` resolves `esbuild` from:

1. `ESBUILD_PATH` (file or directory containing `esbuild`)
2. `node_modules/esbuild` in this repository
3. normal Node module resolution

The generated file includes the UTC build timestamp in its banner under `rev`.

## Notes

- Do not edit `index.ts` by hand — edit `src2/` and rebuild.
- The plugin itself has zero runtime dependencies; `esbuild` is only a build tool.
- If OpenCode does not pick up a rebuilt plugin immediately, restart the host or
  toggle any harmless option in its config to trigger a plugin reload.
