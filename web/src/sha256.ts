// SHA-256 of a text as hex, in plain JavaScript. The renderer answers at once and loads no `node:`
// module (cr-7-T1), and the browser standard's own digest answers later, so the calendar file's UID
// (openapi.yaml visit.ics) is worked out here. For identifiers only, never for a secret.
const primes = (count: number): number[] => {
  const out: number[] = []
  for (let n = 2; out.length < count; n++) if (out.every((p) => n % p !== 0)) out.push(n)
  return out
}
const fraction = (x: number) => ((x - Math.floor(x)) * 2 ** 32) | 0
const K = primes(64).map((p) => fraction(Math.cbrt(p)))
const START = primes(8).map((p) => fraction(Math.sqrt(p)))
const turn = (x: number, by: number) => (x >>> by) | (x << (32 - by))
const at = (list: readonly number[], i: number) => list[i] ?? 0

export function sha256Hex(text: string): string {
  const bytes = new TextEncoder().encode(text)
  const size = Math.ceil((bytes.length + 9) / 64) * 64
  const data = new Uint8Array(size)
  data.set(bytes)
  data[bytes.length] = 0x80
  const view = new DataView(data.buffer)
  view.setUint32(size - 8, Math.floor((bytes.length * 8) / 2 ** 32))
  view.setUint32(size - 4, (bytes.length * 8) >>> 0)
  let hash = START
  for (let block = 0; block < size; block += 64) {
    const w: number[] = []
    for (let i = 0; i < 64; i++) {
      if (i < 16) {
        w.push(view.getInt32(block + i * 4))
        continue
      }
      const a = at(w, i - 15)
      const b = at(w, i - 2)
      const s0 = turn(a, 7) ^ turn(a, 18) ^ (a >>> 3)
      const s1 = turn(b, 17) ^ turn(b, 19) ^ (b >>> 10)
      w.push((at(w, i - 16) + s0 + at(w, i - 7) + s1) | 0)
    }
    let [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0] = hash
    for (let i = 0; i < 64; i++) {
      const s1 = turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)
      const t1 = (h + s1 + ((e & f) ^ (~e & g)) + at(K, i) + at(w, i)) | 0
      const s0 = turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)
      const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0
      ;[h, g, f, e, d, c, b, a] = [g, f, e, (d + t1) | 0, c, b, a, (t1 + t2) | 0]
    }
    hash = [a, b, c, d, e, f, g, h].map((x, i) => (x + at(hash, i)) | 0)
  }
  return hash.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('')
}
