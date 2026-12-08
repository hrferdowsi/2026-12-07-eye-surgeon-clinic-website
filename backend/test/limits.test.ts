import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { FIXED_NOW, PHONES, testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { fixedClock } from '../src/clock.js'
import { closeDatabase, openDatabase } from '../src/db/index.js'
import {
  clientAddress,
  clientSubject,
  isLimited,
  limitWindows,
  phoneSubject,
  pruneAttempts,
  recordAttempt,
  takeAttempt,
  trustedProxy,
} from '../src/limits/index.js'
import { testApp } from './helpers/app.js'
import { tempDbPath } from './helpers/tmp.js'

const KEY = randomBytes(32)
const NOW = Date.parse(FIXED_NOW)
const clock = fixedClock(NOW)
const windows = limitWindows(testConfig('sample'))
const PROXY = trustedProxy('10.0.0.2')

describe('limits: the client subject (standards section 11 item 1)', () => {
  it('gives two forwarded addresses two subjects, and ignores the header from an untrusted socket', () => {
    const a = clientAddress('10.0.0.2', '198.51.100.1', PROXY)
    const b = clientAddress('10.0.0.2', '198.51.100.2', PROXY)
    expect([a, b]).toEqual(['198.51.100.1', '198.51.100.2'])
    expect(clientSubject(KEY, a)).not.toBe(clientSubject(KEY, b))
    expect(clientAddress('203.0.113.9', '198.51.100.1', PROXY)).toBe('203.0.113.9')
    expect(clientAddress('10.0.0.2', '198.51.100.1', null)).toBe('10.0.0.2')
    // The proxy appends the address it saw; anything to its left was written by the client.
    expect(clientAddress('10.0.0.2', '1.2.3.4, 198.51.100.7', PROXY)).toBe('198.51.100.7')
    expect(clientAddress('::ffff:10.0.0.2', ['1.2.3.4', '198.51.100.7'], PROXY)).toBe(
      '198.51.100.7',
    )
    expect(clientAddress('10.0.0.2', 'not-an-address', PROXY)).toBe('10.0.0.2')
  })

  it('shares one subject inside an IPv6 /64 and separates the next /64; IPv4-mapped is IPv4', () => {
    const one = clientSubject(KEY, '2001:db8:1:2::1')
    expect(clientSubject(KEY, '2001:db8:1:2:ffff:ffff:ffff:ffff')).toBe(one)
    expect(clientSubject(KEY, '2001:0db8:0001:0002:0:0:0:9')).toBe(one)
    expect(clientSubject(KEY, '2001:db8:1:3::1')).not.toBe(one)
    expect(clientSubject(KEY, '::ffff:198.51.100.1')).toBe(clientSubject(KEY, '198.51.100.1'))
    expect(clientSubject(KEY, '198.51.100.1')).not.toBe(clientSubject(KEY, '198.51.100.2'))
  })

  it('matches a CIDR proxy and refuses a malformed one', () => {
    expect(trustedProxy('10.0.0.0/24')?.matches('10.0.0.200')).toBe(true)
    expect(trustedProxy('fd00::/8')?.matches('fd12::1')).toBe(true)
    expect(trustedProxy('10.0.0.0/24')?.matches('10.0.1.1')).toBe(false)
    expect(trustedProxy('10.0.0.0/24/1')).toBeNull()
    expect(trustedProxy('10.0.0.300')).toBeNull()
  })

  it('changing the key changes every subject, client and phone alike', () => {
    const other = randomBytes(32)
    expect(clientSubject(other, '198.51.100.1')).not.toBe(clientSubject(KEY, '198.51.100.1'))
    expect(phoneSubject(other, PHONES.mobile)).not.toBe(phoneSubject(KEY, PHONES.mobile))
    expect(phoneSubject(KEY, PHONES.mobile)).not.toBe(clientSubject(KEY, PHONES.mobile))
  })

  it('two forwarded addresses get two limits through a request', async () => {
    const { app, db } = await testApp((a) => {
      a.get('/test-limit/', (request, reply) => {
        const address = clientAddress(
          request.socket.remoteAddress ?? '',
          request.headers['x-forwarded-for'],
          PROXY,
        )
        const subject = clientSubject(KEY, address)
        return reply.send({
          ok: takeAttempt(db, clock, 'booking', subject, { max: 1, seconds: 3600 }),
        })
      })
    })
    const send = (forwarded: string) =>
      app.inject({
        url: '/test-limit/',
        remoteAddress: '10.0.0.2',
        headers: { 'x-forwarded-for': forwarded },
      })
    expect((await send('198.51.100.1')).json()).toEqual({ ok: true })
    expect((await send('198.51.100.2')).json()).toEqual({ ok: true })
    expect((await send('198.51.100.1')).json()).toEqual({ ok: false })
  })
})

describe('limits: attempts (R26, R27, R30; D8)', () => {
  it('R26: thirty booking attempts from one client in an hour pass, the thirty-first is refused; limits survive a restart', () => {
    const path = tempDbPath()
    let db = openDatabase(path)
    const subject = clientSubject(KEY, '198.51.100.1')
    for (let i = 0; i < 10; i++) {
      expect(takeAttempt(db, clock, 'booking', subject, windows.booking)).toBe(true)
    }
    closeDatabase(db)
    db = openDatabase(path)
    for (let i = 10; i < 30; i++) {
      expect(takeAttempt(db, clock, 'booking', subject, windows.booking)).toBe(true)
    }
    expect(takeAttempt(db, clock, 'booking', subject, windows.booking)).toBe(false)
    expect(takeAttempt(db, clock, 'request', subject, windows.request)).toBe(true)
    expect(
      takeAttempt(db, clock, 'booking', clientSubject(KEY, '198.51.100.2'), windows.booking),
    ).toBe(true)
    // An hour later the window has moved on.
    expect(takeAttempt(db, fixedClock(NOW + 3600_000), 'booking', subject, windows.booking)).toBe(
      true,
    )
    closeDatabase(db)
  })

  it('R27: after 5 wrong tries in 15 minutes a client and a phone number are limited', () => {
    const db = openDatabase(tempDbPath())
    const client = clientSubject(KEY, '198.51.100.1')
    const phone = phoneSubject(KEY, PHONES.mobile)
    for (let i = 0; i < 5; i++) {
      expect(isLimited(db, clock, 'check', phone, windows.check)).toBe(false)
      recordAttempt(db, clock, 'check', client)
      recordAttempt(db, clock, 'check', phone)
    }
    expect(isLimited(db, clock, 'check', client, windows.check)).toBe(true)
    expect(isLimited(db, clock, 'check', phone, windows.check)).toBe(true)
    expect(isLimited(db, fixedClock(NOW + 15 * 60_000), 'check', phone, windows.check)).toBe(false)
    closeDatabase(db)
  })

  it('R37a: stores no client address and no phone number, only the keyed hash', () => {
    const path = tempDbPath()
    const db = openDatabase(path)
    const subject = clientSubject(KEY, '198.51.100.123')
    takeAttempt(db, clock, 'booking', subject, windows.booking)
    recordAttempt(db, clock, 'check', phoneSubject(KEY, PHONES.mobile))
    const rows = db.prepare<[], { subject: string }>('SELECT subject FROM attempt').all()
    expect(rows.map((r) => r.subject)).toEqual([subject, phoneSubject(KEY, PHONES.mobile)])
    closeDatabase(db)
    const bytes = readFileSync(path).toString('latin1')
    for (const plain of ['198.51.100.123', PHONES.mobile, PHONES.mobile.slice(1)]) {
      expect(bytes).not.toContain(plain)
    }
  })

  it('the clean-up deletes attempts older than a day', () => {
    const db = openDatabase(tempDbPath())
    recordAttempt(db, fixedClock(NOW - 86_401_000), 'booking', 'old')
    recordAttempt(db, fixedClock(NOW - 3600_000), 'booking', 'recent')
    expect(pruneAttempts(db, clock)).toBe(1)
    const rows = db.prepare<[], { subject: string }>('SELECT subject FROM attempt').all()
    expect(rows).toEqual([{ subject: 'recent' }])
    closeDatabase(db)
  })
})
