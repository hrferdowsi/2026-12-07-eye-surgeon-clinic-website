// cr-7-T2, staff passwords on the Worker (standards 13f): generated, HMAC-SHA-256 with a per-account
// salt and STAFF_PASSWORD_KEY, constant-time, failing closed. Runs in Node 26 with Web Crypto.
import { describe, expect, it } from 'vitest'
import {
  generatePassword,
  hashPassword,
  normalisePassword,
  UNKNOWN_ACCOUNT_HASH,
  verifyPassword,
} from '../src/password.js'

const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i + 1)))
const OTHER_KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => 200 - i)))
const SHORT_KEY = btoa('only-twenty-four-bytes!!')

describe('cr-7-T2: generated passwords', () => {
  it('are 128 random bits as 26 base32 characters, grouped by five', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 50; i++) {
      const p = generatePassword()
      expect(p).toMatch(/^[a-z2-7]{5}(-[a-z2-7]{5}){4}-[a-z2-7]$/)
      seen.add(p)
    }
    expect(seen.size).toBe(50)
    // 26 characters carry 130 bits; the last two are always zero for 16 bytes.
    expect(normalisePassword(generatePassword())).toHaveLength(26)
  })
})

describe('cr-7-T2: hashPassword and verifyPassword', () => {
  it('a generated password round-trips, also in upper case, without dashes or with spaces', async () => {
    const password = generatePassword()
    const stored = await hashPassword(password, KEY)
    expect(stored).toMatch(/^hmac-sha256\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/)
    for (const typed of [
      password,
      password.toUpperCase(),
      password.replace(/-/g, ''),
      password.replace(/-/g, ' '),
    ]) {
      expect(await verifyPassword(typed, stored, KEY), typed).toBe(true)
    }
  })

  it('two hashes of one password differ (a salt per account)', async () => {
    const password = generatePassword()
    const a = await hashPassword(password, KEY)
    const b = await hashPassword(password, KEY)
    expect(a).not.toBe(b)
    expect(await verifyPassword(password, b, KEY)).toBe(true)
  })

  it('a wrong password, another key, a missing key and a short key all fail', async () => {
    const password = generatePassword()
    const stored = await hashPassword(password, KEY)
    expect(await verifyPassword(generatePassword(), stored, KEY)).toBe(false)
    expect(await verifyPassword(`${password}a`, stored, KEY)).toBe(false)
    expect(await verifyPassword(password, stored, OTHER_KEY)).toBe(false)
    expect(await verifyPassword(password, stored, undefined)).toBe(false)
    expect(await verifyPassword(password, stored, '')).toBe(false)
    expect(await verifyPassword(password, stored, SHORT_KEY)).toBe(false)
    expect(await verifyPassword(password, stored, 'not base64 at all!')).toBe(false)
  })

  it('hashPassword refuses a missing or short key', async () => {
    await expect(hashPassword(generatePassword(), undefined)).rejects.toThrow(/STAFF_PASSWORD_KEY/)
    await expect(hashPassword(generatePassword(), SHORT_KEY)).rejects.toThrow(/STAFF_PASSWORD_KEY/)
  })

  it('a malformed or foreign stored hash fails, and an unknown user (no record) fails', async () => {
    const password = generatePassword()
    const stored = await hashPassword(password, KEY)
    const [scheme, salt, mac] = stored.split('$')
    for (const bad of [
      '',
      'hmac-sha256',
      `${String(scheme)}$${String(salt)}`,
      `${String(scheme)}$${String(salt)}$${String(mac)}$extra`,
      `pbkdf2-sha256$${String(salt)}$${String(mac)}`,
      `scrypt$32768$8$1$${String(salt)}$${String(mac)}`,
      `${String(scheme)}$${String(salt).slice(1)}$${String(mac)}`,
      `${String(scheme)}$${String(salt)}$${String(mac).slice(2)}`,
      `${String(scheme)}$${String(salt)}$${'*'.repeat(43)}`,
    ]) {
      expect(await verifyPassword(password, bad, KEY), bad).toBe(false)
    }
    expect(await verifyPassword(password, null, KEY)).toBe(false)
    // The dummy record is well formed, so an unknown user costs the same one HMAC.
    expect(UNKNOWN_ACCOUNT_HASH).toMatch(/^hmac-sha256\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/)
    expect(await verifyPassword(password, UNKNOWN_ACCOUNT_HASH, KEY)).toBe(false)
  })

  it('sign-in CPU: one verification costs well under the free plan 10 ms (measured)', async () => {
    const password = generatePassword()
    const stored = await hashPassword(password, KEY)
    for (let i = 0; i < 30; i++) await verifyPassword(password, stored, KEY)
    const runs = 200
    const times: number[] = []
    for (let i = 0; i < runs; i++) {
      const before = process.cpuUsage()
      await verifyPassword(password, stored, KEY)
      const used = process.cpuUsage(before)
      times.push((used.user + used.system) / 1000)
    }
    times.sort((a, b) => a - b)
    const p95 = times[Math.floor(runs * 0.95)] ?? Infinity
    process.stdout.write(
      `sign-in verifyPassword CPU ms: median ${String(times[runs / 2])}, p95 ${String(p95)}\n`,
    )
    expect(p95).toBeLessThan(5)
  })
})
