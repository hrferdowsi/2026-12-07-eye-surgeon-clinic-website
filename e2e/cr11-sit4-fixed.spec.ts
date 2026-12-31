// cr-11-T61: tests that stay after sit rounds 4 and 5.
// 1. The desk half of bug cr-11-sit3-functional-3 (MK-93, #246): the admin or an assistant who saves
//    a doctor's weekly hours is told whose they are. The doctor's own half is in
//    cr11-fixed-bugs.spec.ts. The fixes of the round 4 bugs that were on develop are each named by
//    a test already (web/e2e, backend/worker/test, web/test).
// 2. BA-107 over the pages that build cycle 11 changed: axe, the keyboard and 320 px.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  assistant,
  clientAddress,
  handBackWebPlaces,
  loginIdOf,
  mobile,
  newStaff,
  officeBooking,
  patientWithLogin,
  q,
  settled,
  sideways,
  sql,
  tokenIn,
  uiSignIn,
  word,
  freeSlot,
} from './cr8-support.js'

test.use({ baseURL: BASE })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

type Lang = 'fa' | 'en'
const PREFIX: Record<Lang, '' | '/en'> = { fa: '', en: '/en' }
const WIDTHS = [320, 1280]

declare global {
  interface Window {
    kbLook: (el: Element) => string
  }
}

// ---------------------------------------------------------------- whose hours the desk saved

const DESK = {
  fa: { save: 'ثبت', said: (name: string) => `ساعت کار هفتگی ${name} ثبت شد.` },
  en: { save: 'Save', said: (name: string) => `The weekly hours of ${name} are saved.` },
} as const

for (const [role, lang] of [
  ['assistant', 'fa'],
  ['assistant', 'en'],
  ['admin', 'fa'],
  ['admin', 'en'],
] as const) {
  test(`MK-93 (${role}, ${lang}): after saving a doctor's weekly hours the answer names the doctor (bug cr-11-sit3-functional-3)`, async ({
    page,
  }) => {
    // A login of the test's own too: the server names the calendar this login saved last, so two
    // tests on one login would answer each other.
    const desk = await newStaff(role)
    await desk.actor.close()
    // A doctor of the test's own. With more than one calendar beside Dr Ferdousi's, the page can
    // name this one only if the server says whose hours were saved.
    const staff = await newStaff('doctor')
    await staff.actor.close()
    const id = Number(
      must(
        sql(`SELECT id FROM doctor WHERE login_id = ${String(loginIdOf(staff.email))}`)[0],
        'the calendar',
      ).id,
    )
    sql(
      `INSERT INTO doctor_hours (doctor_id, weekday, opens, closes, slot_minutes) VALUES (${String(id)}, 'mon', '10:00', '11:00', 30)`,
    )
    try {
      await uiSignIn(page, desk.email, desk.password, PREFIX[lang])
      // The admin's dashboard is a page under the staff's.
      await expect(page).toHaveURL(new RegExp(`${PREFIX[lang]}/staff/(admin/)?$`))
      await page.goto(`${PREFIX[lang]}/staff/doctors/${String(id)}/hours/`)
      await page.getByRole('main').getByRole('button', { name: DESK[lang].save }).click()
      await expect(
        page
          .getByRole('main')
          .getByRole('status')
          .filter({ hasText: DESK[lang].said(staff.name) }),
      ).toBeVisible()
    } finally {
      sql(`DELETE FROM doctor_hours WHERE doctor_id = ${String(id)}`)
      sql(`UPDATE doctor SET active = 0, login_id = NULL WHERE id = ${String(id)}`)
    }
  })
}

// ---------------------------------------------------------------- BA-107 on cycle 11's pages

/** Presses Tab through the page from its start. Gives the controls on screen that Tab never
 *  reached, and those that had the focus without any mark of it. A group of radios is one stop. */
