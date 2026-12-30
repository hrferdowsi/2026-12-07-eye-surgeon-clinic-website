// Files under OUT_DIR/public: fingerprinted assets (immutable, architecture section 8) and pages,
// each text file with Brotli and gzip copies beside it (architecture section 3.2).
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'

const TEXT = new Set(['.html', '.js', '.css', '.txt', '.xml', '.json', '.svg'])

export function sha256Base64(text: string | Buffer): string {
  return createHash('sha256').update(text).digest('base64')
}

/** The weight of what is not written with a copy beside it: a script, a page of a switched-off
 *  state. A page's own weight comes from `writePage`. */
export function brotliSize(data: string | Buffer): number {
  return brotli(Buffer.from(data)).length
}

function brotli(data: Buffer): Buffer {
  return brotliCompressSync(data, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: 11,
      [constants.BROTLI_PARAM_SIZE_HINT]: data.length,
    },
  })
}

/** Where fingerprinted files are served (immutable; the service worker serves them cache-first). */
export const ASSET_PREFIX = '/assets/'

export class PublicDir {
  /** Logical name to served path, for the manifest. */
  readonly assets: Record<string, string> = {}
  readonly sizes = new Map<string, number>()

  constructor(private readonly root: string) {}

  /** Writes a file at a served path ("/en/index.html"), with compressed copies if it is text, and
   *  returns the length of its Brotli copy; null without one.
   *  (cr-11-T122) `copies` false: the pages of the switched-off states, which only the Worker serves,
   *  whose files the edge compresses (tools/assetsignore.mjs leaves the copies out). */
  write(servedPath: string, data: string | Buffer, copies = true): number | null {
    const bytes = Buffer.from(data)
    const file = join(this.root, servedPath)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, bytes)
    this.sizes.set(servedPath, bytes.length)
    if (!copies || !TEXT.has(extname(servedPath))) return null
    const compressed = brotli(bytes)
    writeFileSync(`${file}.br`, compressed)
    writeFileSync(`${file}.gz`, gzipSync(bytes, { level: 9 }))
    return compressed.length
  }

  /** (cr-11-T161) Writes a page and returns its weight: the length of the Brotli copy just written.
   *  A page is compressed once, which is most of what a build does. */
  writePage(servedPath: string, html: string): number {
    const weight = this.write(servedPath, html)
    if (weight === null) throw new Error(`not a page: ${servedPath}`)
    return weight
  }

  /** Writes a fingerprinted asset ("forms.js" -> "/assets/forms.3f9a1c2e.js") and returns its path. */
  emit = (logicalName: string, data: string | Buffer): string => {
    const ext = extname(logicalName)
    const base = logicalName.slice(0, logicalName.length - ext.length)
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 10)
    const served = `${ASSET_PREFIX}${base}.${hash}${ext}`
    this.write(served, data)
    this.assets[logicalName] = served
    return served
  }

  served(logicalName: string): string {
    const path = this.assets[logicalName]
    if (path === undefined) throw new Error(`asset not emitted: ${logicalName}`)
    return path
  }
}
