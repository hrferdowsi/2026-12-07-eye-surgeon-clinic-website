import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// A memo of encoded files (cr-5 cycle 2; cr-11-T6 for the trimmed fonts too). The encoders are deterministic, so the same source
// bytes, framing, width, format, settings and sharp build give the same bytes; a repeated build
// (the tests run about thirty) reads them back instead of encoding again. It lives in memory and
// on disk outside OUT_DIR, under node_modules/.cache (never committed), and each disk file is
// written to a temporary name and renamed, so parallel test workers never read half a file.
// CLINIC_IMAGE_CACHE=off turns the disk copy off; a path there moves it.

/** Raise when the encoding below changes in a way the key does not capture. */
export const MEMO_VERSION = 1
const memory = new Map<string, Promise<Buffer>>()

/** How many files were encoded, and how many came from the memo; read by the tests. */
export const memoStats = { encoded: 0, memoryHits: 0, diskHits: 0 }

/** Forgets the in-memory copies (the disk copies stay); for the tests. */
export function clearImageMemo(): void {
  memory.clear()
}

export function memoDir(productRoot: string): string | null {
  const setting = process.env.CLINIC_IMAGE_CACHE
  if (setting === 'off') return null
  if (setting !== undefined && setting !== '') return setting
  return join(productRoot, 'node_modules', '.cache', 'clinic-images')
}

function readDisk(file: string): Buffer | null {
  try {
    return readFileSync(file)
  } catch {
    return null
  }
}

function writeDisk(dir: string, file: string, bytes: Buffer): void {
  try {
    mkdirSync(dir, { recursive: true })
    const temp = `${file}.${String(process.pid)}.${randomBytes(6).toString('hex')}.tmp`
    writeFileSync(temp, bytes)
    renameSync(temp, file)
  } catch {
    // A read-only or full disk only costs the next build an encode.
  }
}

export function memoised(
  key: string,
  dir: string | null,
  make: () => Promise<Buffer>,
): Promise<Buffer> {
  const held = memory.get(key)
  if (held !== undefined) {
    memoStats.memoryHits += 1
    return held
  }
  const file = dir === null ? null : join(dir, `${key}.bin`)
  const found = file === null ? null : readDisk(file)
  let pending: Promise<Buffer>
  if (found !== null) {
    memoStats.diskHits += 1
    pending = Promise.resolve(found)
  } else {
    pending = make().then((bytes) => {
      memoStats.encoded += 1
      if (dir !== null && file !== null) writeDisk(dir, file, bytes)
      return bytes
    })
  }
  memory.set(key, pending)
  pending.catch(() => memory.delete(key))
  return pending
}
