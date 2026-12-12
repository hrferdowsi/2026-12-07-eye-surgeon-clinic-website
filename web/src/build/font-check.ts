// (cr-2-T6, BA-12, DS-8; standards 13b "Fonts") The build check that every character of an
// Arabic or Tajik page's text is drawn by a font file its stylesheet assigns to that page.
// Reads the character map (cmap formats 4 and 12) straight from the served WOFF2 files: the
// table directory, then the Brotli stream, where cmap is never transformed (WOFF2 section 5).
// Build time only; no dependency beyond node:zlib.
import { brotliDecompressSync } from 'node:zlib'

/** The code points a WOFF2 font maps to a glyph. */
export function woff2Cmap(bytes: Uint8Array): Set<number> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint32(0) !== 0x774f4632) throw new Error('font: not a WOFF2 file')
  const numTables = view.getUint16(12)
  const compressedSize = view.getUint32(20)
  let at = 48
  const base128 = (): number => {
    let n = 0
    for (let i = 0; i < 5; i++) {
      const b = view.getUint8(at++)
      n = n * 128 + (b & 0x7f)
      if ((b & 0x80) === 0) return n
    }
    throw new Error('font: bad UIntBase128')
  }
  let offset = 0
  let cmap: { offset: number; length: number } | null = null
  for (let i = 0; i < numTables; i++) {
    const flags = view.getUint8(at++)
    const index = flags & 0x3f
    const version = flags >> 6
    let tag = KNOWN[index] ?? ''
    if (index === 63) {
      tag = String.fromCharCode(...bytes.subarray(at, at + 4))
      at += 4
    }
    const origLength = base128()
    const glyfOrLoca = tag === 'glyf' || tag === 'loca'
    const transformed = glyfOrLoca ? version !== 3 : version !== 0
    const length = transformed ? base128() : origLength
    if (tag === 'cmap') cmap = { offset, length }
    offset += length
  }
  if (cmap === null) throw new Error('font: no cmap table')
  const stream = brotliDecompressSync(bytes.subarray(at, at + compressedSize))
  return cmapCodes(new DataView(stream.buffer, stream.byteOffset + cmap.offset, cmap.length))
}

/** The table tags WOFF2 knows by index; only cmap, glyf and loca matter here. */
const KNOWN: Record<number, string> = { 0: 'cmap', 10: 'glyf', 11: 'loca' }

function cmapCodes(d: DataView): Set<number> {
  const out = new Set<number>()
  const n = d.getUint16(2)
  for (let i = 0; i < n; i++) {
    const sub = d.getUint32(4 + i * 8 + 4)
    const format = d.getUint16(sub)
    if (format === 4) {
      const segs = d.getUint16(sub + 6) / 2
      const ends = sub + 14
      const starts = ends + segs * 2 + 2
      const deltas = starts + segs * 2
      const ranges = deltas + segs * 2
      for (let s = 0; s < segs; s++) {
        const start = d.getUint16(starts + s * 2)
        const end = d.getUint16(ends + s * 2)
        const delta = d.getInt16(deltas + s * 2)
        const range = d.getUint16(ranges + s * 2)
        for (let c = start; c <= end && c !== 0xffff; c++) {
          const g =
            range === 0
              ? (c + delta) & 0xffff
              : d.getUint16(ranges + s * 2 + range + (c - start) * 2)
          if (g !== 0) out.add(c)
        }
      }
    } else if (format === 12) {
      const groups = d.getUint32(sub + 12)
      for (let g = 0; g < groups; g++) {
        const at = sub + 16 + g * 12
        const start = d.getUint32(at)
        const end = d.getUint32(at + 4)
        const glyph = d.getUint32(at + 8)
        for (let c = start; c <= end; c++) if (glyph + (c - start) !== 0) out.add(c)
      }
    }
  }
  return out
}

const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
])
const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

/** The text a page draws in its own font: the body's text outside `script` and `style`, outside
 *  any element whose `lang` differs from the page's (the switch's other names, a Persian address)
 *  and outside elements set in the system font (class `sys`). */
export function drawnText(html: string, lang: string): string {
  const body = html.slice(html.indexOf('<body'))
  const stack: boolean[] = [false]
  let out = ''
  const re = /<(\/?)([a-zA-Z][\w-]*)([^>]*)>|([^<]+)/g
  for (let m = re.exec(body); m !== null; m = re.exec(body)) {
    const skipping = stack[stack.length - 1] ?? false
    const [, close, tag = '', attrs = '', text] = m
    if (text !== undefined) {
      if (!skipping)
        out += text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (e, n: string) =>
          n.startsWith('#x') || n.startsWith('#X')
            ? String.fromCodePoint(parseInt(n.slice(2), 16))
            : n.startsWith('#')
              ? String.fromCodePoint(Number(n.slice(1)))
              : (ENTITIES[n] ?? e),
        )
      continue
    }
    const name = tag.toLowerCase()
    if (close === '/') {
      stack.pop()
      continue
    }
    if (VOID.has(name) || attrs.endsWith('/')) continue
    const other = /\slang="([^"]*)"/.exec(attrs)
    const sys = /\sclass="(?:[^"]*\s)?sys(?:\s[^"]*)?"/.test(attrs)
    stack.push(
      skipping ||
        name === 'script' ||
        name === 'style' ||
        sys ||
        (other !== null && other[1] !== lang),
    )
  }
  return out
}

/** The characters of `text` that no font in `fonts` draws (spaces and format characters such
 *  as the left-to-right mark are not drawn and are left out), each once. */
export function missingGlyphs(text: string, fonts: readonly Set<number>[]): string[] {
  const missing = new Set<string>()
  for (const ch of text) {
    if (/[\s\p{Cf}]/u.test(ch)) continue
    const code = ch.codePointAt(0) ?? 0
    if (!fonts.some((f) => f.has(code))) missing.add(ch)
  }
  return [...missing]
}
