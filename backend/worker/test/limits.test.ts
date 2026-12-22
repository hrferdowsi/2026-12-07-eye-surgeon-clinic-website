// Ported from backend/test/limits.test.ts (cr-7-T3) on local D1. The trusted-proxy cases have no
// counterpart: on Cloudflare the address is CF-Connecting-IP (test/client.test.ts); the cases
// through a request use it, and DEV_CLIENT_HEADER outside production.
import { FIXED_NOW, PHONES, testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { seconds } from '@clinic/backend/pure'
import { hmacKey } from '../src/bytes.js'
import { clientSubject, phoneSubject } from '../src/client.js'
import { answer } from '../src/http/respond.js'
import type { RouteTable } from '../src/http/routes.js'
import {
  isLimited,
  limitWindows,
  pruneAttempts,
  recordAttempt,
  takeAttempt,
} from '../src/limits.js'
import { rows } from './helpers/forms.js'
import { testWorker, useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const NOW = seconds(FIXED_NOW)
const windows = limitWindows(testConfig('sample'))
const key = () => hmacKey(new Uint8Array(32).fill(9))

/** A route that takes one place of a 1-an-hour limit for the request's client. */
const limitRoute = (routes: RouteTable) => {
  routes.get('/test-limit/', async ({ ctx }) => {
    const ok = await takeAttempt(ctx.db, ctx.now, 'booking', await ctx.client(), {
      max: 1,
      seconds: 3600,
    })
    return answer(200, JSON.stringify({ ok }), { 'content-type': 'application/json' })
  })
}

describe('limits: the client subject through a request (standards 11.1, 13f)', () => {
  it('two CF-Connecting-IP addresses get two limits', async () => {
    const { app } = await testWorker(d1(), { extend: limitRoute })
    const send = (address: string) => app.inject({ url: '/test-limit/', remoteAddress: address })
    expect((await send('198.51.100.1')).json()).toEqual({ ok: true })
    expect((await send('198.51.100.2')).json()).toEqual({ ok: true })
    expect((await send('198.51.100.1')).json()).toEqual({ ok: false })
  })

  it('outside production DEV_CLIENT_HEADER names the address; without it the header is ignored', async () => {
    const dev = await testWorker(d1(), {
      extend: limitRoute,
      env: { DEV_CLIENT_HEADER: 'x-forwarded-for' },
    })
    const send = (forwarded: string) =>
      dev.app.inject({
        url: '/test-limit/',
        remoteAddress: '10.0.0.2',
        headers: { 'x-forwarded-for': forwarded },
      })
    expect((await send('198.51.100.1')).json()).toEqual({ ok: true })
    expect((await send('198.51.100.2')).json()).toEqual({ ok: true })
    expect((await send('198.51.100.1')).json()).toEqual({ ok: false })

    const plain = await testWorker(d1(), { extend: limitRoute })
    const again = (forwarded: string) =>
      plain.app.inject({
        url: '/test-limit/',
        remoteAddress: '10.0.0.2',
        headers: { 'x-forwarded-for': forwarded },
      })
    expect((await again('198.51.100.1')).json()).toEqual({ ok: true })
    expect((await again('198.51.100.2')).json()).toEqual({ ok: false })
  })
})

describe('limits: attempts (R26, R27, R30; D8)', () => {
  it('R26: thirty booking attempts from one client in an hour pass, the thirty-first is refused; limits outlive the isolate', async () => {
    const { db } = await testWorker(d1())
    const subject = await clientSubject(await key(), '198.51.100.1')
    for (let i = 0; i < 10; i++) {
      expect(await takeAttempt(db, NOW, 'booking', subject, windows.booking)).toBe(true)
    }
    // A second isolate on the same D1 sees the same count.
    const other = await testWorker(d1(), { keepDb: true })
    for (let i = 10; i < 30; i++) {
      expect(await takeAttempt(other.db, NOW, 'booking', subject, windows.booking)).toBe(true)
    }
    expect(await takeAttempt(other.db, NOW, 'booking', subject, windows.booking)).toBe(false)
    expect(await takeAttempt(other.db, NOW, 'request', subject, windows.request)).toBe(true)
    const elsewhere = await clientSubject(await key(), '198.51.100.2')
    expect(await takeAttempt(other.db, NOW, 'booking', elsewhere, windows.booking)).toBe(true)
    // An hour later the window has moved on.
    expect(await takeAttempt(other.db, NOW + 3600, 'booking', subject, windows.booking)).toBe(true)
  })

  it('R27: after 5 wrong tries in 15 minutes a client and a phone number are limited', async () => {
    const { db } = await testWorker(d1())
    const client = await clientSubject(await key(), '198.51.100.1')
    const phone = await phoneSubject(await key(), PHONES.mobile)
    for (let i = 0; i < 5; i++) {
      expect(await isLimited(db, NOW, 'check', phone, windows.check)).toBe(false)
      await recordAttempt(db, NOW, 'check', client)
      await recordAttempt(db, NOW, 'check', phone)
    }
    expect(await isLimited(db, NOW, 'check', client, windows.check)).toBe(true)
    expect(await isLimited(db, NOW, 'check', phone, windows.check)).toBe(true)
    expect(await isLimited(db, NOW + 15 * 60, 'check', phone, windows.check)).toBe(false)
  })

  it('R37a: stores no client address and no phone number, only the keyed hash', async () => {
    const { db } = await testWorker(d1())
    const subject = await clientSubject(await key(), '198.51.100.123')
    const phone = await phoneSubject(await key(), PHONES.mobile)
    await takeAttempt(db, NOW, 'booking', subject, windows.booking)
    await recordAttempt(db, NOW, 'check', phone)
    const stored = await rows<{ subject: string }>(db, 'SELECT subject FROM attempt ORDER BY id')
    expect(stored.map((r) => r.subject)).toEqual([subject, phone])
    for (const plain of ['198.51.100.123', PHONES.mobile, PHONES.mobile.slice(1)]) {
      expect(JSON.stringify(stored)).not.toContain(plain)
    }
  })

  it('the clean-up deletes attempts older than a day', async () => {
    const { db } = await testWorker(d1())
    await recordAttempt(db, NOW - 86_401, 'booking', 'old')
    await recordAttempt(db, NOW - 3600, 'booking', 'recent')
    expect(await pruneAttempts(db, NOW)).toBe(1)
    expect(await rows<{ subject: string }>(db, 'SELECT subject FROM attempt')).toEqual([
      { subject: 'recent' },
    ])
  })
})
