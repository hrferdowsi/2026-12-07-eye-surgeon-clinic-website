// cr-8-T24: booking in the portal for one or several linked people, through the fetch handler on
// local D1 (R67/BA-59, R72/BA-65, R91, R26; openapi.yaml /{plang}/portal/book/, /confirm/,
// /done/; P9, P12, P14). Test data only: names marked نمونه or Sample, 0912 000 00xx phones.
import { isAbroad } from '@clinic/backend/pure'
import type { PortalBookVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { count, rows } from './helpers/forms.js'
import { testConfig } from '@clinic/shared/fixtures'
import { insertPatient, link, NOW, portalAs, vm } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, staffWorker, tehran } from './helpers/staff.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()
let n = 0

/** A patient login linked to a self record (with a mobile) and, when asked, a son. */
async function family(on?: TestWorker, withSon = false) {
  const login = await portalAs(d1(), 'patient', on)
  n += 1
  const self = await insertPatient(login.db, {
    number: String(3_100_000 + n * 10),
    first: 'مریم',
    last: 'نمونه',
    key: `مریمنمونه${String(n)}`,
    mobile: '+989120000051',
  })
  await link(login.db, login.loginId, self)
  let son: number | null = null
  if (withSon) {
    son = await insertPatient(login.db, {
      number: String(3_100_001 + n * 10),
      first: 'علی',
      last: 'نمونه',
      key: `علینمونه${String(n)}`,
    })
    await link(login.db, login.loginId, son, 'mother')
  }
  return { login, self, son }
}

const freeOf = (page: PortalBookVM): string[] =>
  page.weeks
    .flatMap((w) => w.days)
    .flatMap((d) => d.slots)
    .filter((s) => s.state === 'free')
    .map((s) => s.value)

