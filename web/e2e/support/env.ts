// The three builds and servers the global setup started, and what the tests read from a build.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export type Variant = 'sample' | 'filled'

function required(name: string): string {
  const value = process.env[name]
  if (value === undefined || value === '')
    throw new Error(`${name} is not set: run the tests through playwright.config.ts`)
  return value
}

/** `markoff` is the sample with one value changed: `identity.mark` is false (cr-11-T97). */
export function baseUrl(variant: Variant | 'markoff'): string {
  return required(`E2E_${variant.toUpperCase()}`)
}

export function outDir(variant: Variant): string {
  return required(`E2E_${variant.toUpperCase()}_DIR`)
}

export interface ManifestView {
  publicDir: string
  styleHashes: string[]
  scriptHashes: string[]
  assets: Record<string, string>
  /** (cr-11-T118) The files `/` is answered with, by language. */
  homes: Record<string, string>
}

const strings = (v: unknown): string[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'string') ? v : []

/** The fields of OUT_DIR/manifest.json the tests and the test server use, checked. */
export function readManifest(dir: string): ManifestView {
  const raw: unknown = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
  if (typeof raw !== 'object' || raw === null) throw new Error('manifest.json: not an object')
  const get = (key: string): unknown => Reflect.get(raw, key)
  const csp = get('csp')
  const assets = get('assets')
  const publicDir = get('publicDir')
  if (typeof publicDir !== 'string' || typeof csp !== 'object' || csp === null)
    throw new Error('manifest.json: no publicDir or csp')
  const texts = (value: unknown): Record<string, string> =>
    typeof value === 'object' && value !== null
      ? Object.fromEntries(
          Object.entries(value).filter((e): e is [string, string] => typeof e[1] === 'string'),
        )
      : {}
  return {
    publicDir,
    styleHashes: strings(Reflect.get(csp, 'styleHashes')),
    scriptHashes: strings(Reflect.get(csp, 'scriptHashes')),
    assets: texts(assets),
    homes: texts(get('homes')),
  }
}

/** The address of every gallery page of a build, as written: /_gallery/<id>/, /en/_gallery/<id>/. */
export function galleryPaths(variant: Variant, langs = ['fa', 'en', 'ar', 'tg']): string[] {
  return langs.flatMap((lang) => {
    const path = `${lang === 'fa' ? '' : `/${lang}`}/_gallery/`
    return readdirSync(join(outDir(variant), 'public', path), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => `${path}${d.name}/`)
  })
}
