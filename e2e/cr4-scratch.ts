// Helpers for the cr-4 specs (cr-4-T16, third round): the configuration the product ships, read as data, and a
// scratch copy of the site built from an edited configuration (the "test configuration" of BA-25 and BA-35).
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import { parse, stringify } from 'yaml'
import { must } from './cr2-support.js'
import type { CLang } from './cr3-support.js'

export const ROOT = fileURLToPath(new URL('../', import.meta.url))
export type Tree = Record<string, unknown>

/** The configuration file the product ships, as a tree. */
export function shippedConfig(): Tree {
  return parse(readFileSync(join(ROOT, 'config', 'site.yaml'), 'utf8')) as Tree
}

/** Walks `a.b.c` down a tree. */
export function at(tree: unknown, path: string): unknown {
  let node: unknown = tree
  for (const key of path.split('.')) {
    if (typeof node !== 'object' || node === null || !(key in node))
      throw new Error(`the configuration has no ${path}`)
    node = (node as Tree)[key]
  }
  return node
}

/** A fact's value (`{ value, class, ... }` entries). */
export const fact = (path: string): unknown => at(shippedConfig(), `${path}.value`)

/** A fact written in each language. */
export function text(path: string, lang: CLang): string {
  const v = fact(path) as Record<string, string>
  return must(v[lang], `${path} in ${lang}`)
}

/** The doctor's name in a language, as configured. */
export const doctorName = (lang: CLang) => text('doctor.name', lang)

/** The site's address, as configured (`site.url`), without a trailing slash. */
export const siteUrl = () => String(fact('site.url')).replace(/\/$/, '')

export interface ScratchSite {
  base: string
  out: string
  /** The scratch database file (read it with node:sqlite to see what the server stored). */
  db: string
  stop: () => Promise<void>
}

/**
 * Builds the site from the shipped configuration after `edit` changed it, into a scratch folder, and serves it on
 * E2E_PORT plus `offset` (the service-worker test uses plus 1). The scratch folder is removed by `stop`.
 */
export async function startScratchSite(
  edit: (tree: Tree) => void,
  offset: number,
): Promise<ScratchSite> {
  const scratch = mkdtempSync(join(tmpdir(), 'clinic-e2e-cfg-'))
  const tree = shippedConfig()
  edit(tree)
  const configPath = join(scratch, 'site.yaml')
  writeFileSync(configPath, stringify(tree))
  const out = join(scratch, 'out')
  execFileSync('node', ['web/dist/build/cli.js'], {
    cwd: ROOT,
    env: { ...process.env, SITE_CONFIG: configPath, OUT_DIR: out },
    stdio: 'pipe',
  })
  const port = String(Number(process.env.E2E_PORT ?? '4120') + offset)
  const base = `http://127.0.0.1:${port}`
  const db = join(scratch, 'clinic.db')
  const child: ChildProcess = spawn('node', ['backend/dist/main.js'], {
    cwd: ROOT,
    stdio: 'ignore',
    env: {
      ...process.env,
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: port,
      OUT_DIR: out,
      DATABASE_PATH: db,
      BACKUP_DIR: join(scratch, 'backups'),
      FAKE_NOW: '2026-12-12T08:00:00+03:30',
      LOG_LEVEL: 'warn',
    },
  })
  const stop = async () => {
    child.kill('SIGTERM')
    await new Promise((r) => setTimeout(r, 300))
    rmSync(scratch, { recursive: true, force: true })
  }
  try {
    await expect
      .poll(
        async () =>
          fetch(`${base}/healthz`)
            .then((r) => r.status)
            .catch(() => 0),
        { timeout: 60_000 },
      )
      .toBe(200)
  } catch (error) {
    await stop()
    throw error
  }
  return { base, out, db, stop }
}