describe('cr-8-T24: booking in the portal (R72, BA-65)', () => {
  it('BA-65: a signed-in patient books without name or phone; the time is then taken for everyone; the done page shows date, time, doctor and the person once', async () => {
    const { login, self } = await family()
    expect((await login.get('/portal/book/')).statusCode).toBe(200)
    const first = vm(login.calls, 'portal.book')
    expect(first).toMatchObject({ step: 'who', form: { values: { who: [String(self)] } } })

    const step2 = await login.post('/portal/book/', { who: [String(self)], reason: 'eyelids' })
    expect(step2.statusCode).toBe(200)
    const times = vm(login.calls, 'portal.book')
    expect(times).toMatchObject({ step: 'time', doctor: { id: 1 }, pairs: [] })
    const slot = freeOf(times)[0] ?? ''
    expect(slot).not.toBe('')

    const res = await login.post('/portal/book/confirm/', {
      who: [String(self)],
      reason: 'eyelids',
      op: 'unsure',
      slot: [slot],
      form_token: 'portal-book-token-01',
    })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/portal/book/done/')
    expect(
      await rows(
        login.db,
        'SELECT patient_id, booked_by, source, doctor_id, name, phone, surgery_hint, status FROM booking',
      ),
    ).toEqual([
      {
        patient_id: self,
        booked_by: login.loginId,
        source: 'web',
        doctor_id: 1,
        name: 'مریم نمونه',
        phone: '+989120000051',
        surgery_hint: 'unsure',
        status: 'booked',
      },
    ])
    expect(
      await rows(login.db, "SELECT actor, patient_id FROM audit WHERE action = 'booking_create'"),
    ).toEqual([{ actor: login.loginId, patient_id: self }])

    expect((await login.get('/portal/book/done/')).statusCode).toBe(200)
    const done = vm(login.calls, 'portal.bookDone')
    expect(done.visits).toEqual([
      expect.objectContaining({
        person: expect.objectContaining({ id: self, first: 'مریم' }) as unknown,
        doctor: expect.objectContaining({ id: 1 }) as unknown,
      }),
    ])
    expect(done.visits[0]?.startsAt.slice(0, 16)).toBe(
      new Date(tehran(slot) * 1000).toISOString().slice(0, 16),
    )
    expect(done.visits[0]?.mustChange).toBe(false)
    // Once only (P12).
    const again = await login.get('/portal/book/done/')
    expect(again.statusCode).toBe(303)
    expect(again.headers.location).toBe('/portal/visits/')

    // The time is taken for everyone: another family is refused it (409 taken, nothing booked).
    const other = await family(login)
    const taken = await other.login.post('/portal/book/confirm/', {
      who: [String(other.self)],
      reason: 'eyelids',
      slot: [slot],
      form_token: 'portal-book-token-02',
    })
    expect(taken.statusCode).toBe(409)
    expect(vm(other.login.calls, 'portal.book').form.problem).toBe('taken')
    expect(await count(login.db, 'booking')).toBe(1)
    // The same form again: token_reused.
    const repeat = await login.post('/portal/book/confirm/', {
      who: [String(self)],
      reason: 'eyelids',
      slot: [freeOf(times)[1] ?? ''],
      form_token: 'portal-book-token-01',
    })
    expect(repeat.statusCode).toBe(409)
    expect(vm(login.calls, 'portal.book').form.problem).toBe('token_reused')
  })

  it('contract 1.27.10: the confirmation says when the office has closed the time meanwhile', async () => {
    const { login, self } = await family()
    const body = { who: [String(self)], reason: 'eyelids' }
    await login.post('/portal/book/', body)
    const slot = freeOf(vm(login.calls, 'portal.book'))[0] ?? ''
    const res = await login.post('/portal/book/confirm/', {
      ...body,
      op: 'unsure',
      slot: [slot],
      form_token: 'portal-book-token-02',
    })
    expect(res.statusCode).toBe(303)
    await login.db
      .prepare(
        `INSERT INTO closure (starts_at, ends_at, note, created_at, created_by)
         VALUES (?1, ?1 + 900, '', ?2, ?3)`,
      )
      .bind(tehran(slot), NOW, login.loginId)
      .run()
    await login.db.prepare('UPDATE booking SET closure_id = (SELECT id FROM closure)').run()
    await login.get('/portal/book/done/')
    expect(vm(login.calls, 'portal.bookDone').visits.map((v) => v.mustChange)).toEqual([true])
  })

  it('R91: a routine check with no optometrist hours is 409 routine_by_phone; a who not linked is 404 at both steps and nothing is booked; two people at one time is 422', async () => {
    const { login, self, son } = await family(undefined, true)
    const stranger = await insertPatient(login.db, {
      number: '3199999',
      first: 'Sample',
      last: 'Stranger',
      key: 'samplestranger',
    })
    expect(
      (await login.post('/portal/book/', { who: [String(self)], reason: 'routine' })).statusCode,
    ).toBe(409)
    expect(vm(login.calls, 'portal.book').form.problem).toBe('routine_by_phone')
    expect(
      (await login.post('/portal/book/', { who: [String(stranger)], reason: 'eyelids' }))
        .statusCode,
    ).toBe(404)
    await login.post('/portal/book/', { who: [String(self)], reason: 'eyelids' })
    const slot = freeOf(vm(login.calls, 'portal.book'))[0] ?? ''
    const body = { reason: 'eyelids', form_token: 'portal-book-token-03' }
    expect(
      (
        await login.post('/portal/book/confirm/', {
          ...body,
          who: [String(stranger)],
          slot: [slot],
        })
      ).statusCode,
    ).toBe(404)
    expect(
      (
        await login.post('/portal/book/confirm/', {
          ...body,
          who: [String(self), String(son)],
          slot: [slot, slot],
        })
      ).statusCode,
    ).toBe(422)
    expect((await login.post('/portal/book/', { who: [], reason: 'eyelids' })).statusCode).toBe(422)
    expect(await count(login.db, 'booking')).toBe(0)
    expect((await login.get('/portal/book/confirm/')).headers.location).toBe('/portal/book/')
  })
})

