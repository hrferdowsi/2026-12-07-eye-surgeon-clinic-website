// The client subject on the Worker (architecture section 7; standards 11.1, 11.10 and 13f): a
// keyed hash (HMAC-SHA-256, Web Crypto) of the full IPv4 address or the first 64 bits of an IPv6
// address, from CF-Connecting-IP. Outside production only, DEV_CLIENT_HEADER names another header
// (its right-most entry) so the end-to-end suite can give itself an address. The messages match
// backend/src/limits/client.ts.
import { hmac, toBase64Url } from './bytes.js'

const V4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/

/** `::ffff:1.2.3.4` is the IPv4 client 1.2.3.4; a zone index is dropped. */
function unmapped(address: string): string {
  const plain = address.trim().replace(/%.*$/, '')
  const m = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(plain)
  return m?.[1] ?? plain
}

/** The eight 16-bit groups of an IPv6 address, or null when it is not one. */
export function ipv6Groups(address: string): number[] | null {
  let text = address.toLowerCase()
  const v4 = /:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(text)
  if (v4?.[1] !== undefined) {
    if (!V4.test(v4[1])) return null
    const [a = 0, b = 0, c = 0, d = 0] = v4[1].split('.').map(Number)
    text = `${text.slice(0, v4.index + 1)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`
  }
  const halves = text.split('::')
  if (halves.length > 2) return null
  const part = (s: string) => (s === '' ? [] : s.split(':'))
  const left = part(halves[0] ?? '')
  const right = halves.length === 2 ? part(halves[1] ?? '') : []
  if (![...left, ...right].every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null
  const fill = halves.length === 2 ? 8 - left.length - right.length : 0
  if (halves.length === 2 ? fill < 1 : left.length !== 8) return null
  return [...left, ...Array<string>(fill).fill('0'), ...right].map((g) => parseInt(g, 16))
}

/** The part of an address that identifies one client: all of IPv4, the /64 of IPv6. */
export function clientKeyOf(address: string): string | null {
  const plain = unmapped(address)
  if (V4.test(plain)) return `4:${plain}`
  const groups = ipv6Groups(plain)
  return groups
    ? `6:${groups
        .slice(0, 4)
        .map((g) => g.toString(16))
        .join(':')}`
    : null
}

/** The client's address: CF-Connecting-IP, or outside production the right-most entry of the
 *  header DEV_CLIENT_HEADER names when it is set. Empty when there is none. */
export function clientAddress(headers: Headers, devHeader: string | null): string {
  if (devHeader !== null) {
    const last = headers.get(devHeader)?.split(',').pop()?.trim() ?? ''
    if (clientKeyOf(last) !== null) return last
  }
  return headers.get('cf-connecting-ip')?.trim() ?? ''
}

async function keyedHash(key: CryptoKey, value: string): Promise<string> {
  return toBase64Url(await hmac(key, new TextEncoder().encode(value)))
}

/** The subject of the per-client limits. An address that cannot be read is one shared client. */
export function clientSubject(key: CryptoKey, address: string): Promise<string> {
  return keyedHash(key, `client|${clientKeyOf(address) ?? 'unknown'}`)
}

/** The subject of the per-phone limits: the same keyed hash, so no number is stored (R37a). */
export function phoneSubject(key: CryptoKey, e164: string): Promise<string> {
  return keyedHash(key, `phone|${e164}`)
}

/** R30, per account from one client. The user name as typed, so an unknown name is limited alike. */
export function signInSubject(key: CryptoKey, user: string, address: string): Promise<string> {
  return keyedHash(key, `sign-in|${clientKeyOf(address) ?? 'unknown'}|${user}`)
}

/** R30, per account from all clients. */
export function accountSubject(key: CryptoKey, user: string): Promise<string> {
  return keyedHash(key, `account|${user}`)
}

/** Q6: the value of `__Host-visit`. */
export function visitMac(key: CryptoKey, viewKey: string): Promise<string> {
  return keyedHash(key, `visit:${viewKey}`)
}
