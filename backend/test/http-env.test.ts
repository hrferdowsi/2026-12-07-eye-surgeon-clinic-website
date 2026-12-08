import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import { FIXED_NOW } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { parseFakeNow, processClock } from '../src/clock.js'
import { readEnv } from '../src/env.js'

const KEY = randomBytes(32).toString('base64')

describe('http: the environment (standards section 4)', () => {
  it('gives the documented defaults outside production, with a random key per start', () => {
    const env = readEnv({})
    expect(env).toMatchObject({
      production: false,
      host: '127.0.0.1',
      port: 3000,
      outDir: resolve('out'),
      databasePath: resolve('data/clinic.db'),
      backupDir: resolve('data/backups'),
      trustedProxy: null,
      fakeNow: null,
      logLevel: 'info',
    })
    expect(env.clientHashKey).toHaveLength(32)
    expect(readEnv({}).clientHashKey.equals(env.clientHashKey)).toBe(false)
  })

  it('reads given values; PORT=0 asks for a free port', () => {
    const env = readEnv({
      PORT: '0',
      CLIENT_HASH_KEY: KEY,
      TRUSTED_PROXY: '10.0.0.0/8',
      FAKE_NOW: FIXED_NOW,
      LOG_LEVEL: 'warn',
    })
    expect(env.port).toBe(0)
    expect(env.clientHashKey.toString('base64')).toBe(KEY)
    expect(env.trustedProxy?.matches('10.1.2.3')).toBe(true)
    expect(env.trustedProxy?.matches('192.168.1.1')).toBe(false)
    expect(env.fakeNow).toBe(Date.parse(FIXED_NOW))
    expect(processClock(env.fakeNow).now()).toBe(Date.parse(FIXED_NOW))
  })

  it.each([
    [{ NODE_ENV: 'staging' }, /^NODE_ENV: /],
    [{ PORT: '70000' }, /^PORT: /],
    [{ PORT: '3000x' }, /^PORT: /],
    [{ CLIENT_HASH_KEY: 'short' }, /^CLIENT_HASH_KEY: /],
    [{ CLIENT_HASH_KEY: '!'.repeat(44) }, /^CLIENT_HASH_KEY: /],
    [{ TRUSTED_PROXY: 'proxy.local' }, /^TRUSTED_PROXY: /],
    [{ TRUSTED_PROXY: '10.0.0.0/33' }, /^TRUSTED_PROXY: /],
    [{ FAKE_NOW: '2026-12-12' }, /^FAKE_NOW: /],
    [{ FAKE_NOW: '2026-12-12T08:30:00' }, /^FAKE_NOW: /],
    [{ LOG_LEVEL: 'loud' }, /^LOG_LEVEL: /],
  ])('stops on a wrong value, naming the variable: %o', (env, message) => {
    expect(() => readEnv(env)).toThrow(message)
  })

  it('reads FAKE_NOW only as an instant with its offset', () => {
    expect(parseFakeNow('2026-12-12T12:00:00+03:30')).toBe(Date.parse(FIXED_NOW))
    expect(parseFakeNow('2026-02-30T12:00:00Z')).toBeNull()
  })
})