describe('bug cr-8-sit5-functional-2: an empty phone is never outside Iran (R31)', () => {
  it('isAbroad: an Iranian number is not abroad, another country is, and no number is not', () => {
    expect(isAbroad('+989120000051')).toBe(false)
    expect(isAbroad('+96890000011')).toBe(true)
    expect(isAbroad('')).toBe(false)
  })

  it('a person with no phone on a login with no own record books with an empty phone', async () => {
    const login = await portalAs(d1(), 'patient')
    n += 1
    const child = await insertPatient(login.db, {
      number: String(3_100_000 + n * 10),
      first: 'علی',
      last: 'نمونه',
      key: `علینمونه${String(n)}`,
    })
    await link(login.db, login.loginId, child, 'mother')
    await login.post('/portal/book/', { who: [String(child)], reason: 'strabismus' })
    const slot = freeOf(vm(login.calls, 'portal.book'))[0] ?? ''
    const res = await login.post('/portal/book/confirm/', {
      who: [String(child)],
      reason: 'strabismus',
      slot: [slot],
      form_token: 'portal-nophone-token-01',
    })
    expect(res.statusCode).toBe(303)
    expect(await rows(login.db, 'SELECT phone FROM booking')).toEqual([{ phone: '' }])
  })
})

describe('cr-8-T24: two people in one go (R67, BA-59)', () => {
  it('BA-59: the mother books herself and her son: the first offered pair is adjacent with one doctor; two bookings, one per record; a third upcoming booking for the son is refused (phone_limit naming him) and nothing is booked', async () => {
    const { login, self, son } = await family(undefined, true)
    const who = [String(self), String(son)]
    expect((await login.post('/portal/book/', { who, reason: 'strabismus' })).statusCode).toBe(200)
    const page = vm(login.calls, 'portal.book')
    const pair = page.pairs[0]
    expect(pair?.slots).toHaveLength(2)
    const [a, b] = pair?.slots ?? []
    expect(tehran(b ?? '') - tehran(a ?? '')).toBe(15 * 60)

    const res = await login.post('/portal/book/confirm/', {
      who,
      reason: 'strabismus',
      slot: pair?.slots ?? [],
      form_token: 'portal-pair-token-01',
    })
    expect(res.statusCode).toBe(303)
    // (bug cr-8-sit5-functional-2, R31, R32) The son has no phone: his booking carries the
    // phone of the login's own record, so the office can reach the family.
    expect(
      await rows(login.db, 'SELECT patient_id, doctor_id, phone FROM booking ORDER BY starts_at'),
    ).toEqual([
      { patient_id: self, doctor_id: 1, phone: '+989120000051' },
      { patient_id: son, doctor_id: 1, phone: '+989120000051' },
    ])
    expect(
      await rows(
        login.db,
        "SELECT patient_id FROM audit WHERE action = 'booking_create' ORDER BY id",
      ),
    ).toEqual([{ patient_id: self }, { patient_id: son }])
    await login.get('/portal/book/done/')
    expect(vm(login.calls, 'portal.bookDone').visits.map((v) => v.person.id)).toEqual([self, son])

    // The son now has a second upcoming visit (booked by the office); a third is refused.
    const office = await insertBooking(login.db, bookingRow(tehran('2026-12-21T16:00')))
    await login.db
      .prepare('UPDATE booking SET patient_id = ?1 WHERE id = ?2')
      .bind(son, office)
      .run()
    await login.post('/portal/book/', { who, reason: 'strabismus' })
    const next = vm(login.calls, 'portal.book').pairs[0]?.slots ?? []
    const before = await count(login.db, 'booking')
    const refused = await login.post('/portal/book/confirm/', {
      who,
      reason: 'strabismus',
      slot: next,
      form_token: 'portal-pair-token-02',
    })
    expect(refused.statusCode).toBe(409)
    const again = vm(login.calls, 'portal.book')
    expect(again.form.problem).toBe('phone_limit')
    expect(again.limited).toMatchObject({ id: son, first: 'علی' })
    expect(await count(login.db, 'booking')).toBe(before)
  })

  it('criterion 6: two concurrent confirms for one time: exactly one succeeds', async () => {
    const one = await family()
    const two = await family(one.login)
    await one.login.post('/portal/book/', { who: [String(one.self)], reason: 'orbit' })
    const slot = freeOf(vm(one.login.calls, 'portal.book'))[2] ?? ''
    const answers = await Promise.all(
      [one, two].map((f, i) =>
        f.login.post('/portal/book/confirm/', {
          who: [String(f.self)],
          reason: 'orbit',
          slot: [slot],
          form_token: `portal-race-token-${String(i)}`,
        }),
      ),
    )
    expect(answers.map((r) => r.statusCode).sort()).toEqual([303, 409])
    expect(
      await rows(
        one.login.db,
        `SELECT count(*) AS n FROM booking WHERE starts_at = ${String(tehran(slot))}`,
      ),
    ).toEqual([{ n: 1 }])
  })
})

