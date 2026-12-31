// cr-11, SIT round 6: what the round's other specs did not hold yet.
// BA-104 (R103; contract Q11 f): a login that stays because a spouse's or a guardian's link keeps it,
// from both sides, and an erase page that is out of date, seen as the admin sees it.
// BA-144: a visit's new record on a guardian's login.
// BA-148 (contract Q20): a form accepted while its service was on and sent again while it is off, or
// while the list of services cannot be read: the public forms outside English (cr11-switches.spec.ts
// has English) and the portal's booking.
// The first two run on the portal's shared Worker, the last on a Worker of their own
// (cr11-switches-support.ts), because the list of services is one for the whole site.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import { diaryMark, fixtureMobile } from './cr11-support.js'
import {
  SEEDED as SITE_SEEDED,
  allOn,
  client,
  test as switched,
  turnOff,
  type Site,
} from './cr11-switches-support.js'
import {
  BASE,
  DESKTOP_VIEW,
  PHONE_VIEW,
  SEED_PASSWORD,
  SEEDED,
  assistant,
  clientAddress,
  doctor,
  loginIdOf,
  newPatient,
  officeBooking,
  onToday,
  patientByLast,
  patientWithLogin,
  q,
  sideways,
  sql,
  uiSignIn,
  word,
  type Actor,
  type Patient,
} from './cr8-support.js'

const PRE = { fa: '', en: '/en', ar: '/ar', tg: '/tg' } as const
type Lang = keyof typeof PRE

// ---------- BA-104: a login that stays ----------

const erasePath = (pid: number, lang: 'fa' | 'en') =>
  `${PRE[lang]}/staff/admin/patients/${String(pid)}/erase/`

const ERASE = {
  fa: {
    way: 'تلفنی',
    tick: 'هویت درخواست‌کننده را بررسی کرده‌ام.',
    number: 'برای تأیید، شمارهٔ پرونده را بنویسید.',
    button: 'پاک کردن برای همیشه',
    changed: 'پس از باز شدن این صفحه چیزی در این پرونده تغییر کرد؛ هنوز چیزی پاک نشده است.',
  },
  en: {
    way: 'By phone',
    tick: 'I have checked who is asking.',
    number: 'To confirm, enter the patient number.',
    button: 'Delete for good',
    changed:
      'Something in this record changed after you opened this page, so nothing has been deleted.',
  },
} as const

async function openErase(page: Page, lang: 'fa' | 'en', pid: number) {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, PRE[lang])
  await expect(page).toHaveURL(new RegExp(`${PRE[lang]}/staff/`))
  await page.goto(erasePath(pid, lang))
}

async function press(page: Page, lang: 'fa' | 'en', number: string) {
  const t = ERASE[lang]
  await page.getByRole('radio', { name: t.way, exact: true }).check()
  await page.getByRole('checkbox', { name: t.tick, exact: true }).check()
  await page.getByLabel(t.number, { exact: true }).fill(number)
  await page.getByRole('button', { name: t.button, exact: true }).click()
}

const deletedAt = (pid: number) =>
  sql(`SELECT deleted_at FROM patient WHERE id = ${String(pid)}`)[0]?.deleted_at

const loginRow = (id: number) =>
  must(sql(`SELECT * FROM login WHERE id = ${String(id)}`)[0], 'the login')

const linksOf = (login: number) =>
  sql(
    `SELECT patient_id, relationship FROM login_patient WHERE login_id = ${String(login)} ORDER BY patient_id`,
  )

