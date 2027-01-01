// Passwords on the Worker (cr-7-T2, standards 13f; cr-8-T4, standards 13g and D34): PBKDF2 over a
// peppered HMAC for every new hash, the cr-7 HMAC form still verified, one-time passwords without
// modulo bias, constant-time, failing closed, and an unknown login costing one PBKDF2.
import { OTP_ALPHABET, PASSWORD_MIN } from '@clinic/shared/core'
import { testConfig } from '@clinic/shared/fixtures'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  generateOneTimePassword,
  generatePassword,
  hashCr7Password,
  hashPassword,
  isCr7Hash,
  normalisePassword,
  PBKDF2_ITERATIONS,
  UNKNOWN_LOGIN_HASH,
  verifyPassword,
} from '../src/password.js'
import { checkPassword, officeWords } from '../src/auth/check-password.js'
import { COMMON_PASSWORDS } from '../src/auth/common-passwords.js'

const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i + 1)))
const OTHER_KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => 200 - i)))
const SHORT_KEY = btoa('only-twenty-four-bytes!!')
const CHOSEN = 'Long enough Pa55word'
const PBKDF2 = /^pbkdf2-sha256\$100000\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/

afterEach(() => {
  vi.restoreAllMocks()
})

describe('cr-7-T2: generated passwords', () => {
  it('are 128 random bits as 26 base32 characters, grouped by five', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 50; i++) {
      const p = generatePassword()
      expect(p).toMatch(/^[a-z2-7]{5}(-[a-z2-7]{5}){4}-[a-z2-7]$/)
      seen.add(p)
    }
    expect(seen.size).toBe(50)
    expect(normalisePassword(generatePassword())).toHaveLength(26)
  })
})

describe('cr-8-T4: one-time passwords (R51, standards 13g)', () => {
  it('are 10 characters of the 31-symbol alphabet, without 0 o 1 l i', () => {
    expect(OTP_ALPHABET).toHaveLength(31)
    expect(OTP_ALPHABET).not.toMatch(/[0o1li]/)
    const seen = new Set<string>()
    for (let i = 0; i < 200; i++) {
      const p = generateOneTimePassword()
      expect(p).toMatch(/^[abcdefghjkmnpqrstuvwxyz23456789]{10}$/)
      seen.add(p)
    }
    expect(seen.size).toBe(200)
  })

  it('draw every symbol about equally often (rejection sampling, no modulo bias)', () => {
    const counts = new Map<string, number>()
    const draws = 3000
    for (let i = 0; i < draws; i++) {
      for (const c of generateOneTimePassword()) counts.set(c, (counts.get(c) ?? 0) + 1)
    }
    expect(counts.size).toBe(31)
    const expected = (draws * 10) / 31
    for (const n of counts.values()) {
      expect(Math.abs(n - expected) / expected).toBeLessThan(0.15)
    }
  })

  it('keeps only bytes below 248: a byte of 248 or more is never used', () => {
    // 255 would be symbol 7 under a modulo; with rejection it is skipped.
    const bytes = new Uint8Array(16).fill(255)
    bytes.set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 6)
    vi.spyOn(crypto, 'getRandomValues').mockImplementation(
      <T extends ArrayBufferView | null>(array: T): T => {
        if (array instanceof Uint8Array) array.set(bytes)
        return array
      },
    )
    expect(generateOneTimePassword()).toBe(OTP_ALPHABET.slice(0, 10))
  })
})

