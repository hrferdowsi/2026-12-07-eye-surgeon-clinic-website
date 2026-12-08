// The environment (standards section 4). A wrong or missing value stops the process with one line
// naming the variable; nothing falls back silently.
import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import { parseFakeNow } from './clock.js'
import { trustedProxy, type TrustedProxy } from './limits/client.js'

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const
export type LogLevel = (typeof LOG_LEVELS)[number]

export interface Env {
  production: boolean
  host: string
  port: number
  outDir: string
  databasePath: string
  backupDir: string
  clientHashKey: Buffer
  trustedProxy: TrustedProxy | null
  fakeNow: number | null
  logLevel: LogLevel
}

export class EnvError extends Error {
  constructor(variable: string, problem: string) {
    super(`${variable}: ${problem}`)
    this.name = 'EnvError'
  }
}

const KEY_BYTES = 32

function value(env: NodeJS.ProcessEnv, name: string): string | null {
  const v = env[name]?.trim()
  return v === undefined || v === '' ? null : v
}

function clientHashKey(raw: string | null, production: boolean): Buffer {
  if (raw === null) {
    if (production) throw new EnvError('CLIENT_HASH_KEY', 'required in production')
    return randomBytes(KEY_BYTES)
  }
  const key = /^[A-Za-z0-9+/_-]+={0,2}$/.test(raw) ? Buffer.from(raw, 'base64') : Buffer.alloc(0)
  if (key.length < KEY_BYTES) {
    throw new EnvError('CLIENT_HASH_KEY', `must be base64 of at least ${String(KEY_BYTES)} bytes`)
  }
  return key
}

/** DATABASE_PATH alone, for the commands that need only the database (standards section 4). */
export function databasePathOf(env: NodeJS.ProcessEnv): string {
  return resolve(value(env, 'DATABASE_PATH') ?? 'data/clinic.db')
}

export interface CommandEnv {
  outDir: string
  databasePath: string
  backupDir: string
  fakeNow: number | null
}

/** What the backup and clean-up commands read: paths and, outside production, FAKE_NOW. */
export function readCommandEnv(env: NodeJS.ProcessEnv): CommandEnv {
  const fakeText = value(env, 'FAKE_NOW')
  if (fakeText !== null && value(env, 'NODE_ENV') === 'production') {
    throw new EnvError('FAKE_NOW', 'refused in production')
  }
  const fakeNow = fakeText === null ? null : parseFakeNow(fakeText)
  if (fakeText !== null && fakeNow === null) {
    throw new EnvError('FAKE_NOW', 'must be an ISO 8601 instant with its offset')
  }
  return {
    outDir: resolve(value(env, 'OUT_DIR') ?? 'out'),
    databasePath: databasePathOf(env),
    backupDir: resolve(value(env, 'BACKUP_DIR') ?? 'data/backups'),
    fakeNow,
  }
}

/** Reads and checks every variable the server uses. Throws EnvError on the first fault. */
export function readEnv(env: NodeJS.ProcessEnv): Env {
  const nodeEnv = value(env, 'NODE_ENV') ?? 'development'
  if (!['production', 'development', 'test'].includes(nodeEnv)) {
    throw new EnvError('NODE_ENV', 'must be production, development or test')
  }
  const production = nodeEnv === 'production'

  const portText = value(env, 'PORT') ?? '3000'
  const port = Number(portText)
  if (!/^\d{1,5}$/.test(portText) || port > 65_535) {
    throw new EnvError('PORT', 'must be a whole number from 0 to 65535')
  }

  const proxyText = value(env, 'TRUSTED_PROXY')
  const proxy = proxyText === null ? null : trustedProxy(proxyText)
  if (proxyText !== null && proxy === null) {
    throw new EnvError('TRUSTED_PROXY', 'must be an IP address or a CIDR block')
  }
  if (production && proxy === null) throw new EnvError('TRUSTED_PROXY', 'required in production')

  const fakeText = value(env, 'FAKE_NOW')
  if (fakeText !== null && production) throw new EnvError('FAKE_NOW', 'refused in production')
  const fakeNow = fakeText === null ? null : parseFakeNow(fakeText)
  if (fakeText !== null && fakeNow === null) {
    throw new EnvError('FAKE_NOW', 'must be an ISO 8601 instant with its offset')
  }

  const level = value(env, 'LOG_LEVEL') ?? 'info'
  const logLevel = LOG_LEVELS.find((l) => l === level)
  if (logLevel === undefined)
    throw new EnvError('LOG_LEVEL', `must be one of ${LOG_LEVELS.join(', ')}`)

  return {
    production,
    host: value(env, 'HOST') ?? '127.0.0.1',
    port,
    outDir: resolve(value(env, 'OUT_DIR') ?? 'out'),
    databasePath: databasePathOf(env),
    backupDir: resolve(value(env, 'BACKUP_DIR') ?? 'data/backups'),
    clientHashKey: clientHashKey(value(env, 'CLIENT_HASH_KEY'), production),
    trustedProxy: proxy,
    fakeNow,
    logLevel,
  }
}