describe('bug cr-8-sit5-pen-01: the portal confirm obeys R26 and R26a (R72)', () => {
  it('R26: past the per-client limit of /booking/ the confirm answers 429 failed and books nothing', async () => {
    const { login, self } = await family()
    const limit = testConfig().booking.per_client_hour
    for (let i = 0; i < limit; i += 1) {
      expect((await login.post('/portal/book/confirm/', {})).statusCode).toBe(422)
    }
    await login.post('/portal/book/', { who: [String(self)], reason: 'eyelids' })
    const slot = freeOf(vm(login.calls, 'portal.book'))[0] ?? ''
    const res = await login.post('/portal/book/confirm/', {
      who: [String(self)],
      reason: 'eyelids',
      slot: [slot],
      form_token: 'portal-limit-token-01',
    })
    expect(res.statusCode).toBe(429)
    expect(vm(login.calls, 'portal.book').form.problem).toBe('failed')
    expect(await count(login.db, 'booking')).toBe(0)
  })

  it('R26a: portal bookings obey the daily web-booking ceiling, one per person', async () => {
    const t = await staffWorker(d1(), { variant: 'ceiling2' })
    const { login, self, son } = await family(t, true)
    // One web booking made today: one place is left under the ceiling of 2.
    await insertBooking(t.db, { ...bookingRow(tehran('2026-12-21T16:00')), created_at: NOW })
    const who = [String(self), String(son)]
    await login.post('/portal/book/', { who, reason: 'strabismus' })
    const pair = vm(login.calls, 'portal.book').pairs[0]?.slots ?? []
    const two = await login.post('/portal/book/confirm/', {
      who,
      reason: 'strabismus',
      slot: pair,
      form_token: 'portal-ceiling-token-01',
    })
    expect(two.statusCode).toBe(429)
    expect(vm(login.calls, 'portal.book').form.problem).toBe('failed')
    expect(await count(t.db, 'booking')).toBe(1)
    const one = await login.post('/portal/book/confirm/', {
      who: [String(self)],
      reason: 'strabismus',
      slot: [pair[0] ?? ''],
      form_token: 'portal-ceiling-token-02',
    })
    expect(one.statusCode).toBe(303)
    expect(await count(t.db, 'booking')).toBe(2)
  })
})

describe('bug cr-8-sit9-functional-3: a time left at "Choose" is required, not invalid', () => {
  it('two people, no time chosen (or one): 422 { slot, required }; two equal times stay { slot, invalid }; nothing booked', async () => {
    const { login, self, son } = await family(undefined, true)
    await login.post('/portal/book/', { who: [String(self), String(son)], reason: 'eyelids' })
    const slot = freeOf(vm(login.calls, 'portal.book'))[0] ?? ''
    expect(slot).not.toBe('')
    const body = { who: [String(self), String(son)], reason: 'eyelids', op: 'unsure' }
    const cases: [string[], string][] = [
      [['', ''], 'required'],
      [[slot, ''], 'required'],
      [[slot, slot], 'invalid'],
    ]
    for (const [slots, code] of cases) {
      const res = await login.post('/portal/book/confirm/', {
        ...body,
        slot: slots,
        form_token: `portal-book-token-s9-${code}-${String(slots.indexOf(''))}`,
      })
      expect(res.statusCode, slots.join('|')).toBe(422)
      expect(vm(login.calls, 'portal.book').form.errors).toEqual([{ field: 'slot', code }])
    }
    expect(await count(login.db, 'booking')).toBe(0)
  })
})