async function keyboard(page: Page) {
  // The outline, shadow, border and ground of the control and of what draws it: its label, the box
  // beside a hidden input.
  await page.evaluate(() => {
    window.kbLook = (el) =>
      [el, el.nextElementSibling, el.parentElement, el.parentElement?.parentElement]
        .flatMap((near) =>
          near
            ? [null, '::before', '::after'].map((pseudo) => {
                const s = getComputedStyle(near, pseudo)
                const outline =
                  s.outlineStyle === 'none'
                    ? ''
                    : `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`
                return [outline, s.boxShadow, s.borderColor, s.backgroundColor].join(' ')
              })
            : [],
        )
        .join('|')
  })
  const total = await page.evaluate(() => {
    const controls = [
      ...document.querySelectorAll<HTMLElement>(
        'a[href], button, input:not([type="hidden"]), select, textarea, summary',
      ),
    ].filter(
      (el) =>
        !el.matches(':disabled') &&
        el.tabIndex >= 0 &&
        !el.closest('[inert]') &&
        el.checkVisibility({ visibilityProperty: true }),
    )
    ;(document.activeElement as HTMLElement | null)?.blur()
    window.scrollTo(0, 0)
    controls.forEach((el, i) => {
      el.dataset.kb =
        el instanceof HTMLInputElement && el.type === 'radio' ? `radio:${el.name}` : String(i)
      // How it looks without the focus: the mark is what differs from this.
      el.dataset.kbLook = window.kbLook(el)
    })
    return new Set(controls.map((el) => el.dataset.kb)).size
  })
  const reached = new Set<string>()
  const unmarked = new Set<string>()
  // Some stops are not controls of the list (a scrolling table) or are several in one (a date).
  for (let i = 0; i < total * 3 + 20 && reached.size < total; i += 1) {
    await page.keyboard.press('Tab')
    const at = await page.evaluate(() => {
      const el = document.activeElement
      if (!(el instanceof HTMLElement) || el.dataset.kb === undefined) return null
      const marked = window.kbLook(el) !== el.dataset.kbLook
      return {
        key: el.dataset.kb,
        marked,
        what: el.outerHTML.slice(0, 120),
      }
    })
    if (!at) continue
    reached.add(at.key)
    if (!at.marked) unmarked.add(at.what)
  }
  const missed = await page.evaluate(
    (seen) =>
      [...document.querySelectorAll<HTMLElement>('[data-kb]')]
        .filter((el) => !seen.includes(el.dataset.kb ?? ''))
        .map((el) => el.outerHTML.slice(0, 120)),
    [...reached],
  )
  return { missed, unmarked: [...unmarked], total }
}

/** BA-107 on the page that is open, at 320 and 1280 px. */
async function checkPage(page: Page, name: string) {
  await test.step(name, async () => {
    for (const width of WIDTHS) {
      const where = `${name} at ${String(width)} px`
      await page.setViewportSize({ width, height: 800 })
      // No transition: the focus mark is read as soon as the key is pressed.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await expect(page.getByRole('main'), where).toBeVisible()
      await settled(page)
      expect(await sideways(page), `${where}: nothing scrolls sideways`).toBeLessThanOrEqual(0)
      const found = (await new AxeBuilder({ page }).analyze()).violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
      )
      expect.soft(found, `${where}: axe`).toEqual([])
      const tab = await keyboard(page)
      expect(tab.total, `${where}: controls to reach`).toBeGreaterThan(0)
      expect.soft(tab.missed, `${where}: not reached by Tab`).toEqual([])
      expect.soft(tab.unmarked, `${where}: the focus is not to be seen`).toEqual([])
    }
  })
}

async function open(page: Page, path: string) {
  const answer = await page.goto(path)
  expect(answer?.status(), path).toBe(200)
}

/** A patient with a login and one visit that the office booked and linked. */
async function patientWithVisit() {
  const desk = await assistant()
  const made = await patientWithLogin(desk)
  const visit = await officeBooking(`Sample ${made.last}`, made.tel)
  const linked = await desk.post(`/staff/bookings/${String(visit.id)}/link/`, {
    patient: String(made.id),
  })
  expect(linked.status(), 'the visit is linked').toBe(303)
  const done = async () => {
    sql(`UPDATE booking SET status = 'cancelled' WHERE id = ${String(visit.id)}`)
    await Promise.all([desk.close(), made.actor.close()])
  }
  return { ...made, desk, visit, done }
}

