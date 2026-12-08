// The client subject (architecture section 7; standards section 11 items 1 and 10): a keyed hash
// of the full IPv4 address or of the first 64 bits of an IPv6 address. The address is taken from
// the trusted proxy's X-Forwarded-For only when the socket address is that proxy.
import { createHmac } from 'node:crypto'
import { BlockList, isIP } from 'node:net'

export interface TrustedProxy {
  matches(address: string): boolean
}

/** TRUSTED_PROXY: an address or a CIDR block. Null when malformed. */
export function trustedProxy(value: string): TrustedProxy | null {
  const [address = '', prefix, ...rest] = value.trim().split('/')
  const family = isIP(address)
  if (family === 0 || rest.length > 0) return null
  const type = family === 4 ? 'ipv4' : 'ipv6'
  const list = new BlockList()
  if (prefix === undefined) list.addAddress(address, type)
  else {
    if (!/^\d{1,3}$/.test(prefix) || Number(prefix) > (family === 4 ? 32 : 128)) return null
    list.addSubnet(address, Number(prefix), type)
  }
  return {
    matches: (candidate) => {
      const plain = unmapped(candidate)
      const kind = isIP(plain)
      return kind !== 0 && list.check(plain, kind === 4 ? 'ipv4' : 'ipv6')
    },
  }
}

/** `::ffff:1.2.3.4` is the IPv4 client 1.2.3.4; a zone index is dropped. */
function unmapped(address: string): string {
  const plain = address.trim().replace(/%.*$/, '')
  const m = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(plain)
  return m?.[1] ?? plain
}

/** The eight 16-bit groups of an IPv6 address, or null. */
function ipv6Groups(address: string): number[] | null {
  if (isIP(address) !== 6) return null
  let text = address.toLowerCase()
  const v4 = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text)
  if (v4) {
    const [a = 0, b = 0, c = 0, d = 0] = v4.slice(1).map(Number)
    text = `${text.slice(0, v4.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`
  }
  const [head = '', tail] = text.split('::')
  const part = (s: string) => (s === '' ? [] : s.split(':').map((g) => parseInt(g, 16)))
  const left = part(head)
  const right = tail === undefined ? [] : part(tail)
  const fill = tail === undefined ? 0 : 8 - left.length - right.length
  const groups = [...left, ...Array<number>(fill).fill(0), ...right]
  return groups.length === 8 ? groups : null
}

/** The part of an address that identifies one client: all of IPv4, the /64 of IPv6. */
export function clientKeyOf(address: string): string | null {
  const plain = unmapped(address)
  if (isIP(plain) === 4) return `4:${plain}`
  const groups = ipv6Groups(plain)
  return groups
    ? `6:${groups
        .slice(0, 4)
        .map((g) => g.toString(16))
        .join(':')}`
    : null
}

/** The address of the client: the right-most X-Forwarded-For entry when the socket is the
 *  trusted proxy (the entry that proxy appended), else the socket address. */
export function clientAddress(
  socketAddress: string,
  forwardedFor: string | string[] | undefined,
  proxy: TrustedProxy | null,
): string {
  if (proxy === null || forwardedFor === undefined || !proxy.matches(socketAddress)) {
    return socketAddress
  }
  const header = Array.isArray(forwardedFor) ? forwardedFor.join(',') : forwardedFor
  const last = header.split(',').pop()?.trim() ?? ''
  return clientKeyOf(last) === null ? socketAddress : last
}

function keyedHash(key: Buffer, value: string): string {
  return createHmac('sha256', key).update(value).digest('base64url')
}

/** The subject of the per-client limits. An address that cannot be read is one shared client. */
export function clientSubject(key: Buffer, address: string): string {
  return keyedHash(key, `client|${clientKeyOf(address) ?? 'unknown'}`)
}

/** The subject of the per-phone limits: the same keyed hash, so no number is stored (R37a). */
export function phoneSubject(key: Buffer, e164: string): string {
  return keyedHash(key, `phone|${e164}`)
}

/** R30, per account from one client. The user name as typed, so an unknown name is limited alike. */
export function signInSubject(key: Buffer, user: string, address: string): string {
  return keyedHash(key, `sign-in|${clientKeyOf(address) ?? 'unknown'}|${user}`)
}

/** R30, per account from all clients. */
export function accountSubject(key: Buffer, user: string): string {
  return keyedHash(key, `account|${user}`)
}