describe('cr-11-T46: whom to see in the portal (BA-99, R20d)', () => {
  const THURSDAY = '2026-12-17'
  /** A second calendar with the optometrist's title, without hours. */
  async function optometrist(t: TestWorker): Promise<number> {
    const made = await t.db
      .prepare(
        `INSERT INTO doctor (title, name_fa, name_en, active, created_at)
         VALUES ('optometrist', 'بینایی‌سنج نمونه', 'Sample Optometrist', 1, 0) RETURNING id`,
      )
      .first<{ id: number }>()
    return made?.id ?? 0
  }
  /** Weekly hours on Thursday, or (1.27.5) that one Thursday opened. */
  async function hours(t: TestWorker, id: number, kind: 'weekly' | 'opened') {
    if (kind === 'weekly') {
      await t.db
        .prepare(
          `INSERT INTO doctor_hours (doctor_id, weekday, opens, closes, slot_minutes)
           VALUES (?1, 'thu', '09:00', '10:00', 15)`,
        )
        .bind(id)
        .run()
      return
    }
    await t.db
      .prepare(
        `INSERT INTO opening (doctor_id, date, opens, closes, created_by, created_at)
         VALUES (?1, ?2, '09:00', '10:00', (SELECT min(id) FROM login), 0)`,
      )
      .bind(id, THURSDAY)
      .run()
  }
  const made = (t: TestWorker) =>
    rows(t.db, 'SELECT doctor_id, reason, patient_id FROM booking ORDER BY id')

  for (const kind of ['weekly', 'opened'] as const) {
    it(`the optometrist with ${kind} hours: no reason asked, only that calendar’s times, adjacent ones for two people`, async () => {
      const { login, self, son } = await family(undefined, true)
      const id = await optometrist(login)
      await hours(login, id, kind)
      const who = [String(self), String(son)]

      // A reason chosen before the change of mind is ignored.
      const step = await login.post('/portal/book/', {
        who,
        whom: 'optometrist',
        reason: 'eyelids',
      })
      expect(step.statusCode).toBe(200)
      const times = vm(login.calls, 'portal.book')
      expect(times).toMatchObject({
        step: 'time',
        whom: 'optometrist',
        doctor: { id, title: 'optometrist' },
        form: { values: { whom: 'optometrist', reason: 'routine' }, errors: [] },
      })
      expect(freeOf(times).slice(0, 2)).toEqual([`${THURSDAY}T09:00`, `${THURSDAY}T09:15`])
      const pair = times.pairs[0]?.slots ?? []
      expect(pair).toEqual([`${THURSDAY}T09:00`, `${THURSDAY}T09:15`])

      const res = await login.post('/portal/book/confirm/', {
        who,
        whom: 'optometrist',
        slot: pair,
        form_token: `portal-whom-${kind}`,
      })
      expect(res.statusCode).toBe(303)
      expect(await made(login)).toEqual([
        { doctor_id: id, reason: 'routine', patient_id: self },
        { doctor_id: id, reason: 'routine', patient_id: son },
      ])
    })
  }

  it('the optometrist without hours: 409 routine_by_phone at both steps, no time of Dr Ferdousi’s', async () => {
    const { login, self } = await family()
    await optometrist(login)
    const who = [String(self)]
    for (const [url, body] of [
      ['/portal/book/', {}],
      ['/portal/book/confirm/', { slot: [`${THURSDAY}T16:00`] }],
    ] as const) {
      const res = await login.post(url, { who, whom: 'optometrist', ...body })
      expect(res.statusCode, url).toBe(409)
      expect(vm(login.calls, 'portal.book')).toMatchObject({
        whom: 'optometrist',
        doctor: null,
        weeks: [],
        pairs: [],
        form: { problem: 'routine_by_phone' },
      })
    }
    expect(await made(login)).toEqual([])
  })

  it('the doctor is the choice when none or another is sent, and needs a reason; the routine reason is not booked with him', async () => {
    const { login, self } = await family()
    const id = await optometrist(login)
    await hours(login, id, 'weekly')
    const who = [String(self)]
    await login.get('/portal/book/')
    expect(vm(login.calls, 'portal.book').whom).toBe('doctor')
    for (const body of [{}, { whom: 'somebody' }, { whom: 'doctor' }]) {
      const res = await login.post('/portal/book/', { who, ...body })
      expect(res.statusCode, JSON.stringify(body)).toBe(422)
      expect(vm(login.calls, 'portal.book')).toMatchObject({
        whom: 'doctor',
        form: { errors: [{ field: 'reason', code: 'required' }] },
      })
    }
    await login.post('/portal/book/', { who, whom: 'doctor', reason: 'eyelids' })
    const slot = freeOf(vm(login.calls, 'portal.book'))[0] ?? ''
    expect(vm(login.calls, 'portal.book').doctor?.id).toBe(1)

    const step = await login.post('/portal/book/', { who, whom: 'doctor', reason: 'routine' })
    expect(step.statusCode).toBe(422)
    expect(vm(login.calls, 'portal.book').form.errors).toEqual([
      { field: 'reason', code: 'invalid' },
    ])
    const confirm = await login.post('/portal/book/confirm/', {
      who,
      whom: 'doctor',
      reason: 'routine',
      slot: [slot],
    })
    expect(confirm.statusCode).toBe(409)
    expect(vm(login.calls, 'portal.book')).toMatchObject({
      step: 'time',
      doctor: { id: 1 },
      form: { problem: 'routine' },
    })
    expect(await made(login)).toEqual([])
  })

  it('the page before cr-11-T56 sends no whom: the routine reason still books the optometrist', async () => {
    const { login, self } = await family()
    const id = await optometrist(login)
    await hours(login, id, 'weekly')
    const who = [String(self)]
    await login.post('/portal/book/', { who, reason: 'routine' })
    const times = vm(login.calls, 'portal.book')
    expect(times).toMatchObject({ whom: 'optometrist', doctor: { id } })
    const res = await login.post('/portal/book/confirm/', {
      who,
      reason: 'routine',
      slot: [freeOf(times)[0] ?? ''],
    })
    expect(res.statusCode).toBe(303)
    expect(await made(login)).toEqual([{ doctor_id: id, reason: 'routine', patient_id: self }])
  })
})

describe('cr-11-sit2-functional-03: a closed day in the portal’s booking (MK-93)', () => {
  it('names the doctor’s closure and the office’s', async () => {
    const { login, self } = await family()
    for (const [date, doctorId] of [
      ['2026-12-14', 1],
      ['2026-12-16', null],
    ] as const) {
      await login.db
        .prepare(
          'INSERT INTO closure (starts_at, ends_at, created_at, doctor_id) VALUES (?1, ?2, 0, ?3)',
        )
        .bind(tehran(`${date}T00:00`), tehran(`${date}T23:59`), doctorId)
        .run()
    }
    await login.post('/portal/book/', { who: [String(self)], reason: 'eyelids' })
    const days = vm(login.calls, 'portal.book').weeks.flatMap((w) => w.days)
    expect(days.filter((d) => d.state === 'closed').map((d) => [d.date, d.closedBy])).toEqual([
      ['2026-12-14', 'doctor'],
      ['2026-12-16', 'office'],
    ])
  })
})
