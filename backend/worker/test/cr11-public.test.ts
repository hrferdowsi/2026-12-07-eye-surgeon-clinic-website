// cr-11-T12 and T13: the public forms' new fields sent straight to the Worker's handlers, the body
// of a page from before cr-11 beside them, and the "ask to be called" page. Test data only.
import { BODIES, FIXED_NOW, NAMES, PHONES } from '@clinic/shared/fixtures'
import { seconds } from '@clinic/backend/pure'
import { describe, expect, it } from 'vitest'
import { count, lastVm, post, row, run } from './helpers/forms.js'
import { testWorker, useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

const NAME = { first: 'علی', last: 'رضایی', first_en: 'Ali', last_en: 'Rezaei' }
const IRAN = { tel: '0912 000 0011', tel_country: 'IR', tel_cc: '98', tel_was: 'IR' }
const OMAN = { tel: '9000 0011', tel_country: 'OM', tel_cc: '968', tel_was: 'IR' }

/** A body as the cr-11 page sends it: the old one without its `name` and `tel`. */
function fresh<T extends { name: string; tel?: string }>(old: T, over: Record<string, string>) {
  const rest: Record<string, unknown> = { ...old }
  delete rest.name
  delete rest.tel
  return { ...(rest as Record<string, string | string[]>), ...NAME, ...IRAN, ...over }
}
const booking = (over: Record<string, string> = {}) => fresh(BODIES.booking, over)
const request = (over: Record<string, string> = {}) => fresh(BODIES.request, over)
const abroad = (over: Record<string, string> = {}) => fresh(BODIES.abroad, { ...OMAN, ...over })

interface Stored {
  name: string
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
  phone: string | null
  phone_cc: string | null
  email: string | null
  whom?: string | null
  reason: string
  doctor_id?: number
}
const COLS =
  'name, first_name, last_name, first_name_en, last_name_en, phone, phone_cc, email, reason'
const stored = (db: Parameters<typeof row>[0], table: 'booking' | 'request') =>
  row<Stored>(
    db,
    `SELECT ${COLS}${table === 'request' ? ', whom' : ', doctor_id'} FROM ${table}
     ORDER BY id DESC LIMIT 1`,
  )

const SPLIT = {
  name: 'علی رضایی',
  first_name: 'علی',
  last_name: 'رضایی',
  first_name_en: 'Ali',
  last_name_en: 'Rezaei',
}
const NO_SPLIT = { first_name: '', last_name: '', first_name_en: '', last_name_en: '' }

describe('cr-11-T12: names, phones and email on the public forms', () => {
  it('a new body stores the split name, the number with its code and the email', async () => {
    const t = await testWorker(d1())
    const res = await post(t.app, '/booking/', booking({ email: 'Sample@Example.com' }))
    expect(res.statusCode).toBe(303)
    expect(await stored(t.db, 'booking')).toMatchObject({
      ...SPLIT,
      phone: PHONES.mobile,
      phone_cc: '98',
      email: 'sample@example.com',
    })
  })

  it('a body from before cr-11 keeps the old rule: split empty, the code still beside the number', async () => {
    const t = await testWorker(d1())
    expect((await post(t.app, '/booking/', BODIES.booking)).statusCode).toBe(303)
    expect(await stored(t.db, 'booking')).toMatchObject({
      ...NO_SPLIT,
      name: NAMES.fa,
      phone: PHONES.mobile,
      phone_cc: '98',
      email: null,
    })
    expect((await post(t.app, '/request/', BODIES.request)).statusCode).toBe(303)
    expect(await stored(t.db, 'request')).toMatchObject({
      ...NO_SPLIT,
      name: NAMES.fa2,
      phone: PHONES.landline,
      phone_cc: '98',
      whom: 'doctor',
    })
    expect((await post(t.app, '/en/abroad/request/', BODIES.abroad)).statusCode).toBe(303)
    expect(await stored(t.db, 'request')).toMatchObject({
      ...NO_SPLIT,
      name: NAMES.en,
      phone: PHONES.foreign,
      phone_cc: '968',
      whom: null,
    })
  })

  it('request and abroad store a new body; Arabic folds are stored as written', async () => {
    const t = await testWorker(d1())
    const email = 'sample@example.com'
    expect((await post(t.app, '/request/', request({ email }))).statusCode).toBe(303)
    expect(await stored(t.db, 'request')).toMatchObject({
      ...SPLIT,
      phone_cc: '98',
      email,
      whom: 'doctor',
      reason: 'eyelids',
    })
    const arabic = { first: 'أمينة', last: 'الطائي', first_en: '', last_en: '' }
    expect((await post(t.app, '/ar/abroad/request/', abroad(arabic))).statusCode).toBe(303)
    expect(await stored(t.db, 'request')).toMatchObject({
      // The shared name rule writes the Persian yeh for the Arabic one.
      name: 'أمینة الطائی',
      first_name: 'أمینة',
      last_name: 'الطائی',
      phone: PHONES.foreign,
      phone_cc: '968',
    })
  })

  const refused: [string, Record<string, string>, string, string][] = [
    ['a digit in a name', { first: 'Ali2' }, 'first', 'chars'],
    ['two scripts', { first: 'علی', last: 'Rezaei' }, 'last', 'script'],
    ['no last name', { last: '' }, 'last', 'required'],
    ['one English name', { last_en: '' }, 'last_en', 'required'],
    ['a code nobody uses', { tel_cc: '999', tel_country: 'other' }, 'tel_cc', 'invalid'],
    ['a code of another country', { tel_country: 'OM', tel_cc: '971' }, 'tel_cc', 'mismatch'],
    ['letters in the number', { tel: '09a' }, 'tel', 'digits'],
    ['an address without a dot', { email: 'a@b' }, 'email', 'invalid'],
    ['an address with a space', { email: 'a b@c.ir' }, 'email', 'invalid'],
  ]
  it.each(refused)('BA-91, BA-95, BA-96, BA-140: %s is refused', async (_, over, field, code) => {
    const t = await testWorker(d1())
    for (const [url, body] of [
      ['/booking/', booking(over)],
      ['/request/', request(over)],
      ['/abroad/request/', abroad(over)],
    ] as const) {
      // The test configuration's abroad form has no email field.
      if (url === '/abroad/request/' && field === 'email') continue
      const res = await post(t.app, url, body)
      expect(res.statusCode, url).toBe(422)
    }
    const vm = lastVm(t.calls, 'requestForm')
    expect(vm.form.errors).toContainEqual({ field, code })
    expect(await count(t.db, 'booking')).toBe(0)
    expect(await count(t.db, 'request')).toBe(0)
  })

  it('BA-98: an email that has a login is answered as any other', async () => {
    const t = await testWorker(d1())
    await run(
      t.db,
      `INSERT INTO login (sign_in, password_hash, created_at, role, email)
       VALUES ('1234567', 'x', 0, 'patient', 'taken@example.com')`,
    )
    const answers = []
    for (const [slot, email] of [
      ['2026-12-14T16:00', 'taken@example.com'],
      ['2026-12-14T16:15', 'free@example.com'],
    ] as const) {
      const res = await post(
        t.app,
        '/booking/',
        booking({ slot, email, form_token: `token-for-${email.slice(0, 5)}-0000000` }),
      )
      answers.push([res.statusCode, String(res.headers.location).replace(/[\w-]{22}/, 'KEY')])
    }
    expect(answers[0]).toEqual(answers[1])
    expect(answers[0]).toEqual([303, '/booking/done/KEY/'])
    expect(await count(t.db, 'booking')).toBe(2)
    expect(await count(t.db, 'login')).toBe(1)
  })
})

describe('cr-11-T13: the "ask to be called" page', () => {
  it('BA-97: GET answers the page, noindex, with a token and the one asked for', async () => {
    const t = await testWorker(d1())
    for (const [url, whom] of [
      ['/request/', 'doctor'],
      ['/en/request/', 'doctor'],
      ['/request/optometrist/', 'optometrist'],
      ['/en/request/optometrist/', 'optometrist'],
    ] as const) {
      const res = await t.app.inject({ url })
      expect(res.statusCode, url).toBe(200)
      expect(res.headers['x-robots-tag']).toBe('noindex')
      expect(res.headers['cache-control']).toBe('no-store')
      const vm = lastVm(t.calls, 'requestForm')
      expect(vm).toMatchObject({ kind: 'call', whom })
      expect(vm.form.token).toMatch(/^[A-Za-z0-9_-]{22}$/)
    }
    for (const url of ['/ar/request/', '/tg/request/', '/ar/request/optometrist/']) {
      expect((await t.app.inject({ url })).statusCode, url).toBe(404)
    }
    expect((await post(t.app, '/request/optometrist/', request())).statusCode).toBe(405)
  })

  it('a refused form comes back alone, with what was chosen', async () => {
    const t = await testWorker(d1())
    const res = await post(t.app, '/request/', request({ whom: 'optometrist', last: '' }))
    expect(res.statusCode).toBe(422)
    expect(res.headers['x-robots-tag']).toBe('noindex')
    expect(lastVm(t.calls, 'requestForm')).toMatchObject({
      whom: 'optometrist',
      form: { errors: [{ field: 'last', code: 'required' }] },
    })
  })

  it('with the optometrist the reason is routine whatever was sent', async () => {
    const t = await testWorker(d1())
    for (const reason of ['', 'post-op', 'nothing']) {
      const res = await post(t.app, '/request/', request({ whom: 'optometrist', reason }))
      expect(res.statusCode, reason).toBe(303)
      expect(await stored(t.db, 'request')).toMatchObject({
        whom: 'optometrist',
        reason: 'routine',
      })
    }
  })

  it('BookingPageVM.request is no longer built', async () => {
    const t = await testWorker(d1())
    await t.app.inject({ url: '/booking/' })
    expect(lastVm(t.calls, 'booking').request).toMatchObject({ token: '', values: {} })
  })

  it('BA-99: each calendar shows only its own times, and 16:00 books with both', async () => {
    const t = await testWorker(d1())
    const times = () =>
      lastVm(t.calls, 'booking').weeks.flatMap((w) =>
        w.days.flatMap((d) => d.slots.map((s) => s.value)),
      )
    await t.app.inject({ url: '/booking/routine/' })
    expect(times()).toEqual([])
    await run(
      t.db,
      "INSERT INTO doctor (id, title, active, created_at) VALUES (2, 'optometrist', 1, 0)",
    )
    // 2026-12-14 is a Monday.
    await run(
      t.db,
      `INSERT INTO doctor_hours (doctor_id, weekday, opens, closes, slot_minutes)
       VALUES (2, 'mon', '16:00', '17:00', 30)`,
    )
    await t.app.inject({ url: '/booking/routine/' })
    expect(times().length).toBeGreaterThan(0)
    expect(times().every((v) => /T16:(00|30)$/.test(v))).toBe(true)
    await t.app.inject({ url: '/booking/' })
    expect(times()).toContain('2026-12-14T16:15')

    const slot = '2026-12-14T16:00'
    const main = await post(t.app, '/booking/', booking({ slot, form_token: 'main-000000000000' }))
    expect(main.statusCode).toBe(303)
    const other = await post(
      t.app,
      '/booking/routine/',
      booking({ slot, form_token: 'routine-000000000', tel: '0912 000 0012' }),
    )
    expect(other.statusCode).toBe(303)
    expect(await count(t.db, 'booking')).toBe(2)
    expect(await stored(t.db, 'booking')).toMatchObject({ doctor_id: 2, reason: 'routine' })
    expect(seconds(FIXED_NOW)).toBeLessThan(seconds('2026-12-14T12:30:00Z'))
  })
})
