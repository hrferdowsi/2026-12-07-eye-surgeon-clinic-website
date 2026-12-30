// cr-11-T78: the plain searches (openapi.yaml Q17; R62, BA-54). Test data only.
import type { AdminActVM, StaffFindVM, StaffLinkVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { rows, run } from './helpers/forms.js'
import { insertPatient, portalAs } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, tehran } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

type Signed = Awaited<ReturnType<typeof portalAs>>

const last = (t: Signed, name: string): unknown => {
  const found = t.calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
}

async function record(t: Signed): Promise<number> {
  const p = await insertPatient(t.db, {
    number: '3800015',
    first: 'Sample',
    last: 'Searched',
    key: 'samplesearched',
  })
  await run(t.db, `UPDATE patient SET mobile = '+989120000012' WHERE id = ${String(p)}`)
  return p
}
const booking = (t: Signed) => insertBooking(t.db, bookingRow(tehran('2026-12-14T16:00'), {}))

describe('cr-11-T78: a plain search shows the last four digits (BA-54)', () => {
  it('on the Patients page, by every form; never the whole phone on a patient row', async () => {
    const t = await portalAs(d1(), 'assistant')
    await record(t)
    for (const q of ['3800015', 'Sample Searched', '09120000012', '+989120000012']) {
      expect((await t.post('/staff/find/', { q })).statusCode, q).toBe(200)
      const found = (last(t, 'staff.find') as StaffFindVM).patients
      expect(found?.map((p) => [p.number, p.tel, p.telEnd])).toEqual([['3800015', null, '0012']])
    }
  })

  it('on the link page, read as /staff/find/ reads it', async () => {
    const t = await portalAs(d1(), 'assistant')
    await record(t)
    const link = `/staff/bookings/${String(await booking(t))}/link/`
    for (const q of ['3800015', '۰۹۱۲۰۰۰۰۰۱۲', 'sample searched']) {
      expect((await t.post(link, { q })).statusCode, q).toBe(200)
      const found = (last(t, 'staffPortal.link') as StaffLinkVM).results
      // (cr-11-T113, Q23) On the link page the phone is whole: staff decide whose file it is.
      expect(found?.map((p) => [p.number, p.tel, p.telEnd])).toEqual([
        ['3800015', '+989120000012', undefined],
      ])
    }
  })
})

describe('cr-11-T78: 30 plain searches a minute for a login, over the three pages', () => {
  it('the 31st answers 429 with the words kept, one audit line a minute; a minute later it works', async () => {
    const admin = await portalAs(d1(), 'admin')
    await record(admin)
    const link = `/staff/bookings/${String(await booking(admin))}/link/`
    for (let i = 0; i < 10; i += 1) {
      expect((await admin.post('/staff/find/', { q: 'sample' })).statusCode).toBe(200)
      expect((await admin.post(link, { q: 'sample' })).statusCode).toBe(200)
      expect((await admin.post('/staff/admin/act/', { q: 'zz' })).statusCode).toBe(200)
    }
    // A search that is refused for its words is not one.
    expect((await admin.post('/staff/find/', { q: '' })).statusCode).toBe(422)

    expect((await admin.post('/staff/find/', { q: 'sample' })).statusCode).toBe(429)
    expect(last(admin, 'staff.find')).toMatchObject({
      searched: false,
      patients: [],
      bookings: [],
      form: { problem: 'search_limited', values: { q: 'sample' } },
    })
    expect((await admin.post(link, { q: 'sample' })).statusCode).toBe(429)
    expect(last(admin, 'staffPortal.link')).toMatchObject({
      results: null,
      form: { problem: 'search_limited', values: { q: 'sample' } },
    })
    expect((await admin.post('/staff/admin/act/', { q: 'zz' })).statusCode).toBe(429)
    expect((last(admin, 'admin.act') as AdminActVM).form).toMatchObject({
      problem: 'search_limited',
      values: { q: 'zz' },
    })
    const lines = () =>
      rows(admin.db, "SELECT actor, fields FROM audit WHERE action = 'search_limit'")
    expect(await lines()).toEqual([{ actor: admin.loginId, fields: '' }])

    // Another login has its own count.
    const other = await portalAs(d1(), 'assistant', admin)
    expect((await other.post('/staff/find/', { q: 'sample' })).statusCode).toBe(200)

    await run(admin.db, "UPDATE attempt SET at = at - 61 WHERE kind = 'search'")
    expect((await admin.post('/staff/find/', { q: 'sample' })).statusCode).toBe(200)
  })

  it('300 an hour', async () => {
    const t = await portalAs(d1(), 'assistant')
    const now = Math.floor(Date.parse('2026-12-12T08:30:00Z') / 1000)
    await run(
      t.db,
      `INSERT INTO attempt (kind, subject, at)
       WITH RECURSIVE q(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM q WHERE i < 300)
       SELECT 'search', '${String(t.loginId)}', ${String(now - 600)} FROM q`,
    )
    expect((await t.post('/staff/find/', { q: 'sample' })).statusCode).toBe(429)
  })
})