describe('cr-8-T4: hashPassword and verifyPassword (D34)', () => {
  it('a new hash is PBKDF2-SHA-256 at 100 000 iterations, and the chosen password round-trips as typed', async () => {
    expect(PBKDF2_ITERATIONS).toBe(100_000)
    const stored = await hashPassword(CHOSEN, KEY)
    expect(stored).toMatch(PBKDF2)
    expect(await verifyPassword(CHOSEN, stored, KEY)).toBe(true)
    // A chosen password keeps its case and spaces (architecture 3.9).
    expect(await verifyPassword(CHOSEN.toLowerCase(), stored, KEY)).toBe(false)
    expect(await verifyPassword(CHOSEN.replace(/ /g, ''), stored, KEY)).toBe(false)
  })

  it('two hashes of one password differ (a salt per hash)', async () => {
    const a = await hashPassword(CHOSEN, KEY)
    const b = await hashPassword(CHOSEN, KEY)
    expect(a).not.toBe(b)
    expect(await verifyPassword(CHOSEN, b, KEY)).toBe(true)
  })

  it('the key is a pepper: another, missing or short key fails', async () => {
    const stored = await hashPassword(CHOSEN, KEY)
    expect(await verifyPassword(`${CHOSEN}a`, stored, KEY)).toBe(false)
    expect(await verifyPassword(CHOSEN, stored, OTHER_KEY)).toBe(false)
    expect(await verifyPassword(CHOSEN, stored, undefined)).toBe(false)
    expect(await verifyPassword(CHOSEN, stored, '')).toBe(false)
    expect(await verifyPassword(CHOSEN, stored, SHORT_KEY)).toBe(false)
    expect(await verifyPassword(CHOSEN, stored, 'not base64 at all!')).toBe(false)
  })

  it('hashPassword refuses a missing or short key', async () => {
    await expect(hashPassword(CHOSEN, undefined)).rejects.toThrow(/STAFF_PASSWORD_KEY/)
    await expect(hashPassword(CHOSEN, SHORT_KEY)).rejects.toThrow(/STAFF_PASSWORD_KEY/)
  })

  it('a cr-7 hmac-sha256 hash still verifies, with case and dashes ignored as in cr-7', async () => {
    const password = generatePassword()
    const stored = await hashCr7Password(password, KEY)
    expect(stored).toMatch(/^hmac-sha256\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/)
    expect(isCr7Hash(stored)).toBe(true)
    expect(isCr7Hash(await hashPassword(password, KEY))).toBe(false)
    for (const typed of [password, password.toUpperCase(), password.replace(/-/g, '')]) {
      expect(await verifyPassword(typed, stored, KEY), typed).toBe(true)
    }
    expect(await verifyPassword(generatePassword(), stored, KEY)).toBe(false)
    expect(await verifyPassword(password, stored, OTHER_KEY)).toBe(false)
  })

  it('a malformed or foreign stored hash fails, and an unknown login (no record) fails', async () => {
    const stored = await hashPassword(CHOSEN, KEY)
    const [scheme, iterations, salt, hash] = stored.split('$')
    const s = (x: string | undefined) => String(x)
    for (const bad of [
      '',
      'pbkdf2-sha256',
      `${s(scheme)}$${s(iterations)}$${s(salt)}`,
      `${s(scheme)}$${s(iterations)}$${s(salt)}$${s(hash)}$extra`,
      `${s(scheme)}$0$${s(salt)}$${s(hash)}`,
      `${s(scheme)}$100001$${s(salt)}$${s(hash)}`,
      `${s(scheme)}$01000$${s(salt)}$${s(hash)}`,
      `hmac-sha256$${s(salt)}$${s(hash)}$x`,
      `scrypt$32768$8$1$${s(salt)}$${s(hash)}`,
      `${s(scheme)}$${s(iterations)}$${s(salt).slice(1)}$${s(hash)}`,
      `${s(scheme)}$${s(iterations)}$${s(salt)}$${s(hash).slice(2)}`,
      `${s(scheme)}$${s(iterations)}$${s(salt)}$${'*'.repeat(43)}`,
    ]) {
      expect(await verifyPassword(CHOSEN, bad, KEY), bad).toBe(false)
    }
    expect(await verifyPassword(CHOSEN, null, KEY)).toBe(false)
    expect(UNKNOWN_LOGIN_HASH).toMatch(PBKDF2)
    expect(await verifyPassword(CHOSEN, UNKNOWN_LOGIN_HASH, KEY)).toBe(false)
  })

  it('a stored iteration count below 100 000 still verifies (it is read from the string)', async () => {
    const stored = await hashPassword(CHOSEN, KEY)
    // Rebuild the hash at 1 000 iterations through Web Crypto, as the module does.
    const [, , salt] = stored.split('$')
    const key = await crypto.subtle.importKey(
      'raw',
      Uint8Array.from(atob(KEY), (c) => c.charCodeAt(0)),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    )
    const pepper = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(CHOSEN))
    const base = await crypto.subtle.importKey('raw', pepper, 'PBKDF2', false, ['deriveBits'])
    const saltBytes = Uint8Array.from(
      atob(String(salt).replace(/-/g, '+').replace(/_/g, '/') + '=='),
      (c) => c.charCodeAt(0),
    )
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations: 1000 },
      base,
      256,
    )
    const b64u = (b: ArrayBuffer) =>
      btoa(String.fromCharCode(...new Uint8Array(b)))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '')
    const low = `pbkdf2-sha256$1000$${String(salt)}$${b64u(bits)}`
    expect(await verifyPassword(CHOSEN, low, KEY)).toBe(true)
  })
})

