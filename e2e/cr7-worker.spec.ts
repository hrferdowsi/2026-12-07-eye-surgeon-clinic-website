// cr-7: what only the Cloudflare deployment has, on `wrangler dev --local` with a real local D1
// (left out of the Node run by playwright.config.ts): the double-booking guarantee under concurrent
// requests, and the Cron Trigger's clean-up (R37).
import { randomBytes } from 'node:crypto'
import { expect, test } from './cr7-support.js'

test('criterion 6: ten patients sending one time at once, exactly one gets it', async ({
  clinic,
  playwright,
}) => {
  const slot = '2027-01-04T16:00'
  const patients = await Promise.all(
    Array.from({ length: 10 }, async (_, i) => {
      const context = await playwright.request.newContext({
        baseURL: clinic.base,
        extraHTTPHeaders: { 'x-forwarded-for': `10.77.0.${String(i + 1)}` },
      })
      const page = await (await context.get('/booking/')).text()
      const booking = page.slice(page.indexOf('data-form-region="booking"'))
      const token = /name="form_token" value="([\w-]+)"/.exec(booking)?.[1]
      expect(token, 'a form token').toBeDefined()
      return { context, token: token ?? randomBytes(16).toString('base64url'), i }
    }),
  )
  const answers = await Promise.all(
    patients.map(({ context, token, i }) =>
      context.post('/booking/', {
        maxRedirects: 0,
        form: {
          slot,
          name: `Hamzaman ${String(i)}`,
          tel: `09120007${String(i).padStart(3, '0')}`,
          child: 'no',
          reason: 'orbit',
          consent: 'on',
          form_token: token,
        },
      }),
    ),
  )
  const statuses = answers.map((a) => a.status()).sort()
  expect(statuses).toEqual([303, ...Array<number>(9).fill(409)])
  await Promise.all(patients.map((p) => p.context.dispose()))
})

test('R37: the scheduled clean-up deletes a booking past its keeping time and keeps a recent one', async ({
  clinic,
  request,
}) => {
  // Booked nine months and one month before the fixed clock (12 December 2026); kept 6 months.
  const insert = (ref: string, iso: string) => {
    const starts = Date.parse(iso) / 1000
    clinic.sql(
      `INSERT INTO booking (reference, view_key, starts_at, ends_at, name, phone, is_child, reason, lang, source, status, created_at)
       VALUES ('${ref}', '${randomBytes(16).toString('base64url')}', ${String(starts)}, ${String(starts + 1800)}, 'Kohne', '+989120008000', 0, 'orbit', 'fa', 'web', 'booked', ${String(starts - 3600)})`,
    )
  }
  insert('90000001', '2026-03-14T12:30:00Z')
  insert('90000002', '2026-11-14T12:30:00Z')
  const refs = () =>
    clinic
      .sql("SELECT reference FROM booking WHERE reference LIKE '9000000%' ORDER BY reference")
      .map((r) => r.reference)
  expect(refs()).toEqual(['90000001', '90000002'])
  const run = await request.get('/__scheduled?cron=30+20+*+*+*')
  expect(run.status()).toBe(200)
  await expect.poll(refs).toEqual(['90000002'])
  clinic.sql("DELETE FROM booking WHERE reference = '90000002'")
})
