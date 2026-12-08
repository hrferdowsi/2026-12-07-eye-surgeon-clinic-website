// One glyph of a TrueType font as an SVG path (the tab icon, design-spec standing decision 7: the
// letter «ف» in Vazirmatn ExtraBold). A favicon cannot load a web font, so the letter is drawn
// as its outline. Reads cmap format 4, head, loca and glyf; simple and composite glyphs
// (components placed by x/y offsets, as Arabic letters with dots are built). Build time only.

interface Font {
  data: DataView
  tables: Map<string, number>
  unitsPerEm: number
  longLoca: boolean
}

function open(bytes: Uint8Array): Font {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tables = new Map<string, number>()
  const count = data.getUint16(4)
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16
    const tag = String.fromCharCode(...bytes.subarray(at, at + 4))
    tables.set(tag, data.getUint32(at + 8))
  }
  const head = table({ data, tables } as Font, 'head')
  return {
    data,
    tables,
    unitsPerEm: data.getUint16(head + 18),
    longLoca: data.getInt16(head + 50) === 1,
  }
}

function table(font: Pick<Font, 'tables'>, tag: string): number {
  const at = font.tables.get(tag)
  if (at === undefined) throw new Error(`font: no ${tag} table`)
  return at
}

function glyphIndex(font: Font, code: number): number {
  const { data } = font
  const cmap = table(font, 'cmap')
  const n = data.getUint16(cmap + 2)
  for (let i = 0; i < n; i++) {
    const sub = cmap + data.getUint32(cmap + 4 + i * 8 + 4)
    if (data.getUint16(sub) !== 4) continue
    const segs = data.getUint16(sub + 6) / 2
    const ends = sub + 14
    const starts = ends + segs * 2 + 2
    const deltas = starts + segs * 2
    const ranges = deltas + segs * 2
    for (let s = 0; s < segs; s++) {
      if (code > data.getUint16(ends + s * 2)) continue
      const start = data.getUint16(starts + s * 2)
      if (code < start) return 0
      const delta = data.getInt16(deltas + s * 2)
      const range = data.getUint16(ranges + s * 2)
      if (range === 0) return (code + delta) & 0xffff
      const g = data.getUint16(ranges + s * 2 + range + (code - start) * 2)
      return g === 0 ? 0 : (g + delta) & 0xffff
    }
  }
  return 0
}

type Point = { x: number; y: number; on: boolean }

function glyphAt(font: Font, index: number): number | null {
  const { data } = font
  const loca = table(font, 'loca')
  const offset = (i: number) =>
    font.longLoca ? data.getUint32(loca + i * 4) : data.getUint16(loca + i * 2) * 2
  const start = offset(index)
  return offset(index + 1) === start ? null : table(font, 'glyf') + start
}

/** The contours of glyph `index`, each a closed list of on- and off-curve points. */
function contours(font: Font, index: number, dx = 0, dy = 0): Point[][] {
  const { data } = font
  const at = glyphAt(font, index)
  if (at === null) return []
  const n = data.getInt16(at)
  if (n < 0) {
    const out: Point[][] = []
    let p = at + 10
    for (;;) {
      const flags = data.getUint16(p)
      const glyph = data.getUint16(p + 2)
      p += 4
      const words = (flags & 1) !== 0
      const x = words ? data.getInt16(p) : data.getInt8(p)
      const y = words ? data.getInt16(p + 2) : data.getInt8(p + 1)
      p += words ? 4 : 2
      if ((flags & 2) === 0) throw new Error('font: point-matched components are not handled')
      if ((flags & 0xc8) !== 0) throw new Error('font: scaled components are not handled')
      out.push(...contours(font, glyph, dx + x, dy + y))
      if ((flags & 0x20) === 0) break
    }
    return out
  }
  const ends: number[] = []
  for (let i = 0; i < n; i++) ends.push(data.getUint16(at + 10 + i * 2))
  const total = (ends.at(-1) ?? -1) + 1
  let p = at + 10 + n * 2
  p += 2 + data.getUint16(p)
  const flags: number[] = []
  while (flags.length < total) {
    const f = data.getUint8(p++)
    flags.push(f)
    if ((f & 8) !== 0) {
      const repeat = data.getUint8(p++)
      for (let r = 0; r < repeat; r++) flags.push(f)
    }
  }
  const coords = (short: number, same: number): number[] => {
    const out: number[] = []
    let v = 0
    for (const f of flags) {
      if ((f & short) !== 0) {
        const d = data.getUint8(p++)
        v += (f & same) !== 0 ? d : -d
      } else if ((f & same) === 0) {
        v += data.getInt16(p)
        p += 2
      }
      out.push(v)
    }
    return out
  }
  const xs = coords(2, 16)
  const ys = coords(4, 32)
  const out: Point[][] = []
  let from = 0
  for (const end of ends) {
    const c: Point[] = []
    for (let i = from; i <= end; i++)
      c.push({ x: (xs[i] ?? 0) + dx, y: (ys[i] ?? 0) + dy, on: ((flags[i] ?? 0) & 1) !== 0 })
    out.push(c)
    from = end + 1
  }
  return out
}

const r = (n: number) => String(Math.round(n * 10) / 10)

/** The glyph for `char` as path data in font units, y downwards from the ascender line given;
 *  with its ink box, so a caller can centre it. */
export function glyphPath(
  bytes: Uint8Array,
  char: string,
): { d: string; box: { x0: number; y0: number; x1: number; y1: number }; unitsPerEm: number } {
  const font = open(bytes)
  const index = glyphIndex(font, char.codePointAt(0) ?? 0)
  if (index === 0) throw new Error(`font: no glyph for ${char}`)
  const all = contours(font, index)
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  const parts: string[] = []
  for (const raw of all) {
    const c = raw.map((pt) => ({ ...pt, y: -pt.y }))
    for (const pt of c) {
      box.x0 = Math.min(box.x0, pt.x)
      box.x1 = Math.max(box.x1, pt.x)
      box.y0 = Math.min(box.y0, pt.y)
      box.y1 = Math.max(box.y1, pt.y)
    }
    // Start on an on-curve point (or the midpoint of two off-curve ones).
    const first = c.findIndex((pt) => pt.on)
    const ring =
      first >= 0
        ? [...c.slice(first), ...c.slice(0, first)]
        : [
            {
              x: ((c[0]?.x ?? 0) + (c[1]?.x ?? 0)) / 2,
              y: ((c[0]?.y ?? 0) + (c[1]?.y ?? 0)) / 2,
              on: true,
            },
            ...c,
          ]
    const start = ring[0]
    if (start === undefined) continue
    let d = `M${r(start.x)} ${r(start.y)}`
    for (let i = 1; i <= ring.length; i++) {
      const pt = ring[i % ring.length]
      if (pt === undefined) break
      if (pt.on) {
        if (i < ring.length || pt !== start) d += `L${r(pt.x)} ${r(pt.y)}`
        continue
      }
      const next = ring[(i + 1) % ring.length] ?? start
      const end = next.on ? next : { x: (pt.x + next.x) / 2, y: (pt.y + next.y) / 2 }
      d += `Q${r(pt.x)} ${r(pt.y)} ${r(end.x)} ${r(end.y)}`
      if (next.on) i++
    }
    parts.push(`${d}Z`)
  }
  return { d: parts.join(''), box, unitsPerEm: font.unitsPerEm }
}
