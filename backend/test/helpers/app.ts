// An app over the fixture OUT_DIR with a stub renderer that records each view model (standards 8).
import { Writable } from 'node:stream'
import type { Lang, Renderer, RequestDoneVM } from '@clinic/shared'
import { FIXED_NOW, testConfig, type ConfigVariant } from '@clinic/shared/fixtures'
import type { FastifyInstance } from 'fastify'
import type { Clock } from '../../src/clock.js'
import { closeDatabase, openDatabase, type Db } from '../../src/db/index.js'
import { createApp } from '../../src/http/app.js'
import { readManifest } from '../../src/http/manifest.js'
import { silentNotify, type Notify } from '../../src/notify/index.js'
import { onTestFinished } from 'vitest'
import { FIXTURE_OUT } from './fixture-out.js'
import { tempDbPath } from './tmp.js'

export interface Rendered {
  name: string
  vm: unknown
  lang: Lang
}

export function stubRenderer(calls: Rendered[]): Renderer {
  const record =
    (name: string) =>
    (vm: unknown, lang: Lang = 'fa'): string => {
      calls.push({ name, vm, lang })
      return `<!doctype html><html lang="${lang}"><body>${name}</body></html>`
    }
  return {
    booking: record('booking'),
    ticket: record('ticket'),
    visitIcs: record('visitIcs'),
    requestForm: record('requestForm'),
    // Like the real renderer: the call request's page exists in Persian and English only (R43).
    requestDone: (vm: RequestDoneVM, lang: Lang): string => {
      if (vm.kind === 'call' && lang !== 'fa' && lang !== 'en') {
        throw new Error(`${lang}: this page exists in Persian and English only`)
      }
      return record('requestDone')(vm, lang)
    },
    check: record('check'),
    error: record('error'),
    staff: {
      signIn: record('staff.signIn'),
      day: record('staff.day'),
      find: record('staff.find'),
      requests: record('staff.requests'),
      bookingForm: record('staff.bookingForm'),
      confirm: record('staff.confirm'),
      edit: record('staff.edit'),
      closures: record('staff.closures'),
      week: record('staff.week'),
    },
  }
}

export interface TestApp {
  app: FastifyInstance
  db: Db
  calls: Rendered[]
  logs: string[]
  /** Moves the app's clock; it starts at FIXED_NOW. */
  setNow(ms: number): void
}

export interface TestAppOptions {
  variant?: ConfigVariant
  notify?: Notify
  production?: boolean
  /** Shares a database file with another app (a second process, a restart). */
  db?: Db
  /** A build output other than the shared fixture. */
  outDir?: string
}

/** A movable clock (standards section 6: nothing reads the system time). */
function testClock(start: number): Clock & { set: (ms: number) => void } {
  let now = start
  return {
    now: () => now,
    set: (ms) => {
      now = ms
    },
  }
}

export const HASH_KEY = Buffer.alloc(32, 7)

export async function testApp(
  extend: (app: FastifyInstance) => void = () => undefined,
  options: TestAppOptions = {},
): Promise<TestApp> {
  const calls: Rendered[] = []
  const logs: string[] = []
  const logStream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      logs.push(chunk.toString())
      done()
    },
  })
  const db = options.db ?? openDatabase(tempDbPath())
  const clock = testClock(Date.parse(FIXED_NOW))
  const app = await createApp({
    config: testConfig(options.variant ?? 'sample'),
    clock,
    db,
    renderer: stubRenderer(calls),
    manifest: readManifest(options.outDir ?? FIXTURE_OUT),
    logLevel: 'info',
    logStream,
    clientHashKey: HASH_KEY,
    trustedProxy: null,
    production: options.production ?? false,
    notify: options.notify ?? silentNotify,
  })
  extend(app)
  await app.ready()
  onTestFinished(async () => {
    await app.close()
    closeDatabase(db)
  })
  return { app, db, calls, logs, setNow: clock.set }
}
