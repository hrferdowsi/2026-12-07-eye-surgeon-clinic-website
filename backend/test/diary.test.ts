import { fromSlotValue, type SiteConfig } from '@clinic/shared'
import { FIXED_NOW, PHONES, SLOT, TOKEN, TOKEN_2, testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { fixedClock } from '../src/clock.js'
import {
  cancelBooking,
  closeDatabase,
  insertBooking,
  insertClosure,
  openDatabase,
  type Db,
} from '../src/db/index.js'
import { book, calendar, freeSlots, type BookResult } from '../src/diary/index.js'
import { bookingData } from './helpers/booking.js'
import { child } from './helpers/children.js'
import { addMinutes, configClosingAt, dayTimes } from './helpers/hours.js'
import { bookingRow } from './helpers/rows.js'
import { tempDbPath } from './helpers/tmp.js'

const s = (slot: string): number => {
  const instant = fromSlotValue(slot)
  if (instant === null) throw new Error(`bad slot ${slot}`)
  return Date.parse(instant) / 1000
}
/** Saturday 12 December 2026, 15:00 Tehran: today's times before 17:00 are inside 2 hours. */
const AT_1500 = fixedClock(Date.parse('2026-12-12T11:30:00Z'))
const AT_NOON = fixedClock(Date.parse(FIXED_NOW))

function freshDb(): Db {
  const db = openDatabase(tempDbPath())
  return db
}

function close(db: Db, from: string, to: string): void {
  insertClosure(db, {
    starts_at: s(from),
    ends_at: s(to),
    note: 'staff only',
    created_by: null,
    created_at: s(from) - 86_400,
  })
}

const kind = (r: BookResult) => r.kind

describe('diary: free times (business-plan section 4 C)', () => {
  it('R20: the free times are the grid minus booked, closed, past, inside-2-hours and beyond-45-days times', () => {
    const config = testConfig('sample')
    const db = freshDb()
    insertBooking(db, bookingRow(s('2026-12-12T17:30')))
    cancelBooking(db, insertBooking(db, bookingRow(s('2026-12-19T16:00'))), 'staff', 0)
    close(db, '2026-12-14T00:00', '2026-12-15T00:00')
    close(db, '2026-12-21T17:00', '2026-12-21T18:00')

    const cal = calendar(db, config, AT_1500)
    expect(cal.mode).toBe('times')
    expect(cal.requestFirstCause).toBeNull()
    expect(cal.nextFree?.value).toBe('2026-12-12T17:00')
    expect(cal.nextFree?.startsAt).toBe('2026-12-12T13:30:00Z')

    const days = cal.weeks.flatMap((w) => w.days)
    // 20 office days (Sat, Mon, Wed) from 12 Dec to 26 Jan, the 45-day limit; 25 Jan is the last.
    expect(days).toHaveLength(20)
    expect(days[0]?.date).toBe('2026-12-12')
    expect(days.at(-1)?.date).toBe('2027-01-25')
    expect(cal.weeks).toHaveLength(7)
    expect(cal.weeks[0]?.days.map((d) => d.date)).toEqual([
      '2026-12-12',
      '2026-12-14',
      '2026-12-16',
    ])

    // AT_1500 is 15:00, so the first time that can be booked today is hours_before later.
    const earliest = addMinutes('15:00', config.booking.hours_before * 60)
    const times = dayTimes(config)
    const today = days[0]
    expect(today?.slots.map((x) => x.value)).toEqual(
      times.filter((t) => t >= earliest).map((t) => `2026-12-12T${t}`),
    )
    expect(today?.slots.find((x) => x.value === '2026-12-12T17:30')?.state).toBe('taken')
    expect(days[1]).toEqual({ date: '2026-12-14', state: 'closed', slots: [] })
    const partly = days.find((d) => d.date === '2026-12-21')
    expect(partly?.state).toBe('open')
    const spanned = times.filter((t) => t >= '17:00' && t < '18:00').map((t) => `2026-12-21T${t}`)
    expect(spanned.length).toBeGreaterThan(0)
    expect(partly?.slots.filter((x) => x.state === 'taken').map((x) => x.value)).toEqual(spanned)
    expect(days.find((d) => d.date === '2026-12-19')?.slots[0]?.state).toBe('free')
    // Every grid time of the 20 days, minus those inside 2 hours, 1 booked, the closed day and the closed span.
    const insideLimit = times.filter((t) => t < earliest).length
    expect(freeSlots(days)).toHaveLength(
      20 * times.length - insideLimit - 1 - times.length - spanned.length,
    )
    closeDatabase(db)
  })

  it('R20: a booking made under an older time length blocks every grid time it overlaps', () => {
    const config = testConfig('sample')
    const db = freshDb()
    insertBooking(db, bookingRow(s('2026-12-16T18:00'), { ends_at: s('2026-12-16T18:30') }))
    insertBooking(db, bookingRow(s('2026-12-19T18:40'), { ends_at: s('2026-12-19T18:55') }))
    const days = calendar(db, config, AT_NOON).weeks.flatMap((w) => w.days)
    const taken = (date: string) =>
      days
        .find((d) => d.date === date)
        ?.slots.filter((x) => x.state === 'taken')
        .map((x) => x.value)
    expect(taken('2026-12-16')).toEqual(['2026-12-16T18:00', '2026-12-16T18:15'])
    expect(taken('2026-12-19')).toEqual(['2026-12-19T18:30', '2026-12-19T18:45'])
    const result = book(
      db,
      config,
      AT_NOON,
      bookingData(config, { slot: '2026-12-16T18:15', tel: PHONES.mobile3 }),
      'fa',
    )
    expect(result.kind).toBe('taken')
    closeDatabase(db)
  })

  it('R20a: with closing at 19:30 an open day offers 14 times, the last at 19:15', () => {
    const config = configClosingAt('19:30')
    const db = freshDb()
    const day = calendar(db, config, AT_NOON)
      .weeks.flatMap((w) => w.days)
      .find((d) => d.date === '2026-12-12')
    expect(day?.slots).toHaveLength(14)
    expect(day?.slots[0]?.value).toBe(`2026-12-12T${config.hours.opens}`)
    expect(day?.slots.at(-1)?.value).toBe('2026-12-12T19:15')
    expect(dayTimes(config)).toHaveLength(14)
    closeDatabase(db)
  })

  it('R20a: with closing at 19:30 a booking for 19:15 is accepted and one for 19:30 is refused as outside hours', () => {
    const config = configClosingAt('19:30')
    const db = freshDb()
    // 2026-12-19 is a Saturday, 7 days after FIXED_NOW: outside the 2-hour rule.
    const last = book(db, config, AT_NOON, bookingData(config, { slot: '2026-12-19T19:15' }), 'en')
    expect(last.kind).toBe('booked')
    const atClosing = book(
      db,
      config,
      AT_NOON,
      bookingData(config, { slot: '2026-12-19T19:30', form_token: '', tel: PHONES.mobile2 }),
      'en',
    )
    expect(atClosing.kind).toBe('taken')
    const count = db.prepare<[], { n: number }>('SELECT count(*) AS n FROM booking').get()
    expect(count?.n).toBe(1)
    closeDatabase(db)
  })

  it('R25d: with nothing free in 45 days the request form leads, cause none_free', () => {
    const config = testConfig('sample')
    const db = freshDb()
    close(db, '2026-12-12T00:00', '2027-02-01T00:00')
    const cal = calendar(db, config, AT_NOON)
    expect(cal).toMatchObject({
      mode: 'request_first',
      requestFirstCause: 'none_free',
      nextFree: null,
    })
    expect(cal.weeks.flatMap((w) => w.days).every((d) => d.state === 'closed')).toBe(true)
    closeDatabase(db)
  })

  it('R26a: at the daily ceiling the request form leads, cause paused, staff bookings not counted', () => {
    const config = testConfig('ceiling2')
    const db = freshDb()
    const now = Date.parse(FIXED_NOW) / 1000
    insertBooking(db, bookingRow(s('2026-12-14T16:00'), { source: 'staff', created_at: now - 60 }))
    insertBooking(db, bookingRow(s('2026-12-14T16:15'), { source: 'staff', created_at: now - 60 }))
    insertBooking(db, bookingRow(s('2026-12-14T16:30'), { created_at: now - 86_400 }))
    expect(calendar(db, config, AT_NOON).mode).toBe('times')
    insertBooking(db, bookingRow(s('2026-12-14T16:45'), { created_at: now - 60 }))
    cancelBooking(
      db,
      insertBooking(db, bookingRow(s('2026-12-14T17:00'), { created_at: now - 60 })),
      'patient',
      now,
    )
    const cal = calendar(db, config, AT_NOON)
    expect(cal).toMatchObject({ mode: 'request_first', requestFirstCause: 'paused' })
    expect(cal.nextFree).not.toBeNull()
    closeDatabase(db)
  })
})

describe('diary: book()', () => {
  it('criterion 6: books a free time once and refuses times outside hours, past, closed or too far', () => {
    const config = testConfig('sample')
    const db = freshDb()
    const first = book(db, config, AT_1500, bookingData(config, { slot: SLOT }), 'en')
    expect(first).toMatchObject({ kind: 'booked', repeat: false })
    if (first.kind !== 'booked') throw new Error('not booked')
    expect(first.viewKey).toMatch(/^[A-Za-z0-9_-]{22}$/)
    const row = db
      .prepare<
        [],
        {
          reference: string
          starts_at: number
          ends_at: number
          phone: string
          lang: string
          age: number | null
          form_token: string
        }
      >('SELECT reference, starts_at, ends_at, phone, lang, age, form_token FROM booking')
      .get()
    expect(row?.reference).toMatch(/^[1-9]\d{7}$/)
    expect(row).toMatchObject({
      starts_at: s(SLOT),
      ends_at: s(SLOT) + 900,
      phone: PHONES.mobile,
      lang: 'en',
      age: 8,
      form_token: TOKEN,
    })
    close(db, '2026-12-16T16:00', '2026-12-16T17:00')
    for (const slot of [
      `2026-12-14T${addMinutes(config.hours.opens, -config.booking.slot_minutes)}`, // before opening
      `2026-12-14T${config.hours.closes}`, // at closing
      '2026-12-14T16:05', // off the grid
      '2026-12-13T16:00', // not an office day
      '2026-12-09T16:00', // past
      '2026-12-12T16:45', // inside 2 hours
      '2026-12-16T16:30', // closed
      '2027-01-27T16:00', // beyond 45 days
    ]) {
      const result = book(
        db,
        config,
        AT_1500,
        bookingData(config, { slot, form_token: '', tel: PHONES.mobile2 }),
        'fa',
      )
      expect(result.kind, slot).toBe('taken')
    }
    expect(
      book(
        db,
        config,
        AT_1500,
        bookingData(config, { slot: '2026-12-12T17:00', form_token: '', tel: PHONES.mobile2 }),
        'fa',
      ).kind,
    ).toBe('booked')
    expect(
      book(
        db,
        config,
        AT_1500,
        bookingData(config, {
          slot: `2027-01-25T${dayTimes(config).at(-1) ?? ''}`,
          form_token: '',
          tel: PHONES.mobile3,
        }),
        'fa',
      ).kind,
    ).toBe('booked')
    closeDatabase(db)
  })

  it('criterion 6: two processes booking one time at one signal give one booking and one taken', async () => {
    const path = tempDbPath()
    closeDatabase(openDatabase(path))
    const a = child('book-race.mjs', [path, SLOT, PHONES.mobile, TOKEN])
    const b = child('book-race.mjs', [path, SLOT, PHONES.mobile2, TOKEN_2])
    expect([await a.line(), await b.line()]).toEqual(['ready', 'ready'])
    a.proc.stdin.write('go\n')
    b.proc.stdin.write('go\n')
    const results = [await a.line(), await b.line()].sort()
    expect(results).toEqual(['booked', 'taken'])
    expect([await a.exit, await b.exit]).toEqual([0, 0])
    const db = openDatabase(path)
    const n = db
      .prepare<[number], { n: number }>('SELECT count(*) AS n FROM booking WHERE starts_at = ?')
      .get(s(SLOT))
    expect(n?.n).toBe(1)
    closeDatabase(db)
  })

  it('state 04: a taken time comes with the three nearest free times', () => {
    const config = testConfig('sample')
    const db = freshDb()
    insertBooking(db, bookingRow(s('2026-12-14T17:00')))
    insertBooking(db, bookingRow(s('2026-12-14T17:15'), { phone: PHONES.foreign }))
    const result = book(
      db,
      config,
      AT_NOON,
      bookingData(config, { slot: '2026-12-14T17:00' }),
      'fa',
    )
    expect(result.kind).toBe('taken')
    if (result.kind !== 'taken') throw new Error('not taken')
    expect(result.nearest.map((x) => x.value)).toEqual([
      '2026-12-14T16:45',
      '2026-12-14T16:30',
      '2026-12-14T17:30',
    ])
    closeDatabase(db)
  })

  it('R25b, D5: the same token and time returns the first booking; another time gets token_reused', () => {
    const config = testConfig('sample')
    const db = freshDb()
    const first = book(db, config, AT_NOON, bookingData(config), 'fa')
    if (first.kind !== 'booked') throw new Error('not booked')
    expect(book(db, config, AT_NOON, bookingData(config), 'fa')).toEqual({
      kind: 'booked',
      id: first.id,
      viewKey: first.viewKey,
      repeat: true,
    })
    expect(
      book(db, config, AT_NOON, bookingData(config, { slot: '2026-12-14T17:00' }), 'fa'),
    ).toEqual({
      kind: 'token_reused',
      earlierViewKey: first.viewKey,
    })
    const count = db.prepare<[], { n: number }>('SELECT count(*) AS n FROM booking').get()
    expect(count?.n).toBe(1)
    closeDatabase(db)
  })

  it('R25: a fresh token with a booked time and the same phone gets taken, never that booking', () => {
    const config = testConfig('sample')
    const db = freshDb()
    const first = book(db, config, AT_NOON, bookingData(config), 'fa')
    if (first.kind !== 'booked') throw new Error('not booked')
    const again = book(db, config, AT_NOON, bookingData(config, { form_token: TOKEN_2 }), 'fa')
    expect(again.kind).toBe('taken')
    expect(JSON.stringify(again)).not.toContain(first.viewKey)
    const none = book(db, config, AT_NOON, bookingData(config, { form_token: '' }), 'fa')
    expect(none.kind).toBe('taken')
    closeDatabase(db)
  })

  it('R26: a third upcoming booking for one number is refused; cancelled and past ones do not count', () => {
    const config = testConfig('sample')
    const db = freshDb()
    const now = Date.parse(FIXED_NOW) / 1000
    insertBooking(db, bookingRow(s('2026-12-09T16:00'), { created_at: now - 7 * 86_400 }))
    cancelBooking(db, insertBooking(db, bookingRow(s('2026-12-16T16:00'))), 'patient', 0)
    const asNumber = (slot: string, token: string) =>
      book(
        db,
        config,
        AT_NOON,
        bookingData(config, { slot, form_token: token, tel: '۰۹۱۲۰۰۰۰۰۱۱' }),
        'fa',
      )
    expect(asNumber('2026-12-14T16:00', 'token-r26-000000001').kind).toBe('booked')
    expect(asNumber('2026-12-14T16:15', 'token-r26-000000002').kind).toBe('booked')
    expect(asNumber('2026-12-14T16:30', 'token-r26-000000003').kind).toBe('phone_limit')
    expect(
      book(
        db,
        config,
        AT_NOON,
        bookingData(config, { slot: '2026-12-14T16:30', form_token: '', tel: PHONES.mobile2 }),
        'fa',
      ).kind,
    ).toBe('booked')
    closeDatabase(db)
  })

  it('R26a: over the daily ceiling a web booking is refused; staff bookings are not counted', () => {
    const config = testConfig('ceiling2')
    const db = freshDb()
    const now = Date.parse(FIXED_NOW) / 1000
    insertBooking(db, bookingRow(s('2026-12-16T16:00'), { source: 'staff', created_at: now }))
    const web = (slot: string, tel: string) =>
      book(db, config, AT_NOON, bookingData(config, { slot, form_token: '', tel }), 'fa')
    expect(web('2026-12-14T16:00', PHONES.mobile).kind).toBe('booked')
    expect(web('2026-12-14T16:15', PHONES.mobile2).kind).toBe('booked')
    expect(web('2026-12-14T16:30', PHONES.mobile3).kind).toBe('paused')
    closeDatabase(db)
  })

  it('R13: with a minimum age a younger child is refused; that age and adults are booked', () => {
    const config = testConfig('minimumAge7')
    const db = freshDb()
    const at = (slot: string, over: Record<string, string>) =>
      book(db, config, AT_NOON, bookingData(config, { slot, form_token: '', ...over }), 'fa')
    expect(at('2026-12-14T16:00', { age: '6' }).kind).toBe('under_age')
    expect(at('2026-12-14T16:00', { age: '7' }).kind).toBe('booked')
    expect(at('2026-12-14T16:15', { child: 'no', age: '', tel: PHONES.mobile2 }).kind).toBe(
      'booked',
    )
    expect(
      book(
        db,
        testConfig('sample'),
        AT_NOON,
        bookingData(testConfig('sample'), {
          slot: '2026-12-14T16:30',
          form_token: '',
          age: '2',
          tel: PHONES.mobile3,
        }),
        'fa',
      ).kind,
    ).toBe('booked')
    closeDatabase(db)
  })

  it('rule 16: a body breaking two rules gets the earlier one', () => {
    const db = freshDb()
    const sample = testConfig('sample')
    const now = Date.parse(FIXED_NOW) / 1000
    const run = (config: SiteConfig, over: Record<string, string>) =>
      book(db, config, AT_NOON, bookingData(config, over), 'fa')
    // Two upcoming bookings for the number, then a taken time: phone_limit, not taken.
    insertBooking(db, bookingRow(s('2026-12-14T16:00')))
    insertBooking(db, bookingRow(s('2026-12-14T16:15')))
    expect(run(sample, { slot: '2026-12-14T16:00', form_token: '' }).kind).toBe('phone_limit')
    // Under age and the phone limit: under_age.
    expect(run(testConfig('minimumAge7'), { form_token: '', age: '3' }).kind).toBe('under_age')
    // The ceiling and the phone limit: paused.
    insertBooking(db, bookingRow(s('2026-12-16T16:00'), { phone: PHONES.foreign, created_at: now }))
    insertBooking(
      db,
      bookingRow(s('2026-12-16T16:15'), { phone: PHONES.foreign2, created_at: now }),
    )
    expect(run(testConfig('ceiling2'), { form_token: '' }).kind).toBe('paused')
    // A token that already booked another time: token_reused before any other rule.
    insertBooking(
      db,
      bookingRow(s('2026-12-19T16:00'), { form_token: TOKEN, view_key: 'earlier-view-key-00001' }),
    )
    expect(kind(run(testConfig('minimumAge7'), { age: '3' }))).toBe('token_reused')
    closeDatabase(db)
  })
})
