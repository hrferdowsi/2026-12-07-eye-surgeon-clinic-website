// Staff passwords on the Worker (standards 13f; manager's decision on plan risk 1). Generated,
// never chosen: 128 random bits shown once as 26 base32 characters. Stored as
// `hmac-sha256$<salt b64url>$<mac b64url>`, mac = HMAC-SHA-256(STAFF_PASSWORD_KEY, salt || password).
// One HMAC per sign-in. Web Crypto only, so Node 26 (the staff:sql script) hashes exactly as the
// Worker verifies.
import {
  fromBase64,
  hmac,
  hmacKey,
  randomBytes,
  sameBytes,
  secretBytes,
  toBase64Url,
  type Bytes,
} from './bytes.js'

const SCHEME = 'hmac-sha256'
const SALT_BYTES = 16
const MAC_BYTES = 32
const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567'

/** RFC 4648 base32 without padding, in lower case. */
function base32(bytes: Uint8Array): string {
  let out = ''
  let bits = 0
  let value = 0
  for (const b of bytes) {
    value = (value << 8) | b
    bits += 8
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31] ?? ''
      bits -= 5
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31] ?? ''
  return out
}

/** 16 random bytes as 26 base32 characters, grouped by five for reading: `xxxxx-xxxxx-...-x`. */
export function generatePassword(): string {
  return (base32(randomBytes(16)).match(/.{1,5}/g) ?? []).join('-')
}

/** What is compared: case, dashes and spaces are ignored (standards 13f). */
export function normalisePassword(typed: string): string {
  return typed.replace(/[\s-]/g, '').toLowerCase()
}

/** STAFF_PASSWORD_KEY as a key, or null when it is missing or shorter than 32 bytes. */
export function staffKey(raw: string | undefined): Promise<CryptoKey> | null {
  const bytes = secretBytes(raw)
  return bytes === null ? null : hmacKey(bytes)
}

async function macOf(key: CryptoKey, salt: Bytes, password: string): Promise<Bytes> {
  const text = new TextEncoder().encode(normalisePassword(password))
  const message = new Uint8Array(salt.length + text.length)
  message.set(salt)
  message.set(text, salt.length)
  return hmac(key, message)
}

/** The stored form of `password` with a fresh salt. Throws when the key is missing or short. */
export async function hashPassword(password: string, rawKey: string | undefined): Promise<string> {
  const key = staffKey(rawKey)
  if (key === null) throw new Error('STAFF_PASSWORD_KEY: must be base64 of at least 32 bytes')
  const salt = randomBytes(SALT_BYTES)
  return [SCHEME, toBase64Url(salt), toBase64Url(await macOf(await key, salt, password))].join('$')
}

/** Checked when the user name is unknown, so both cases cost one HMAC (no account is revealed). */
export const UNKNOWN_ACCOUNT_HASH = `${SCHEME}$${'A'.repeat(22)}$${'A'.repeat(43)}`

function parse(stored: string): { salt: Bytes; mac: Bytes } | null {
  const [scheme, salt, mac, ...rest] = stored.split('$')
  if (scheme !== SCHEME || salt === undefined || mac === undefined || rest.length > 0) return null
  const s = fromBase64(salt)
  const m = fromBase64(mac)
  return s?.length === SALT_BYTES && m?.length === MAC_BYTES ? { salt: s, mac: m } : null
}

/** True only for the right password under the right key. A missing or short key, a stored hash
 *  in any other format and an unknown user (`stored` null: the dummy record is checked) all fail.
 *  The comparison is constant-time over equal lengths. */
export async function verifyPassword(
  password: string,
  stored: string | null,
  rawKey: string | undefined,
): Promise<boolean> {
  const key = staffKey(rawKey)
  if (key === null) return false
  const record = parse(stored ?? UNKNOWN_ACCOUNT_HASH)
  const dummy = parse(UNKNOWN_ACCOUNT_HASH)
  const used = record ?? dummy
  if (used === null) return false
  const mac = await macOf(await key, used.salt, password)
  return sameBytes(mac, used.mac) && stored !== null && record !== null
}
