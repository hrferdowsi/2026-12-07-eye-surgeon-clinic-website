// cr-7: `@clinic/shared/core` must load in a Cloudflare Worker, so nothing it reaches may import a
// `node:` module or the YAML reader (standards 13f).
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import * as core from '../src/core.js'
import * as main from '../src/index.js'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src')
const IMPORT = /^\s*(?:import|export)\b[^'"]*?from\s+['"]([^'"]+)['"]/gm

function graphOf(entry: string): { files: string[]; external: string[] } {
  const files: string[] = []
  const external = new Set<string>()
  const queue = [join(SRC, entry)]
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (files.includes(file)) continue
    files.push(file)
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(IMPORT)) {
      if (spec?.startsWith('.')) queue.push(join(dirname(file), spec.replace(/\.js$/, '.ts')))
      else if (spec) external.add(spec)
    }
  }
  return { files, external: [...external].sort() }
}

describe('@clinic/shared/core (cr-7)', () => {
  it('reaches no node: module and no YAML reader', () => {
    const { files, external } = graphOf('core.ts')
    expect(files.length).toBeGreaterThan(5)
    expect(external).toEqual(['zod'])
  })

  it('the main entry still exports the file readers and the release check', () => {
    expect(typeof main.loadConfig).toBe('function')
    expect(typeof main.readBuiltConfig).toBe('function')
    expect(typeof main.releaseProblems).toBe('function')
    expect('loadConfig' in core).toBe(false)
    expect(typeof core.parseConfig).toBe('function')
  })
})
