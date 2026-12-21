#!/usr/bin/env node
// Writes out/public/.assetsignore for Workers static assets (cr-7, plan section 1): the
// precompressed copies (.br, .gz) and source maps are for the Node server and must not be
// uploaded, because Cloudflare compresses at the edge. Usage: node tools/assetsignore.mjs [dir]
// Run after the build, as the last step of `npm run build`. Without a directory it uses
// $OUT_DIR/public, resolved like the build does (relative to the product root, default `out`).
import { existsSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ASSETSIGNORE = '*.br\n*.gz\n*.map\n'

/** Writes the file into `dir` and returns its path. Throws when `dir` is not a directory. */
export function writeAssetsIgnore(dir) {
  if (!existsSync(dir) || !statSync(dir).isDirectory())
    throw new Error(`assetsignore: ${dir} is not a directory; run the build first`)
  const path = join(dir, '.assetsignore')
  writeFileSync(path, ASSETSIGNORE)
  return path
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..')
  const outDir =
    process.env.OUT_DIR === undefined || process.env.OUT_DIR === '' ? 'out' : process.env.OUT_DIR
  const target = process.argv[2] ?? join(isAbsolute(outDir) ? outDir : join(root, outDir), 'public')
  try {
    process.stdout.write(`${writeAssetsIgnore(resolve(target))}\n`)
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exit(1)
  }
}
