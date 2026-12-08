// An app over the fixture OUT_DIR with a stub renderer that records each view model (standards 8).
import { Writable } from 'node:stream'
import type { Lang, Renderer } from '@clinic/shared'
import { FIXED_NOW, testConfig } from '@clinic/shared/fixtures'
import type { FastifyInstance } from 'fastify'
import { fixedClock } from '../../src/clock.js'
import { closeDatabase, openDatabase, type Db } from '../../src/db/index.js'
import { createApp } from '../../src/http/app.js'
import { readManifest } from '../../src/http/manifest.js'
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
    requestDone: record('requestDone'),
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
}

export async function testApp(
  extend: (app: FastifyInstance) => void = () => undefined,
): Promise<TestApp> {
  const calls: Rendered[] = []
  const logs: string[] = []
  const logStream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      logs.push(chunk.toString())
      done()
    },
  })
  const db = openDatabase(tempDbPath())
  const app = await createApp({
    config: testConfig('sample'),
    clock: fixedClock(Date.parse(FIXED_NOW)),
    db,
    renderer: stubRenderer(calls),
    manifest: readManifest(FIXTURE_OUT),
    logLevel: 'info',
    logStream,
  })
  extend(app)
  await app.ready()
  onTestFinished(async () => {
    await app.close()
    closeDatabase(db)
  })
  return { app, db, calls, logs }
}