test.describe('on the portal server', () => {
  test.use({ baseURL: BASE })

  for (const rel of ['spouse', 'guardian'] as const) {
    for (const erased of ['own', 'linked'] as const) {
      // The holder's own record erased with a guardian's link: cr11-erase.spec.ts.
      if (rel === 'guardian' && erased === 'own') continue
      test(`BA-104: ${erased === 'own' ? 'the holder’s own record' : 'the linked person’s record'} is deleted from a login with a ${rel}’s link; the login stays and opens the other record only`, async ({
        page,
      }) => {
        const desk = await assistant()
        const holder = await patientWithLogin(desk)
        const other = await newPatient(desk, { first: `Kin${word()}` })
        const login = loginIdOf(holder.number)
        const email = `${word()}@example.com`
        sql(
          `UPDATE login SET email = ${q(email)}, first_en = ${q(holder.first)}, last_en = ${q(holder.last)} WHERE id = ${String(login)}`,
        )
        sql(`UPDATE patient SET email = ${q(email)} WHERE id = ${String(holder.id)}`)
        sql(
          `INSERT INTO login_patient (login_id, patient_id, relationship, created_at)
           VALUES (${String(login)}, ${String(other.id)}, ${q(rel)}, unixepoch())`,
        )
        const [gone, kept]: Patient[] = erased === 'own' ? [holder, other] : [other, holder]
        const password = loginRow(login).password_hash

        await openErase(page, 'en', must(gone, 'the record to delete').id)
        // The page names the record that stays open, with what it is to the holder.
        const relation = erased === 'linked' ? 'own record' : rel === 'spouse' ? 'spouse' : 'child'
        await expect(page.getByRole('main')).toContainText(
          new RegExp(`The record of ${must(kept, 'kept').first} .*\\(${relation}\\) is linked`),
        )
        await press(page, 'en', must(gone, 'gone').number)
        await expect(page).toHaveURL(/\/en\/staff\/admin\/(#done)?$/)

        expect(deletedAt(must(gone, 'gone').id)).not.toBeNull()
        expect(linksOf(login).map((l) => l.patient_id)).toEqual([must(kept, 'kept').id])
        const after = loginRow(login)
        expect(after.sign_in).toBe(holder.number)
        expect(after.password_hash, 'the password is kept').toBe(password)
        // Contract Q11 (f): only the holder's own link takes the email and the names with it.
        if (erased === 'own') {
          expect(after.email).toBeNull()
          expect([after.first_en, after.last_en]).toEqual(['', ''])
        } else {
          expect(after.email).toBe(email)
          expect([after.first_en, after.last_en]).toEqual([holder.first, holder.last])
        }

        await page.context().clearCookies()
        await uiSignIn(page, holder.number, holder.password, '/en')
        await expect(page).toHaveURL(/\/en\/portal\//)
        await page.goto('/en/portal/details/')
        await expect(page.getByRole('main')).toContainText(must(kept, 'kept').last)
        await expect(page.getByRole('main')).not.toContainText(must(gone, 'gone').last)
        await Promise.all([desk.close(), holder.actor.close()])
      })
    }
  }

  // ---------- BA-104: a page that is out of date ----------

  for (const [lang, view, meanwhile] of [
    ['fa', PHONE_VIEW, 'a visit is linked'],
    ['en', DESKTOP_VIEW, 'a doctor writes a note'],
  ] as const) {
    test(`BA-104, DS-111 (${lang}): ${meanwhile} after the erase page was opened: nothing is deleted, the page says so with the tick cleared, and the second press deletes`, async ({
      page,
    }) => {
      await page.setViewportSize(view)
      const desk = await assistant()
      const made = await newPatient(desk)
      await openErase(page, lang, made.id)
      const t = ERASE[lang]
      await expect(page.getByRole('button', { name: t.button, exact: true })).toBeVisible()

      let bookingId: number | null = null
      if (meanwhile === 'a visit is linked') {
        const b = await officeBooking(`Sample ${made.last}`, made.tel)
        bookingId = b.id
        const linked = await desk.post(`/staff/bookings/${String(b.id)}/link/`, {
          patient: String(made.id),
        })
        expect(linked.status()).toBe(303)
      } else {
        const doc = await doctor()
        const written = await doc.post(`/en/staff/patients/${String(made.id)}/care/`, {
          text: `Sample note ${word()}`,
        })
        expect(written.status()).toBe(303)
        await doc.close()
      }

      await press(page, lang, made.number)
      await expect(page.getByRole('alert')).toContainText(t.changed)
      await expect(page.getByRole('checkbox', { name: t.tick, exact: true })).not.toBeChecked()
      expect(deletedAt(made.id), 'nothing is deleted').toBeNull()
      if (bookingId !== null) {
        expect(sql(`SELECT status FROM booking WHERE id = ${String(bookingId)}`)[0]?.status).toBe(
          'booked',
        )
      }
      expect(await sideways(page)).toBe(0)

      await press(page, lang, made.number)
      await expect(page).toHaveURL(new RegExp(`${PRE[lang]}/staff/admin/(#done)?$`))
      expect(deletedAt(made.id)).not.toBeNull()
      await desk.close()
    })
  }

  // ---------- BA-144: a visit's new record on a guardian's login ----------

  for (const [lang, view] of [
    ['fa', PHONE_VIEW],
    ['en', DESKTOP_VIEW],
  ] as const) {
    test(`BA-144, R70 (${lang}): at check-in the child's new record goes on the guardian's login: one record, the visit linked and arrived, no new login`, async ({
      page,
    }) => {
      await page.setViewportSize(view)
      await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
      const desk: Actor = await assistant()
      const parent = await patientWithLogin(desk)
      const child = `Child${word()}`
      const b = onToday(await officeBooking(`Sample ${child}`, fixtureMobile()))

      await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, PRE[lang])
      await expect(page).toHaveURL(new RegExp(`${PRE[lang]}/staff/`))
      await page.goto(`${PRE[lang]}/staff/bookings/${String(b.id)}/new-patient/`)
      const L =
        lang === 'fa'
          ? {
              radio: 'به حساب ولی یا همراه وصل شود (برای کودک)',
              guardian: 'شمارهٔ پرونده یا ایمیل حساب ولی',
              rel: 'نسبت ولی با بیمار',
              submit: 'ساختن پرونده',
              anyway: 'فرد دیگری است: ساختن پروندهٔ تازه',
            }
          : {
              radio: 'Link to a guardian’s or companion’s account (for a child)',
              guardian: 'Patient number or email of the guardian’s account',
              rel: 'Guardian’s relationship to the patient',
              submit: 'Create the record',
              anyway: 'It is someone else: create a new record',
            }
      await page.getByRole('radio', { name: L.radio, exact: true }).check()
      await page.getByLabel(L.guardian, { exact: true }).fill(parent.number)
      await page.getByLabel(L.rel, { exact: true }).selectOption('father')
      await page.getByRole('button', { name: L.submit, exact: true }).click()
      await expect(page).toHaveURL(new RegExp(`${PRE[lang]}/staff/day/`))

      const records = patientByLast(child)
      expect(records).toHaveLength(1)
      const pid = Number(records[0]?.id)
      // No login of the child's own. Not a count of all logins: other tests make logins meanwhile.
      const own = q(String(records[0]?.number))
      expect(sql(`SELECT id FROM login WHERE sign_in = ${own}`), 'no new login').toEqual([])
      expect(
        sql(`SELECT login_id, relationship FROM login_patient WHERE patient_id = ${String(pid)}`),
      ).toEqual([{ login_id: loginIdOf(parent.number), relationship: 'father' }])
      expect(
        sql(`SELECT patient_id, visit_state FROM booking WHERE id = ${String(b.id)}`)[0],
      ).toEqual({ patient_id: pid, visit_state: 'arrived' })

      await page.context().clearCookies()
      await uiSignIn(page, parent.number, parent.password, PRE[lang])
      await expect(page).toHaveURL(new RegExp(`${PRE[lang]}/portal/`))
      await page.goto(`${PRE[lang]}/portal/details/`)
      await expect(page.getByRole('main')).toContainText(parent.last)
      await expect(page.locator('body')).toContainText(child)
      await desk.close()
    })
  }
})

// ---------- BA-148: a sent form repeated ----------

const formToken = (html: string) =>
  must(/name="form_token" value="([^"]*)"/.exec(html)?.[1], 'a form token')

/** The page once it has its form and a free time, if it offers times: a built page may remember,
 *  for up to 30 seconds, what the test before this one turned off. */
async function formPage(http: APIRequestContext, path: string): Promise<string> {
  let html = ''
  await expect
    .poll(
      async () => {
        html = await (await http.get(path)).text()
        return html.includes('name="form_token"')
      },
      { message: `${path} has its form`, timeout: 45_000, intervals: [2_000] },
    )
    .toBe(true)
  return html
}

const freeSlots = (html: string) =>
  [...html.matchAll(/<input[^>]*name="slot"[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => !tag.includes('disabled'))
    .map((tag) => /value="([^"]+)"/.exec(tag)?.[1] ?? '')
    .filter((v) => v !== '')

const rows = (site: Site, table: 'booking' | 'request') =>
  Number(site.sql(`SELECT COUNT(*) AS n FROM ${table}`)[0]?.n)

/** The list of services cannot be read while `run` runs. */
async function unreadable(site: Site, run: () => Promise<void>) {
  site.sql('ALTER TABLE site_switch RENAME TO site_switch_away')
  try {
    await run()
  } finally {
    site.sql('ALTER TABLE site_switch_away RENAME TO site_switch')
  }
}

switched.describe('BA-148: a sent form repeated', () => {
  switched.afterEach(({ site }) => {
    allOn(site)
  })

  const PUBLIC = [
    ['booking', 'fa'],
    ['booking', 'ar'],
    ['booking', 'tg'],
    ['request', 'fa'],
    ['abroad', 'fa'],
    ['abroad', 'ar'],
    ['abroad', 'tg'],
  ] as const

  for (const [kind, lang] of PUBLIC) {
    switched(
      `BA-148 (${lang}, ${kind}): an accepted form sent again with everything off, or with the list unreadable, gets its own confirmation and stores nothing more`,
      async ({ site }) => {
        const restore = diaryMark(site)
        const http = await client(site)
        const page = { booking: '/booking/', request: '/request/', abroad: '/abroad/' }[kind]
        const action = kind === 'abroad' ? '/abroad/request/' : page
        const table = kind === 'booking' ? 'booking' : 'request'
        const html = await formPage(http, `${PRE[lang as Lang]}${page}`)
        const person = {
          first: 'Sample',
          last: word(),
          tel: fixtureMobile(),
          consent: 'on',
          reason: 'orbit',
        }
        const fields: Record<string, string> =
          kind === 'booking'
            ? {
                ...person,
                form_token: formToken(html),
                slot: must(freeSlots(html)[0], 'a free time'),
                child: 'no',
              }
            : kind === 'request'
              ? { ...person, form_token: formToken(html), whom: 'doctor' }
              : {
                  ...person,
                  // Empty in the built page, where a script fills it: the booking page's kind stands in.
                  form_token: formToken(await formPage(http, '/booking/')),
                  country: 'DE',
                  via: 'call',
                  tel_country: 'OM',
                  tel_cc: '968',
                  tel_was: 'IR',
                  tel: '9000 0031',
                }
        const send = (form: Record<string, string>) =>
          http.post(`${PRE[lang as Lang]}${action}`, { form, maxRedirects: 0 })

        const before = rows(site, table)
        const first = await send(fields)
        expect(first.status()).toBe(303)
        const confirmation = must(first.headers().location, 'the confirmation')

        await turnOff(site, 'everything')
        const off = await send(fields)
        expect([off.status(), off.headers().location]).toEqual([303, confirmation])
        // A form that was never accepted is refused.
        const fresh = await send({ ...fields, form_token: `${'a'.repeat(21)}A` })
        expect(fresh.status()).toBe(409)

        await unreadable(site, async () => {
          const again = await send(fields)
          expect([again.status(), again.headers().location]).toEqual([303, confirmation])
          const unknown = await send({ ...fields, form_token: `${'b'.repeat(21)}B` })
          expect(unknown.status()).toBe(503)
        })
        expect(rows(site, table)).toBe(before + 1)
        await http.dispose()
        restore()
      },
    )
  }

  const ALREADY = {
    fa: 'این فرم یک بار فرستاده شده است',
    en: 'This form was already sent',
  } as const

  for (const lang of ['fa', 'en'] as const) {
    switched(
      `BA-148, BA-99 (${lang}): a portal booking sent again with the portal's booking off, or with the list unreadable, is answered as while it was on, and never a second visit`,
      async ({ page, site }) => {
        const restore = diaryMark(site)
        const prefix = PRE[lang]
        await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
        await uiSignIn(page, SITE_SEEDED.mother, site.password, prefix)
        await expect(page).toHaveURL(new RegExp(`${prefix}/portal/`))
        await page.goto(`${prefix}/portal/book/`)
        await page.locator('input[name="reason"][value="orbit"]').check()
        await page.locator('form.form button[type="submit"]').click()
        await page.locator('input[name="slot"]:not([disabled])').first().check({ force: true })

        const before = rows(site, 'booking')
        const sent = page.waitForRequest((r) => r.method() === 'POST')
        await page
          .getByRole('main')
          .getByRole('button', {
            name: lang === 'fa' ? 'گرفتن نوبت در زمان انتخاب‌شده' : 'Book the chosen time',
          })
          .click()
        const request = await sent
        const body = must(request.postData(), 'what was sent')
        const answer = must(await request.response(), 'an answer')
        expect(answer.status()).toBe(303)
        const booked = rows(site, 'booking')
        expect(booked).toBeGreaterThan(before)

        const again = async () => {
          const answered = await page.request.post(request.url(), {
            data: body,
            headers: { 'content-type': 'application/x-www-form-urlencoded', origin: site.base },
            maxRedirects: 0,
          })
          const html = await answered.text()
          return {
            status: answered.status(),
            location: answered.headers().location ?? '',
            said: html.includes(ALREADY[lang]),
          }
        }
        // What the portal answers a repeated form with while booking is on is what it goes on
        // answering (contract Q20): "this form was already sent", and no second visit.
        const whileOn = await again()
        expect(whileOn).toEqual({ status: 409, location: '', said: true })
        await turnOff(site, 'booking.portal')
        expect(await again()).toEqual(whileOn)
        await unreadable(site, async () => {
          expect(await again()).toEqual(whileOn)
        })
        expect(rows(site, 'booking')).toBe(booked)
        restore()
      },
    )
  }
})
