// Passwords on the Worker (standards 13f and 13g; architecture 3.9 and D34). Web Crypto only, so
// Node 26 (the staff:sql script) hashes exactly as the Worker verifies.
// - New hashes (cr-8): `pbkdf2-sha256$100000$<salt b64url>$<hash b64url>`, PBKDF2-HMAC-SHA-256 over
//   HMAC-SHA-256(STAFF_PASSWORD_KEY, password): the key is a pepper, so a stolen database without
//   it gives nothing to guess against. The iteration count is in the stored string; 100 000 is
//   workerd's ceiling.
// - The cr-7 form `hmac-sha256$<salt>$<mac>` (generated passwords) still verifies; the next change
//   of the password writes the new form.
// - One-time passwords (R51): 10 characters of OTP_ALPHABET, drawn without modulo bias.
// The caller passes the password as it is to be compared: a chosen one after NFC and digit
// normalisation (signInForm), a one-time one through normaliseOneTimePassword.
import { OTP_ALPHABET } from '@clinic/shared/core'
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

const HMAC_SCHEME = 'hmac-sha256'
const PBKDF2_SCHEME = 'pbkdf2-sha256'
/** D34; workerd refuses more. */
export const PBKDF2_ITERATIONS = 100_000
const SALT_BYTES = 16
const HASH_BYTES = 32
const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567'
const OTP_LENGTH = 10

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

/** cr-7: 16 random bytes as 26 base32 characters, grouped by five: `xxxxx-xxxxx-...-x`. */
export function generatePassword(): string {
  return (base32(randomBytes(16)).match(/.{1,5}/g) ?? []).join('-')
}

/** R51: 10 characters of the 31-symbol alphabet (no 0 o 1 l i), about 49 bits. A random byte
 *  is kept only below 248 (8 x 31), so every symbol is equally likely. */
export function generateOneTimePassword(): string {
  const limit = Math.floor(256 / OTP_ALPHABET.length) * OTP_ALPHABET.length
  let out = ''
  while (out.length < OTP_LENGTH) {
    for (const b of randomBytes(16)) {
      if (b < limit && out.length < OTP_LENGTH) out += OTP_ALPHABET[b % OTP_ALPHABET.length] ?? ''
    }
  }
  return out
}

/** cr-7 generated passwords are compared with case, dashes and spaces ignored (standards 13f). */
export function normalisePassword(typed: string): string {
  return typed.replace(/[\s-]/g, '').toLowerCase()
}

/** STAFF_PASSWORD_KEY as a key, or null when it is missing or shorter than 32 bytes. */
export function staffKey(raw: string | undefined): Promise<CryptoKey> | null {
  const bytes = secretBytes(raw)
  return bytes === null ? null : hmacKey(bytes)
}

const encode = (text: string): Bytes => new TextEncoder().encode(text)

async function macOf(key: CryptoKey, salt: Bytes, password: string): Promise<Bytes> {
  const text = encode(normalisePassword(password))
  const message = new Uint8Array(salt.length + text.length)
  message.set(salt)
  message.set(text, salt.length)
  return hmac(key, message)
}

async function pbkdf2Of(
  key: CryptoKey,
  salt: Bytes,
  iterations: number,
  password: string,
): Promise<Bytes> {
  const peppered = await hmac(key, encode(password))
  const base = await crypto.subtle.importKey('raw', peppered, 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    HASH_BYTES * 8,
  )
  return new Uint8Array(bits)
}

function keyOrThrow(rawKey: string | undefined): Promise<CryptoKey> {
  const key = staffKey(rawKey)
  if (key === null) throw new Error('STAFF_PASSWORD_KEY: must be base64 of at least 32 bytes')
  return key
}

/** The stored form of `password` (D34) with a fresh salt. Throws when the key is missing or short. */
export async function hashPassword(password: string, rawKey: string | undefined): Promise<string> {
  const key = await keyOrThrow(rawKey)
  const salt = randomBytes(SALT_BYTES)
  const hash = await pbkdf2Of(key, salt, PBKDF2_ITERATIONS, password)
  return [PBKDF2_SCHEME, String(PBKDF2_ITERATIONS), toBase64Url(salt), toBase64Url(hash)].join('$')
}

/** The cr-7 form (standards 13f). No new password is stored this way; the tests make cr-7 hashes
 *  with it to show they still verify. */
export async function hashCr7Password(
  password: string,
  rawKey: string | undefined,
): Promise<string> {
  const key = await keyOrThrow(rawKey)
  const salt = randomBytes(SALT_BYTES)
  return [HMAC_SCHEME, toBase64Url(salt), toBase64Url(await macOf(key, salt, password))].join('$')
}

/** Checked when the login is unknown, so that case costs one PBKDF2 too (no login is revealed). */
export const UNKNOWN_LOGIN_HASH = `${PBKDF2_SCHEME}$${String(PBKDF2_ITERATIONS)}$${'A'.repeat(22)}$${'A'.repeat(43)}`

type Parsed =
  | { scheme: 'hmac'; salt: Bytes; mac: Bytes }
  | { scheme: 'pbkdf2'; iterations: number; salt: Bytes; hash: Bytes }

function parse(stored: string): Parsed | null {
  const parts = stored.split('$')
  if (parts[0] === HMAC_SCHEME && parts.length === 3) {
    const salt = fromBase64(parts[1] ?? '')
    const mac = fromBase64(parts[2] ?? '')
    if (salt?.length === SALT_BYTES && mac?.length === HASH_BYTES)
      return { scheme: 'hmac', salt, mac }
    return null
  }
  if (parts[0] === PBKDF2_SCHEME && parts.length === 4) {
    const text = parts[1] ?? ''
    const iterations = /^[1-9]\d{0,5}$/.test(text) ? Number(text) : 0
    const salt = fromBase64(parts[2] ?? '')
    const hash = fromBase64(parts[3] ?? '')
    if (iterations < 1 || iterations > PBKDF2_ITERATIONS) return null
    if (salt?.length === SALT_BYTES && hash?.length === HASH_BYTES) {
      return { scheme: 'pbkdf2', iterations, salt, hash }
    }
  }
  return null
}

/** True when `stored` is the cr-7 form, which the next password change rewrites. */
export const isCr7Hash = (stored: string): boolean => stored.startsWith(`${HMAC_SCHEME}$`)

/** True only for the right password under the right key. A missing or short key, a stored hash
 *  in any other format and an unknown login (`stored` null) all fail; the last two still cost one
 *  PBKDF2, against the dummy record. The comparison is constant-time over equal lengths. */
export async function verifyPassword(
  password: string,
  stored: string | null,
  rawKey: string | undefined,
): Promise<boolean> {
  const keyPromise = staffKey(rawKey)
  if (keyPromise === null) return false
  const key = await keyPromise
  const record = stored === null ? null : parse(stored)
  const used = record ?? parse(UNKNOWN_LOGIN_HASH)
  if (used === null) return false
  const right =
    used.scheme === 'hmac'
      ? sameBytes(await macOf(key, used.salt, password), used.mac)
      : sameBytes(await pbkdf2Of(key, used.salt, used.iterations, password), used.hash)
  return right && record !== null
}
