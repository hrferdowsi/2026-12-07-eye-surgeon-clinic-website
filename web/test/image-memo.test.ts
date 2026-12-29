// cr-5 cycle 2: the image pipeline's memo. A second processImage of the same entry gives the same
// bytes and file names without encoding again, from memory and from the disk copy; a change of
// encoder setting is a different key and encodes.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PRODUCT_ROOT } from '@clinic/shared/fixtures'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PublicDir } from '../src/build/assets.js'
import { PORTRAIT, type ImageEntry } from '../src/images/manifest.js'
import { clearImageMemo, memoStats } from '../src/build/memo.js'
import { processImage, type ImageSet } from '../src/images/pipeline.js'

// Small widths keep the encodes cheap; the source and settings are the portrait's.
const ENTRY: ImageEntry = {
  ...PORTRAIT,
  name: 'memo',
  widths: [48, 96],
  fallbackWidth: 96,
  limit: { format: 'avif', width: 96, bytes: 1_000_000 },
}

const saved = process.env.CLINIC_IMAGE_CACHE
let cache: string

beforeAll(() => {
  cache = mkdtempSync(join(tmpdir(), 'web-image-memo-'))
  process.env.CLINIC_IMAGE_CACHE = cache
  clearImageMemo()
})

afterAll(() => {
  if (saved === undefined) delete process.env.CLINIC_IMAGE_CACHE
  else process.env.CLINIC_IMAGE_CACHE = saved
  clearImageMemo()
})

async function run(entry: ImageEntry): Promise<{ set: ImageSet; bytes: Buffer[] }> {
  const dir = mkdtempSync(join(tmpdir(), 'web-image-memo-out-'))
  const out = new PublicDir(dir)
  const set = await processImage(entry, PRODUCT_ROOT, out.emit)
  return { set, bytes: set.files.map((f) => readFileSync(join(dir, f.path))) }
}

describe('the image memo', () => {
  it('encodes once, then returns identical bytes and file names from memory and from disk', async () => {
    const start = { ...memoStats }
    const first = await run(ENTRY)
    expect(memoStats.encoded - start.encoded).toBe(6)
    expect(readdirSync(cache).filter((f) => f.endsWith('.bin'))).toHaveLength(6)
    expect(readdirSync(cache).filter((f) => f.endsWith('.tmp'))).toEqual([])

    const fromMemory = await run(ENTRY)
    expect(memoStats.encoded - start.encoded).toBe(6)
    expect(memoStats.memoryHits - start.memoryHits).toBe(6)
    expect(fromMemory.set).toEqual(first.set)
    expect(fromMemory.bytes).toEqual(first.bytes)

    clearImageMemo()
    const fromDisk = await run(ENTRY)
    expect(memoStats.encoded - start.encoded).toBe(6)
    expect(memoStats.diskHits - start.diskHits).toBe(6)
    expect(fromDisk.set).toEqual(first.set)
    expect(fromDisk.bytes).toEqual(first.bytes)
  })

  it('encodes again when an encoder setting changes', async () => {
    const before = memoStats.encoded
    const changed = await run({
      ...ENTRY,
      encoders: { ...ENTRY.encoders, avif: { quality: 30, effort: 6 } },
    })
    expect(memoStats.encoded - before).toBe(2)
    expect(changed.set.files.filter((f) => f.format === 'avif')).toHaveLength(2)
  })

  it('does not change the bytes: an unmemoised encode gives the same files', async () => {
    const memo = await run(ENTRY)
    process.env.CLINIC_IMAGE_CACHE = 'off'
    clearImageMemo()
    const before = memoStats.encoded
    const fresh = await run(ENTRY)
    process.env.CLINIC_IMAGE_CACHE = cache
    expect(memoStats.encoded - before).toBe(6)
    expect(fresh.set).toEqual(memo.set)
    expect(fresh.bytes).toEqual(memo.bytes)
  })
})
