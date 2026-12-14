// (cr-4-T2, MK-21) The doctor's Latin name is "Ferdousi" everywhere in the built site. This is
// `grep -ril ferdowsi $OUT_DIR` after the build, run as a test: the repository's configuration and
// content (what `npm run build` builds) and the `filled` configuration (every optional value set),
// every file name and every file's bytes under OUT_DIR, case-insensitive.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { PRODUCT_ROOT, SAMPLE_CONFIG_PATH, writeConfig } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-name-'))

/** The old spelling, written in pieces so that this file is not itself a hit of the search. */
const OLD = new RegExp(['ferd', 'owsi'].join(''), 'i')

/** Every file under `dir`, relative to it. */
function files(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(dir, join(e.parentPath, e.name)))
}

/** The relative paths whose name or text holds the old spelling (latin1 reads any byte). */
function hits(dir: string): string[] {
  return files(dir).filter(
    (path) => OLD.test(path) || OLD.test(readFileSync(join(dir, path)).toString('latin1')),
  )
}

describe('MK-21: no old spelling of the Latin name in the build output', () => {
  it.each([
    ['the repository configuration', () => SAMPLE_CONFIG_PATH],
    ['the filled configuration', () => writeConfig(tmp(), 'filled')],
  ])(
    '%s: no file name and no file under OUT_DIR holds it',
    async (_, config) => {
      const outDir = tmp()
      await buildSite({ productRoot: PRODUCT_ROOT, configPath: config(), outDir })
      const all = files(outDir)
      expect(all.length).toBeGreaterThan(100)
      expect(all.some((p) => p.endsWith('index.html'))).toBe(true)
      expect(hits(outDir)).toEqual([])
    },
    180_000,
  )

  it("the search finds the old spelling in a nested file name and in a file's text", () => {
    const dir = tmp()
    mkdirSync(join(dir, 'public', 'en'), { recursive: true })
    writeFileSync(join(dir, 'public', 'en', 'index.html'), `<p>Dr ${['FERD', 'OWSI'].join('')}</p>`)
    writeFileSync(join(dir, 'public', `share-${['ferd', 'owsi'].join('')}.png`), '')
    writeFileSync(join(dir, 'public', 'clean.txt'), 'Ferdousi')
    expect(hits(dir).sort()).toEqual([
      join('public', 'en', 'index.html'),
      join('public', `share-${['ferd', 'owsi'].join('')}.png`),
    ])
  })
})