describe('cr-8-T4: an unknown login costs one PBKDF2, as a known one does (timing)', () => {
  it('both cases run PBKDF2 exactly once, at 100 000 iterations', async () => {
    const stored = await hashPassword(CHOSEN, KEY)
    const spy = vi.spyOn(crypto.subtle, 'deriveBits')
    await verifyPassword('wrong password!!', stored, KEY)
    await verifyPassword('wrong password!!', null, KEY)
    await verifyPassword('wrong password!!', 'not a hash', KEY)
    expect(spy).toHaveBeenCalledTimes(3)
    for (const [params] of spy.mock.calls) {
      expect(params).toMatchObject({ name: 'PBKDF2', iterations: PBKDF2_ITERATIONS })
    }
  })

  it('the CPU time of a wrong password for an unknown login is within 25% of a known one (medians)', async () => {
    const stored = await hashPassword(CHOSEN, KEY)
    const cpu = async (stored: string | null): Promise<number> => {
      const times: number[] = []
      for (let i = 0; i < 15; i++) {
        const before = process.cpuUsage()
        await verifyPassword('wrong password!!', stored, KEY)
        const used = process.cpuUsage(before)
        times.push(used.user + used.system)
      }
      times.sort((a, b) => a - b)
      return times[7] ?? Infinity
    }
    await cpu(stored)
    const known = await cpu(stored)
    const unknown = await cpu(null)
    process.stdout.write(
      `verifyPassword CPU us, median: known ${String(known)}, unknown ${String(unknown)}\n`,
    )
    expect(unknown / known).toBeGreaterThan(0.75)
    expect(unknown / known).toBeLessThan(1.33)
  }, 60_000)
})

describe('cr-11-T22: checkPassword (openapi.yaml Q7, BA-103)', () => {
  const owner = {
    signIn: '2000011',
    email: 'sara.sample@example.com',
    names: ['سارا', 'نمونه‌فر', 'Sara', 'Sample', 'Al'],
    office: officeWords(testConfig('sample')),
  }
  const check = (password: string) => checkPassword(password, owner, new Set(['password']))

  it('BA-103: 7 refused, 8 accepted, 128 accepted, 129 refused', () => {
    const long = 'kx7#mQ2v'.repeat(16)
    expect(PASSWORD_MIN).toBe(8)
    expect(check('kite-9f')).toBe('too_short')
    expect(check('kite-9fz')).toBeNull()
    expect(long).toHaveLength(128)
    expect(check(long)).toBeNull()
    expect(check(`${long}!`)).toBe('too_long')
  })

  it('BA-103: each refusal has its own code, in the contract’s order', () => {
    expect(check('password')).toBe('common')
    expect(check('PassWord')).toBe('common')
    for (const run of ['12345678', '87654321', '34567890', 'abcdefgh', 'aaaaaaaa']) {
      expect(check(run), run).toBe('repeat')
    }
    for (const unseen of ['kite 9fzq', 'kite\u00a09fzq', 'کتاب\u200cخانهٔ', 'a b']) {
      expect(check(unseen), unseen).toBe('space')
    }
    for (const own of ['x2000011x', 'my-sara.sample', 'SAMPLE-kite', 'kite-سارا-9', 'نمونهفر99']) {
      expect(check(own), own).toBe('personal')
    }
    expect(check('Ferdousi-2030')).toBe('personal')
    // A two-letter name refuses nothing, and a title is not the office's name.
    expect(check('alpine-kite')).toBeNull()
    expect(check('kite-دکتر')).toBeNull()
  })

  it('BA-103: no digit, capital or sign is asked for, and a Persian one is accepted', () => {
    expect(check('mqzvtwkp')).toBeNull()
    expect(check('گلدانآبی')).toBeNull()
  })

  it('the shipped list: 5 000 entries or more, 100 kB', () => {
    expect(COMMON_PASSWORDS.size).toBeGreaterThanOrEqual(5_000)
    expect([...COMMON_PASSWORDS].every((p) => Array.from(p).length >= PASSWORD_MIN)).toBe(true)
    expect(new TextEncoder().encode([...COMMON_PASSWORDS].join('\n')).length).toBeLessThanOrEqual(
      100_000,
    )
    expect(COMMON_PASSWORDS.has('password')).toBe(true)
  })

  it('BA-103: with the shipped list, `password` is refused as common, in any case', () => {
    expect(checkPassword('password', owner)).toBe('common')
    expect(checkPassword('PassWord', owner)).toBe('common')
    expect(checkPassword('mqzvtwkp', owner)).toBeNull()
  })
})
