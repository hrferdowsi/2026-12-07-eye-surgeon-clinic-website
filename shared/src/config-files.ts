// Reading and writing config/site.yaml and its built copy on disk (Node only: the build, the Node
// server and the commands). The schema and `parseConfig` are in config.ts, which loads no `node:`
// module, so a Cloudflare Worker can use them through `@clinic/shared/core` (cr-7).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { BUILT_CONFIG_FILE, parseConfig, type SiteConfig } from './config.js'

function readTree(path: string): unknown {
  return parse(readFileSync(path, 'utf8'))
}

/** Reads and validates the YAML file at `path` (the build; `SITE_CONFIG`). */
export function loadConfig(path: string): SiteConfig {
  return parseConfig(readTree(path), path)
}

/** The build: validates the YAML at `path` and writes its tree to `OUT_DIR/site.config.json`. */
export function writeBuiltConfig(path: string, outDir: string): SiteConfig {
  const tree = readTree(path)
  const config = parseConfig(tree, path)
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, BUILT_CONFIG_FILE), JSON.stringify(tree))
  return config
}

export function readBuiltConfig(outDir: string): SiteConfig {
  const path = join(outDir, BUILT_CONFIG_FILE)
  return parseConfig(JSON.parse(readFileSync(path, 'utf8')), path)
}
