// Process tests on the compiled server (the `test` script builds it first).
import { existsSync, statSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { closeDatabase, countAttempts, openDatabase } from '../src/db/index.js'
import { child } from './helpers/children.js'
import { FIXTURE_OUT } from './helpers/fixture-out.js'
import { tempDbPath } from './helpers/tmp.js'

const KEY = randomBytes(32).toString('base64')

function productionEnv(dbPath: string, over: Record<string, string>): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: '0',
    OUT_DIR: FIXTURE_OUT,
    DATABASE_PATH: dbPath,
    CLIENT_HASH_KEY: KEY,
    TRUSTED_PROXY: '127.0.0.1',
    FAKE_NOW: '',
    LOG_LEVEL: 'warn',
    ...over,
  }
}

async function refusal(
  over: Record<string, string>,
): Promise<{ code: number | null; err: string }> {
  const dbPath = tempDbPath()
  const proc = child('../../dist/main.js', [], productionEnv(dbPath, over))
  const code = await proc.exit
  expect(existsSync(dbPath), 'refuses before opening the database').toBe(false)
  return { code, err: proc.stderr() }
}

describe('http: production refusals (standards section 4)', () => {
  it('refuses to start without CLIENT_HASH_KEY', async () => {
    const { code, err } = await refusal({ CLIENT_HASH_KEY: '' })
    expect(code).toBe(1)
    expect(err).toBe('CLIENT_HASH_KEY: required in production\n')
  })
  it('refuses a CLIENT_HASH_KEY of fewer than 32 bytes', async () => {
    const { code, err } = await refusal({ CLIENT_HASH_KEY: randomBytes(31).toString('base64') })
    expect(code).toBe(1)
    expect(err).toMatch(/^CLIENT_HASH_KEY: .*32 bytes\n$/)
  })
  it('refuses to start without TRUSTED_PROXY', async () => {
    const { code, err } = await refusal({ TRUSTED_PROXY: '' })
    expect(code).toBe(1)
    expect(err).toBe('TRUSTED_PROXY: required in production\n')
  })
  it('refuses to start with FAKE_NOW set', async () => {
    const { code, err } = await refusal({ FAKE_NOW: '2026-12-12T08:30:00Z' })
    expect(code).toBe(1)
    expect(err).toBe('FAKE_NOW: refused in production\n')
  })
  it('starts in production with every value given, and stops on SIGTERM with exit 0', async () => {
    const dbPath = tempDbPath()
    const proc = child('../../dist/main.js', [], productionEnv(dbPath, { LOG_LEVEL: 'info' }))
    const listening = /Server listening at (http:\/\/127\.0\.0\.1:\d+)/.exec(await proc.line())
    expect(listening).not.toBeNull()
    const health = await fetch(`${listening?.[1] ?? ''}/healthz`)
    expect(await health.text()).toBe('ok')
    proc.proc.kill('SIGTERM')
    expect(await proc.exit).toBe(0)
    expect(proc.stderr()).toBe('')
  })
})

describe('http: shutdown (standards section 11 item 3)', () => {
  it('on SIGTERM finishes the request in flight, closes the database and exits 0', async () => {
    const dbPath = tempDbPath()
    const proc = child('serve.mjs', [FIXTURE_OUT, dbPath])
    const port = Number(await proc.line())
    const started = performance.now()
    const response = fetch(`http://127.0.0.1:${String(port)}/slow/`)
    expect(await proc.line()).toBe('started')
    proc.proc.kill('SIGTERM')
    const res = await response
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('done')
    expect(await proc.exit).toBe(0)
    expect(performance.now() - started).toBeLessThan(10_000)
    // Closed cleanly: the write-ahead file was checkpointed into the database and removed.
    expect(existsSync(`${dbPath}-wal`) ? statSync(`${dbPath}-wal`).size : 0).toBe(0)
    const db = openDatabase(dbPath)
    expect(countAttempts(db, 'booking', 'in-flight', 0)).toBe(1)
    closeDatabase(db)
    await expect(fetch(`http://127.0.0.1:${String(port)}/`)).rejects.toThrow()
  })
})