for (const lang of ['fa', 'en'] as const) {
  const p = PREFIX[lang]

  test(`BA-107 (${lang}): the public booking page and its confirmation`, async ({ page }) => {
    test.setTimeout(300_000)
    await open(page, `${p}/booking/`)
    await checkPage(page, 'booking')

    const name = `Sample ${word()}`
    try {
      let location = ''
      for (let attempt = 0; attempt < 12 && location === ''; attempt += 1) {
        const form = await (await page.request.get(`${p}/booking/`)).text()
        const answer = await page.request.post(`${p}/booking/`, {
          headers: { Origin: BASE },
          maxRedirects: 0,
          form: {
            form_token: tokenIn(form),
            slot: freeSlot(form),
            name,
            tel: mobile(),
            child: 'no',
            reason: 'orbit',
            consent: 'on',
          },
        })
        if (answer.status() === 409) continue
        expect(answer.status(), 'the booking').toBe(303)
        location = must(answer.headers().location, 'where the answer leads')
      }
      handBackWebPlaces()
      await open(page, location)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        lang === 'fa' ? 'نوبت شما ثبت شد' : 'Your visit is booked',
      )
      await checkPage(page, 'the confirmation')
    } finally {
      sql(`UPDATE booking SET status = 'cancelled' WHERE name = ${q(name)}`)
    }
  })

  test(`BA-107 (${lang}): the patient's pages`, async ({ page }) => {
    test.setTimeout(600_000)
    const who = await patientWithVisit()
    try {
      await uiSignIn(page, who.number, who.password, p)
      await expect(page).toHaveURL(`${BASE}${p}/portal/`)
      for (const path of [
        '/portal/',
        '/portal/visits/',
        '/portal/details/change/',
        '/portal/people/new/',
      ]) {
        await open(page, `${p}${path}`)
        await checkPage(page, path)
      }
      await open(page, `${p}/portal/details/`)
      // The request to delete stands in a closed section: opened, so that it is checked too.
      await page
        .getByText(
          lang === 'fa' ? 'درخواست پاک کردن اطلاعات من' : 'Ask the office to delete my information',
          {
            exact: true,
          },
        )
        .click()
      await checkPage(page, '/portal/details/')

      await open(page, `${p}/portal/book/`)
      await checkPage(page, 'booking: whom to see')
      // Dr Ferdousi asks why the visit is wanted before the times are shown.
      await page
        .getByRole('radio', {
          name: lang === 'fa' ? 'مورد دیگر یا مطمئن نیستم' : 'Something else, or not sure',
        })
        .check()
      await page.locator('main form button[type="submit"]').click()
      await expect(page.locator('main input[name="slot"]').first()).toBeAttached()
      await checkPage(page, 'booking: the times')
    } finally {
      await who.done()
    }
  })

  test(`BA-107 (${lang}): the desk's day list and a patient's record`, async ({ page }) => {
    test.setTimeout(600_000)
    const who = await patientWithVisit()
    try {
      await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, p)
      await expect(page).toHaveURL(`${BASE}${p}/staff/`)
      const record = `${p}/staff/patients/${String(who.id)}/`
      for (const path of [
        `${p}/staff/day/${who.visit.date}/`,
        record,
        `${record}details/`,
        `${record}links/`,
      ]) {
        await open(page, path)
        await checkPage(page, path.replace(String(who.id), '{id}'))
      }
    } finally {
      await who.done()
    }
  })

  test(`BA-107 (${lang}): the admin's requests and the page that deletes`, async ({ page }) => {
    test.setTimeout(600_000)
    const who = await patientWithVisit()
    try {
      const asked = await who.actor.post('/portal/erase/', { sure: 'yes', record: String(who.id) })
      expect(asked.status(), 'the patient asks to be deleted').toBe(303)
      await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, p)
      await expect(page).toHaveURL(new RegExp(`${p}/staff/`))
      await open(page, `${p}/staff/admin-requests/`)
      await expect(page.getByRole('main')).toContainText(who.last)
      await checkPage(page, 'the requests')
      await open(page, `${p}/staff/admin/patients/${String(who.id)}/erase/`)
      await checkPage(page, 'the page that deletes')
    } finally {
      // Nothing is deleted; the request is taken back out of the admin's list.
      const its = `SELECT id FROM admin_request WHERE patient_id = ${String(who.id)}`
      sql(`DELETE FROM admin_request_event WHERE request_id IN (${its})`)
      sql(`DELETE FROM admin_request WHERE patient_id = ${String(who.id)}`)
      await who.done()
    }
  })
}
