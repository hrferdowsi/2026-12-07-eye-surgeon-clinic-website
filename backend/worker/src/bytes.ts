// Bytes for the Worker, with Web APIs only (no Buffer): random values, base64 and base64url, and
// a constant-time comparison.

/** Bytes backed by a plain ArrayBuffer, as Web Crypto takes them. */
export type Bytes = Uint8Array<ArrayBuffer>

export function randomBytes(n: number): Bytes {
  return crypto.getRandomValues(new Uint8Array(n))
}

export function toBase64Url(bytes: Uint8Array): string {
  let text = ''
  for (const b of bytes) text += String.fromCharCode(b)
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Base64 or base64url, padded or not; null when the text is not base64. */
export function fromBase64(text: string): Bytes | null {
  if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(text)) return null
  const plain = text.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '')
  if (plain.length % 4 === 1) return null
  try {
    const raw = atob(plain + '='.repeat((4 - (plain.length % 4)) % 4))
    return Uint8Array.from(raw, (c) => c.charCodeAt(0))
  } catch {
    return null
  }
}

/** True when both hold the same bytes; the time depends on the length only. */
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  return diff === 0
}

/** A uniform whole number in [min, max), from the platform's random source. */
export function randomInt(min: number, max: number): number {
  const range = max - min
  const limit = Math.floor(0x1_0000_0000 / range) * range
  for (;;) {
    const [n = 0] = crypto.getRandomValues(new Uint32Array(1))
    if (n < limit) return min + (n % range)
  }
}

/** HMAC-SHA-256 of `message` under `key` (Web Crypto). */
export async function hmac(key: CryptoKey, message: Bytes): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, message))
}

export function hmacKey(raw: Bytes): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
}

/** A secret from the environment: base64 of at least 32 bytes, else null (standards 4, 13f). */
export function secretBytes(raw: string | undefined): Bytes | null {
  const text = raw?.trim() ?? ''
  const bytes = text === '' ? null : fromBase64(text)
  return bytes !== null && bytes.length >= 32 ? bytes : null
}
