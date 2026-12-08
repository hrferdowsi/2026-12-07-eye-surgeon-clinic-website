// Passwords (R30; architecture section 7): scrypt with a per-account salt, compared in constant
// time. The parameters are stored with the hash so they can be raised later.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { LIMITS, lengthOf } from '@clinic/shared'

export const PASSWORD_MIN = 12
const COST = { N: 32_768, r: 8, p: 1 }
const KEY_BYTES = 32
// 128 * N * r is 32 MiB; Node's default ceiling is exactly that, so leave room.
const MAXMEM = 64 * 1024 * 1024

function derive(password: string, salt: Buffer, N: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFC'), salt, KEY_BYTES, { N, r, p, maxmem: MAXMEM }, (err, key) => {
      if (err) reject(err)
      else resolve(key)
    })
  })
}

/** Why a new password is refused, or null. Counted in code points (rule 6). */
export function passwordProblem(password: string): 'too_short' | 'too_long' | null {
  const n = lengthOf(password)
  if (n < PASSWORD_MIN) return 'too_short'
  return n > LIMITS.passMax ? 'too_long' : null
}

/** `scrypt$N$r$p$salt$key`, salt and key in base64. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await derive(password, salt, COST.N, COST.r, COST.p)
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), key.toString('base64')].join(
    '$',
  )
}

/** Compared against when the user name is unknown, so both cases take the same time. */
export const UNKNOWN_ACCOUNT_HASH = `scrypt$${String(COST.N)}$8$1$${'A'.repeat(22)}==$${'A'.repeat(43)}=`

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, key] = stored.split('$')
  if (scheme !== 'scrypt' || salt === undefined || key === undefined) return false
  const expected = Buffer.from(key, 'base64')
  const actual = await derive(
    password,
    Buffer.from(salt, 'base64'),
    Number(n),
    Number(r),
    Number(p),
  )
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
