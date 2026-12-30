// (cr-11-T161) The build compresses a page with Brotli once: the length of its `.br` copy is its
// weight, the same number a second compression would give. The calls are counted here.
import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type * as Zlib from 'node:zlib'
import { brotliCompressSync, constants } from 'node:zlib'
import { PRODUCT_ROOT, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { buildSite, type BuildResult } from '../src/build/build.js'
import { THEATRE } from '../src/images/manifest.js'
import { fixtureContent } from './support/content-fixture.js'

vi.mock('node:zlib', async (original) => {
  const real = await original<typeof Zlib>()
  return { ...real, brotliCompressSync: vi.fn(real.brotliCompressSync) }
})

const tmp = () => mkdtempSync(join(tmpdir(), 'web-once-'))
const outDir = tmp()
let result: BuildResult
/** How often each text was compressed during the build. */
const times = new Map<string, number>()
const fileOf = (path: string) =>
  join(outDir, 'public', path.endsWith('/') ? `${path}index.html` : path)

beforeAll(async () => {
  result = await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
  for (const [data] of vi.mocked(brotliCompressSync).mock.calls) {
    const text = Buffer.isBuffer(data) ? data.toString('utf8') : ''
    times.set(text, (times.get(text) ?? 0) + 1)
  }
}, 300_000)

describe('cr-11-T161: each page is compressed once', () => {
  it('every page with a weight went through Brotli one time', () => {
    const paths = result.weights.map((w) => w.path)
    expect(paths.length).toBeGreaterThan(50)
    const counted = paths.map((p) => [p, times.get(readFileSync(fileOf(p), 'utf8'))])
    expect(counted.filter(([, n]) => n !== 1)).toEqual([])
  })
  it('no page is compressed twice, those of the switched-off states included', () => {
    const pages = [...times].filter(([text]) => /^<!doctype html>/i.test(text))
    // the companion: the counter does see pages
    expect(pages.length).toBeGreaterThan(50)
    expect(pages.filter(([, n]) => n > 1)).toHaveLength(0)
  })
  it('the weight is the copy’s length and the number a compression of its own gives', () => {
    for (const w of result.weights) {
      const html = readFileSync(fileOf(w.path))
      expect(statSync(`${fileOf(w.path)}.br`).size, w.path).toBe(w.html)
      const again = brotliCompressSync(html, {
        params: {
          [constants.BROTLI_PARAM_QUALITY]: 11,
          [constants.BROTLI_PARAM_SIZE_HINT]: html.length,
        },
      })
      expect(again.length, w.path).toBe(w.html)
    }
  })
})
