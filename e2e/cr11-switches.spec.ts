// cr-11-T140: the list of online services (R26b; BA-106, BA-148, BA-149, BA-161, MK-86 to MK-88),
// on a Worker of this file's own (cr11-switches-support.ts). The words are copied from
// content/messages.md, "Online services switched off", and from the staff's list beside it.
//
// The patient's own pages while the portal's booking is off (cr-11-T56, DS-192) are under "BA-148,
// DS-192". Waiting: the office number in place of "Book a visit" on the visits page (contract
// 1.27.10) is not on develop yet; that test accepts the button, which leads to the closed page.
// The abroad form alone, and one language of a row alone against the abroad form, the footer and
// the other addresses, are cr-11-T150's (cr11-services-abroad.spec.ts).
//
// Every test ends with every service on again. A public page follows a change within 30 seconds
// (D58), so those pages are read again until they do, and no longer than that.
import AxeBuilder from '@axe-core/playwright'
import type { APIRequestContext, Browser, Page } from '@playwright/test'
import { AR_PUBLIC } from './ar/cr11-switches.js'
import { must } from './cr2-support.js'
import { clientAddress, mobile, otpIn, word } from './cr8-support.js'
import {
  SEEDED,
  allOn,
  client,
  csrfOf,
  expect,
  offNow,
  signedIn,
  test,
  turnOff,
  type Site,
} from './cr11-switches-support.js'

type Lang = 'fa' | 'en' | 'ar' | 'tg'
type Core = 'fa' | 'en'
const CORE: Core[] = ['fa', 'en']
const LANGS: Lang[] = ['fa', 'en', 'ar', 'tg']
const PRE: Record<Lang, string> = { fa: '', en: '/en', ar: '/ar', tg: '/tg' }
const HOME: Record<Lang, string> = { fa: '/fa/', en: '/en/', ar: '/ar/', tg: '/tg/' }
/** 30 seconds (D58), and room for the requests themselves on a loaded machine. */
const WITHIN = 45_000
const PHONE: Record<Lang, string> = {
  fa: '۰۲۱ ۲۲۸۴ ۵۸۱۲',
  en: '+98 21 2284 5812',
  ar: '+98 21 2284 5812',
  tg: '+98 21 2284 5812',
}

/** What a public page says (content/messages.md, tables A to C). */
const P: Record<
  Lang,
  { booking: string; hours: string; heading: string; second: string; full: RegExp; old: string }
> = {
  fa: {
    booking: 'فعلاً از اینجا نمی‌توانید آنلاین نوبت بگیرید. برای گرفتن نوبت با مطب تماس بگیرید.',
    hours: 'روزها و ساعت‌های مطب:',
    heading: 'نوبت خود را تلفنی بگیرید',
    second: 'درخواست تماس',
    full: /زمان خالی (نیست|ندارد|نمانده)/,
    old: 'نوبتتان همان لحظه ثبت می‌شود',
  },
  en: {
    booking: 'You cannot book online here at the moment. To book a visit, call the office.',
    hours: 'Office hours:',
    heading: 'Book your visit by phone',
    second: 'Request a call',
    full: /no free (time|appointment)/i,
    old: 'your visit is booked at once',
  },
  ar: AR_PUBLIC,
  tg: {
    booking: 'Ҳоло аз ин ҷо онлайн сабт шудан мумкин нест. Барои сабт ба кабинет занг занед.',
    hours: 'Вақти кори кабинет:',
    heading: 'Бо телефон ба қабул сабт шавед',
    second: 'Саволи худро ба кабинет фиристед',
    full: /вақти холӣ нест/,
    old: 'Онлайн ба қабул сабт шавед',
  },
}

const CALL: Record<Core, { withBooking: string; only: string; link: string; question: string }> = {
  fa: {
    withBooking:
      'فعلاً از اینجا نمی‌توانید درخواست تماس بفرستید. با مطب تماس بگیرید یا آنلاین نوبت بگیرید.',
    only: 'فعلاً از اینجا نمی‌توانید درخواست تماس بفرستید. با مطب تماس بگیرید.',
    link: 'درخواست تماس',
    question: 'مطب تماس می‌گیرد',
  },
  en: {
    withBooking: 'You cannot request a call here at the moment. Call the office, or book online.',
    only: 'You cannot request a call here at the moment. Call the office.',
    link: 'Request a call',
    question: 'Can the office call me',
  },
}

/** The words of the staff's list. */
const W = {
  fa: {
    title: 'خدمات آنلاین',
    sep: '، ',
    services: ['نوبت‌گیری آنلاین', 'نوبت‌گیری آنلاین', 'درخواست تماس', 'فرم بیماران خارج از ایران'],
    places: ['سایت', 'صفحهٔ بیمار (پس از ورود)', 'سایت', 'سایت'],
    where: ['در سایت', 'در صفحهٔ بیمار', 'در سایت', 'در سایت'],
    langs: { fa: 'فارسی', en: 'انگلیسی', ar: 'عربی', tg: 'تاجیکی' },
    rowOff: 'خاموش کردن در همهٔ زبان‌ها',
    everyOff: 'خاموش کردن همه',
    everyOn: 'روشن کردن همه',
    hint: 'هرچه را پیش از این هم خاموش بوده روشن می‌کند.',
    save: 'ثبت تغییرات',
    cancel: 'انصراف',
    go: 'خاموش کردن',
    nothing: 'چیزی تغییر نکرده است.',
    allOffDone: 'همهٔ خدمات آنلاین خاموش شد.',
    allOnDone: 'همهٔ خدمات آنلاین روشن شد.',
    off: 'خاموش شد:',
    on: 'روشن شد:',
    stays: 'تا وقتی کسی دوباره روشنش کند خاموش می‌ماند.',
    booked: 'نوبت‌های ثبت‌شده لغو نمی‌شوند و شما همچنان می‌توانید نوبت تلفنی ثبت کنید.',
    preview: 'بیماران این را می‌بینند:',
    askAll: 'همهٔ خدمات آنلاین خاموش شود؟',
    someOff: 'بعضی خدمات آنلاین خاموش است',
    allAreOff: 'همهٔ خدمات آنلاین خاموش است',
    goTo: 'رفتن به خدمات آنلاین',
    ask: 'برای تغییر آن با مدیر یا منشی صحبت کنید.',
    cardState: ['همه روشن است', 'بعضی خاموش است', 'همه خاموش است'],
    last: 'آخرین تغییر:',
    history: 'سابقه',
    doctorOnly: 'مدیر و منشی‌ها می‌توانند این فهرست را تغییر دهند.',
    histOff: (row: string) => `${row} را خاموش کرد`,
  },
  en: {
    title: 'Online services',
    sep: ', ',
    services: [
      'Online booking',
      'Online booking',
      'Call requests',
      'Form for patients from abroad',
    ],
    places: ['Public site', 'Patient page (after sign-in)', 'Public site', 'Public site'],
    where: [
      'on the public site',
      'on the patient page',
      'on the public site',
      'on the public site',
    ],
    langs: { fa: 'Persian', en: 'English', ar: 'Arabic', tg: 'Tajik' },
    rowOff: 'Turn off in all languages',
    everyOff: 'Turn everything off',
    everyOn: 'Turn everything on',
    hint: 'This also turns on whatever was off before.',
    save: 'Save changes',
    cancel: 'Cancel',
    go: 'Turn off',
    nothing: 'Nothing has changed.',
    allOffDone: 'All online services are off.',
    allOnDone: 'All online services are on.',
    off: 'Turned off:',
    on: 'Turned on:',
    stays: 'It stays off until someone turns it on again.',
    booked:
      'Visits already booked are not cancelled, and you can still add visits booked by phone.',
    preview: 'Patients will see this:',
    askAll: 'Turn all online services off?',
    someOff: 'Some online services are off',
    allAreOff: 'All online services are off',
    goTo: 'Go to online services',
    ask: 'To change this, speak to the admin or an assistant.',
    cardState: ['Everything is on', 'Some are off', 'Everything is off'],
    last: 'Last change:',
    history: 'History',
    doctorOnly: 'The admin and the assistants can change this list.',
    histOff: (row: string) => `Turned off ${row}`,
  },
}

const ROWS: { key: string; langs: Lang[] }[] = [
  { key: 'booking.public', langs: LANGS },
  { key: 'booking.portal', langs: CORE },
  { key: 'call.public', langs: CORE },
  { key: 'abroad.public', langs: LANGS },
]
const EVERY = ROWS.flatMap((r) => r.langs.map((l) => `${r.key}:${l}`)).sort()
const offIn = (row: string, langs: Lang[]) => langs.map((l) => `${row}:${l}`).sort()

// No service worker: a page it keeps may show the old state once (BA-148's named exception; the
// kept page is cr-11-T150's), which would make what a reload shows depend on the reload before.
test.use({ locale: 'fa', serviceWorkers: 'block' })
// Several waits of up to 30 seconds each are part of what is tested.
test.describe.configure({ timeout: 300_000 })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})
test.afterEach(({ site }) => {
  allOn(site)
  // R26a: the server takes 24 web bookings a day. The bookings stay, dated two days before, so
  // the next test on this server still finds the booking form (cr8-support's handBackWebPlaces).
  site.sql("UPDATE booking SET created_at = created_at - 172800 WHERE source = 'web'")
})

// ---------- The screen ----------

async function signInOn(
  page: Page,
  site: Site,
  user: string,
  lang: Core,
  password = site.password,
) {
  await page.goto(`${PRE[lang]}/sign-in/`)
  const en = lang === 'en'
  await page
    .getByLabel(en ? 'Patient number or email' : 'شمارهٔ پرونده یا ایمیل', { exact: true })
    .fill(user)
  await page.getByLabel(en ? 'Password' : 'رمز', { exact: true }).fill(password)
  await page.getByRole('button', { name: en ? 'Sign in' : 'ورود', exact: true }).click()
  await page.waitForURL((url) => !url.pathname.endsWith('/sign-in/'))
}

async function openList(page: Page, lang: Core) {
  await page.goto(`${PRE[lang]}/staff/switches/`)
  await expect(page.getByRole('heading', { level: 1, name: W[lang].title })).toBeVisible()
}

/** Another person's browser, signed in and on the list. */
async function colleague(browser: Browser, site: Site, user: string, lang: Core) {
  const context = await browser.newContext({
    baseURL: site.base,
    extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
  })
  const page = await context.newPage()
  await signInOn(page, site, user, lang)
  await openList(page, lang)
  return { context, page }
}

const tick = (page: Page, lang: Core, row: number, l: Lang) =>
  page.getByRole('checkbox', {
    name: [W[lang].services[row], W[lang].places[row], W[lang].langs[l]].join(W[lang].sep),
    exact: true,
  })

const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const rowButton = (page: Page, lang: Core, row: number, text: string) =>
  page.getByRole('button', {
    name: new RegExp(
      `^${literal(text)} ?: ${literal(`${must(W[lang].services[row], 'a row')}${W[lang].sep}${must(W[lang].places[row], 'a row')}`)}$`,
    ),
  })

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()

/** The reply to a save: the region that says what changed. */
const said = (page: Page) => page.getByRole('main').getByRole('status').first()

const heading = (page: Page) => page.getByRole('main').getByRole('heading', { level: 1 })

async function expectTicks(page: Page, lang: Core, off: string[]) {
  for (const [i, row] of ROWS.entries())
    for (const l of row.langs) {
      const box = tick(page, lang, i, l)
      if (off.includes(`${row.key}:${l}`)) await expect(box).not.toBeChecked()
      else await expect(box).toBeChecked()
    }
}

/** The list says what was saved in the newest second, so a save that the test reads the answer of
 *  waits until the second of the save before it has passed. No person saves twice in one second. */
const nextSecond = (site: Site) =>
  expect
    .poll(
      () =>
        Number(
          site.sql(
            "SELECT unixepoch() > COALESCE(MAX(at), 0) AS later FROM audit WHERE action = 'switches'",
          )[0]?.later,
        ),
      { intervals: [200] },
    )
    .toBe(1)

const historyCount = (site: Site) =>
  Number(site.sql("SELECT COUNT(*) AS n FROM audit WHERE action = 'switches'")[0]?.n)

// ---------- BA-149: the list ----------

for (const lang of CORE) {
  const w = W[lang]

  for (const who of ['admin', 'assistant'] as const) {
    test(`BA-149 (${lang}, ${who}): on fresh data the list has the four rows with 4, 2, 2 and 4 languages, all on`, async ({
      page,
      site,
    }) => {
      await signInOn(page, site, SEEDED[who], lang)
      await openList(page, lang)
      await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(12)
      await expectTicks(page, lang, [])
      for (let row = 0; row < 4; row += 1)
        await expect(rowButton(page, lang, row, w.rowOff)).toBeVisible()
      await expect(page.getByRole('button', { name: w.everyOff, exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: w.everyOn, exact: true })).toHaveCount(0)
    })

    test(`BA-149 (${lang}, ${who}): one language of each row goes off after one question, and on again with none`, async ({
      page,
      site,
    }) => {
      await signInOn(page, site, SEEDED[who], lang)
      await openList(page, lang)
      const picks: Lang[] = ['ar', 'en', 'fa', 'tg']
      for (const [row, l] of picks.entries()) {
        const key = `${must(ROWS[row], 'a row').key}:${l}`
        await nextSecond(site)
        await tick(page, lang, row, l).uncheck()
        await press(page, w.save)
        await expect(page.getByText(w.stays)).toBeVisible()
        await press(page, w.go)
        await expect(said(page)).toContainText(w.off)
        await expect(said(page)).toContainText(w.where[row] ?? '')
        expect(offNow(site)).toEqual([key])
        await nextSecond(site)
        await tick(page, lang, row, l).check()
        await press(page, w.save)
        // No question: the answer is the list itself.
        await expect(said(page)).toContainText(w.on)
        expect(offNow(site)).toEqual([])
      }
    })
  }

  test(`BA-149, MK-88 (${lang}): two presses turn one row off in all its languages; the question names it and shows what patients read; leaving changes nothing`, async ({
    page,
    site,
  }) => {
    await signInOn(page, site, SEEDED.assistant, lang)
    for (const [row, r] of ROWS.entries()) {
      await openList(page, lang)
      await rowButton(page, lang, row, w.rowOff).click()
      const question = heading(page)
      await expect(question).toContainText(w.where[row] ?? '')
      await expect(page.getByText(w.preview)).toBeVisible()
      await expect(page.getByText(w.stays)).toBeVisible()
      if (row < 2) await expect(page.getByText(w.booked)).toBeVisible()
      else await expect(page.getByText(w.booked)).toHaveCount(0)
      // What a patient reads, in the first language of the row.
      const main = page.getByRole('main')
      if (r.key.startsWith('booking'))
        await expect(main).toContainText(P.fa.booking.replace(/\.$/, '').split('.')[0] ?? '')
      if (r.key === 'call.public')
        await expect(main).toContainText(CALL.fa.only.split('.')[0] ?? '')
      await page.getByRole('link', { name: w.cancel, exact: true }).click()
      expect(offNow(site), 'leaving changes nothing').toEqual([])

      await nextSecond(site)
      await rowButton(page, lang, row, w.rowOff).click()
      await press(page, w.go)
      await expect(said(page)).toContainText(w.off)
      expect(offNow(site)).toEqual(offIn(r.key, r.langs))
      allOn(site)
    }
  })

  test(`BA-149, MK-88 (${lang}): two presses turn everything off, the question names every row; turning on asks nothing, and also turns on what was off before`, async ({
    page,
    site,
  }) => {
    await signInOn(page, site, SEEDED.admin, lang)
    await openList(page, lang)
    // Arabic booking was off before.
    await tick(page, lang, 0, 'ar').uncheck()
    await press(page, w.save)
    await press(page, w.go)
    await expect(said(page)).toContainText(w.off)
    await expect(page.getByText(w.hint)).toBeVisible()

    await nextSecond(site)
    await press(page, w.everyOff)
    await expect(heading(page)).toHaveText(w.askAll)
    for (const [row, name] of w.services.entries()) {
      const line = page
        .getByRole('listitem')
        .filter({ hasText: w.where[row] ?? '' })
        .filter({ hasText: new RegExp(literal(name), 'i') })
      await expect(line.first()).toBeVisible()
    }
    await press(page, w.everyOff)
    await expect(said(page)).toContainText(w.allOffDone)
    expect(offNow(site)).toEqual(EVERY)
    await expect(page.getByText(w.hint)).toBeVisible()

    await nextSecond(site)
    await press(page, w.everyOn)
    await expect(said(page)).toContainText(w.allOnDone)
    expect(offNow(site)).toEqual([])
    await expectTicks(page, lang, [])
  })
}

test('BA-149: two assistants have the list open; one turns row 3 off, the other then turns Arabic off in row 1, and both are off', async ({
  browser,
  site,
}) => {
  const first = await colleague(browser, site, SEEDED.assistant, 'en')
  const second = await colleague(browser, site, SEEDED.assistant, 'en')
  await rowButton(first.page, 'en', 2, W.en.rowOff).click()
  await press(first.page, W.en.go)
  await expect(said(first.page)).toContainText(W.en.off)
  await nextSecond(site)
  await tick(second.page, 'en', 0, 'ar').uncheck()
  await press(second.page, W.en.save)
  await press(second.page, W.en.go)
  await expect(said(second.page)).toContainText(W.en.off)
  const off = [...offIn('call.public', CORE), 'booking.public:ar'].sort()
  expect(offNow(site)).toEqual(off)
  await expectTicks(second.page, 'en', off)
  await first.context.close()
  await second.context.close()
})

test('BA-149: everything goes off from a page that is out of date, also a language turned on again while the question stood', async ({
  page,
  browser,
  site,
}) => {
  await signInOn(page, site, SEEDED.admin, 'en')
  await openList(page, 'en')
  const other = await colleague(browser, site, SEEDED.assistant, 'en')
  await tick(other.page, 'en', 0, 'tg').uncheck()
  await press(other.page, W.en.save)
  await press(other.page, W.en.go)
  await expect(said(other.page)).toContainText(W.en.off)
  // The first page still shows everything on.
  await press(page, W.en.everyOff)
  await expect(heading(page)).toHaveText(W.en.askAll)
  // While the question stands, the other turns Tajik on again.
  await nextSecond(site)
  await openList(other.page, 'en')
  await tick(other.page, 'en', 0, 'tg').check()
  await press(other.page, W.en.save)
  await expect(said(other.page)).toContainText(W.en.on)
  await nextSecond(site)
  await press(page, W.en.everyOff)
  await expect(said(page)).toContainText(W.en.allOffDone)
  expect(offNow(site)).toEqual(EVERY)
  await other.context.close()
})

test('BA-149: Enter in a tick never turns a whole row or everything off', async ({
  page,
  site,
}) => {
  await signInOn(page, site, SEEDED.assistant, 'en')
  await openList(page, 'en')
  for (const [row, r] of ROWS.entries()) {
    await openList(page, 'en')
    await tick(page, 'en', row, must(r.langs[0], 'a language')).press('Enter')
    await expect(said(page)).toContainText(W.en.nothing)
    expect(offNow(site)).toEqual([])
    // With one tick taken off, Enter asks about that one language only.
    await openList(page, 'en')
    const box = tick(page, 'en', row, 'en')
    await box.uncheck()
    await box.press('Enter')
    await expect(heading(page)).toContainText('in English')
    await page.getByRole('link', { name: W.en.cancel, exact: true }).click()
    expect(offNow(site)).toEqual([])
  }
})

test('BA-149: an unsaved tick in one row is not saved by another row`s button or by "everything"', async ({
  page,
  site,
}) => {
  await signInOn(page, site, SEEDED.assistant, 'en')
  await openList(page, 'en')
  const before = historyCount(site)
  await nextSecond(site)
  await tick(page, 'en', 0, 'ar').uncheck()
  await rowButton(page, 'en', 2, W.en.rowOff).click()
  await expect(heading(page)).toContainText('call requests')
  await expect(heading(page)).not.toContainText('booking')
  await press(page, W.en.go)
  await expect(said(page)).toContainText('call requests')
  await expect(said(page)).not.toContainText('booking')
  expect(offNow(site)).toEqual(offIn('call.public', CORE))
  await expect(tick(page, 'en', 0, 'ar')).toBeChecked()
  expect(historyCount(site) - before).toBe(1)

  await nextSecond(site)
  // "Everything on" with another unsaved tick: only what was off comes on.
  await tick(page, 'en', 3, 'tg').uncheck()
  await press(page, W.en.everyOn)
  await expect(said(page)).not.toContainText('abroad')
  expect(offNow(site)).toEqual([])
  await expect(tick(page, 'en', 3, 'tg')).toBeChecked()
  expect(historyCount(site) - before).toBe(2)
})

test('BA-149: a save of two rows leaves two history lines with who, when and what; a save that changes nothing leaves none', async ({
  page,
  site,
}) => {
  await signInOn(page, site, SEEDED.assistant, 'en')
  await openList(page, 'en')
  const before = historyCount(site)
  await press(page, W.en.save)
  await expect(said(page)).toContainText(W.en.nothing)
  expect(historyCount(site)).toBe(before)

  await tick(page, 'en', 0, 'ar').uncheck()
  await tick(page, 'en', 2, 'fa').uncheck()
  await press(page, W.en.save)
  await expect(heading(page)).toHaveText('Turn these off?')
  await press(page, W.en.go)
  await expect(said(page)).toContainText(W.en.off)
  expect(historyCount(site) - before).toBe(2)
  const lines = page.getByRole('region', { name: W.en.history }).getByRole('listitem')
  const name = String(
    site.sql(`SELECT name_en FROM login WHERE sign_in = '${SEEDED.assistant}'`)[0]?.name_en,
  )
  const newest = [await lines.nth(0).innerText(), await lines.nth(1).innerText()].sort()
  expect(newest[0]).toContain('Turned off call requests on the public site in Persian')
  expect(newest[1]).toContain('Turned off online booking on the public site in Arabic')
  for (const line of newest) {
    expect(line).toContain(name)
    expect(line).toMatch(/\d{4}, \d{2}:\d{2}/)
  }
})

test('BA-149, MK-88: an admin acting as an assistant is named "[admin] as [user]" in the history and the reminder', async ({
  page,
  site,
}) => {
  await signInOn(page, site, SEEDED.admin, 'en')
  const nameOf = (user: string) =>
    String(site.sql(`SELECT name_en FROM login WHERE sign_in = '${user}'`)[0]?.name_en)
  const id = String(site.sql(`SELECT id FROM login WHERE sign_in = '${SEEDED.assistant}'`)[0]?.id)
  await page.goto('/en/staff/switches/')
  const csrf = await page.locator('input[name="csrf"]').first().inputValue()
  const act = await page.request.post(`/en/staff/admin/act/${id}/`, {
    headers: { Origin: site.base },
    form: { csrf, reason: 'Checking the list of services' },
    maxRedirects: 0,
  })
  expect(act.status()).toBe(303)
  await openList(page, 'en')
  await rowButton(page, 'en', 2, W.en.rowOff).click()
  await press(page, W.en.go)
  const who = `${nameOf(SEEDED.admin)} as ${nameOf(SEEDED.assistant)}`
  await expect(
    page.getByRole('region', { name: W.en.history }).getByRole('listitem').first(),
  ).toContainText(who)
  await page.goto('/en/staff/')
  await expect(page.getByRole('main')).toContainText(`by ${who}`)
})

for (const lang of CORE) {
  const w = W[lang]
  test(`BA-149 (${lang}): a doctor sees the state and the history, and has no control`, async ({
    page,
    site,
  }) => {
    await turnOff(site, { row: 'booking.public', langs: ['ar'] })
    await signInOn(page, site, SEEDED.doctor, lang)
    await openList(page, lang)
    const main = page.getByRole('main')
    await expect(main.getByText(w.doctorOnly)).toBeVisible()
    await expect(main.getByRole('checkbox')).toHaveCount(0)
    await expect(main.getByRole('button')).toHaveCount(0)
    await expect(main).toContainText(w.langs.ar)
    await expect(main.getByRole('region', { name: w.history })).toBeVisible()
  })
}

test('BA-149: a direct request by a doctor, a patient or a visitor is refused, and so is a row or language that does not exist', async ({
  site,
}) => {
  const doctor = await signedIn(site, SEEDED.doctor)
  const patient = await signedIn(site, SEEDED.mother)
  const visitor = await client(site)
  const send = async (http: APIRequestContext, csrf: string, form: Record<string, string>) =>
    (await http.post('/en/staff/switches/', { form: { csrf, ...form }, maxRedirects: 0 })).status()
  for (const http of [doctor, patient]) {
    const csrf = await csrfOf(http)
    expect(await send(http, csrf, { all: 'off' })).toBe(403)
    expect(await send(http, csrf, { change: 'call.public:fa=0' })).toBe(403)
  }
  // A GET of the other area's page goes to the session's own home (contract P8).
  const looked = await patient.get('/en/staff/switches/', { maxRedirects: 0 })
  expect([looked.status(), looked.headers().location]).toEqual([303, '/en/portal/'])
  expect(await send(visitor, 'x', { all: 'off' })).toBeGreaterThanOrEqual(300)
  expect(offNow(site)).toEqual([])

  const staff = await signedIn(site, SEEDED.assistant)
  const csrf = await csrfOf(staff)
  for (const form of [
    { change: 'call.public:ar=0' },
    { change: 'booking.portal:tg=0' },
    { change: 'call.portal:fa=0' },
    { change: 'abroad.portal:en=0' },
    { row: 'call.portal', set: 'off' },
  ] as Record<string, string>[]) {
    expect(await send(staff, csrf, form), JSON.stringify(form)).toBe(422)
  }
  expect(offNow(site)).toEqual([])
  for (const http of [doctor, patient, visitor, staff]) await http.dispose()
})

// ---------- BA-106, MK-88: the homes ----------

for (const lang of CORE) {
  const w = W[lang]
  for (const who of ['admin', 'assistant', 'doctor'] as const) {
    test(`BA-106, BA-149, MK-88 (${lang}): the ${who}'s home has the card, and the reminder only while something is off`, async ({
      page,
      site,
    }) => {
      await signInOn(page, site, SEEDED[who], lang)
      await page.goto(`${PRE[lang]}/staff/`)
      const main = page.getByRole('main')
      const card = main.getByRole('link', { name: new RegExp(`^${w.title} `) })
      await expect(card).toContainText(w.cardState[0] ?? '')
      await expect(main.getByText(w.someOff)).toHaveCount(0)

      await turnOff(site, { row: 'booking.public', langs: ['ar', 'tg'] })
      await page.reload()
      await expect(card).toContainText(w.cardState[1] ?? '')
      await expect(main.getByText(w.someOff)).toBeVisible()
      const langs = lang === 'en' ? 'in Arabic and Tajik' : `به ${w.langs.ar} و ${w.langs.tg}`
      const line = main.getByRole('listitem').filter({ hasText: w.where[0] ?? '' })
      await expect(line).toContainText(new RegExp(`${literal(w.services[0] ?? '')}.*${langs}`))
      await expect(line).toContainText(w.last)
      const boss = String(
        site.sql(`SELECT name_fa, name_en FROM login WHERE sign_in = '${SEEDED.admin}'`)[0]?.[
          `name_${lang}`
        ],
      )
      await expect(line).toContainText(boss)
      await expect(line).toContainText(/\d{2}:\d{2}|[۰-۹]{2}:[۰-۹]{2}/)
      if (who === 'doctor') {
        await expect(main.getByText(w.ask)).toBeVisible()
        await expect(main.getByRole('link', { name: w.goTo })).toHaveCount(0)
      } else {
        await main.getByRole('link', { name: w.goTo }).click()
        await expect(heading(page)).toHaveText(w.title)
        await page.goto(`${PRE[lang]}/staff/`)
      }

      await turnOff(site, 'everything')
      await page.reload()
      await expect(card).toContainText(w.cardState[2] ?? '')
      await expect(main.getByText(w.allAreOff, { exact: true })).toBeVisible()

      allOn(site)
      await page.reload()
      await expect(card).toContainText(w.cardState[0] ?? '')
      await expect(main.getByText(w.allAreOff, { exact: true })).toHaveCount(0)
      await expect(main.getByText(w.someOff)).toHaveCount(0)
    })
  }
}

// ---------- BA-149: keyboard, 360 px, no script, axe ----------

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

async function sound(page: Page, where: string) {
  // Entrance animations end first: axe would read a fading box's colours.
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)))
  })
  const axe = await new AxeBuilder({ page }).withTags(WCAG).analyze()
  expect(
    axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join()}`),
    `${where}: axe`,
  ).toEqual([])
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(wide, `${where}: sideways scroll`).toBe(0)
}

for (const lang of CORE)
  for (const width of [360, 1280])
    test(`BA-149 (${lang}, ${String(width)} px): the list, the question, the answer, the home and the doctor's view pass axe without sideways scroll`, async ({
      page,
      browser,
      site,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      await signInOn(page, site, SEEDED.admin, lang)
      await openList(page, lang)
      await sound(page, 'the list, all on')
      await press(page, W[lang].everyOff)
      await expect(heading(page)).toHaveText(W[lang].askAll)
      await sound(page, 'the question')
      await press(page, W[lang].everyOff)
      await expect(said(page)).toContainText(W[lang].allOffDone)
      await sound(page, 'the list, all off')
      await page.goto(`${PRE[lang]}/staff/`)
      await sound(page, 'the home')
      const doc = await colleague(browser, site, SEEDED.doctor, lang)
      await doc.page.setViewportSize({ width, height: 800 })
      await sound(doc.page, 'the doctor’s list')
      await doc.context.close()
    })

test('BA-149: by keyboard alone a row goes off and everything comes on again', async ({
  page,
  site,
}) => {
  await signInOn(page, site, SEEDED.assistant, 'en')
  await openList(page, 'en')
  const reach = async (target: ReturnType<Page['getByRole']>) => {
    await expect(target).toBeVisible()
    for (let i = 0; i < 80; i += 1) {
      if (await target.evaluate((el) => el === document.activeElement)) return
      await page.keyboard.press('Tab')
    }
    throw new Error('not reached by Tab')
  }
  await reach(rowButton(page, 'en', 1, W.en.rowOff))
  await page.keyboard.press('Enter')
  await expect(heading(page)).toContainText('patient page')
  await reach(page.getByRole('button', { name: W.en.go, exact: true }))
  await page.keyboard.press('Enter')
  await expect(said(page)).toContainText(W.en.off)
  expect(offNow(site)).toEqual(offIn('booking.portal', CORE))
  await openList(page, 'en')
  await reach(page.getByRole('button', { name: W.en.everyOn, exact: true }))
  await page.keyboard.press('Enter')
  await expect(said(page)).toContainText(W.en.on)
  expect(offNow(site)).toEqual([])
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('BA-149: a language, a row and everything go off and on again', async ({ page, site }) => {
    await signInOn(page, site, SEEDED.assistant, 'en')
    await openList(page, 'en')
    await tick(page, 'en', 3, 'tg').uncheck()
    await press(page, W.en.save)
    await press(page, W.en.go)
    await expect(said(page)).toContainText(W.en.off)
    expect(offNow(site)).toEqual(['abroad.public:tg'])
    await rowButton(page, 'en', 0, W.en.rowOff).click()
    await press(page, W.en.go)
    expect(offNow(site)).toEqual([...offIn('booking.public', LANGS), 'abroad.public:tg'].sort())
    await press(page, W.en.everyOff)
    await press(page, W.en.everyOff)
    await expect(said(page)).toContainText(W.en.allOffDone)
    await press(page, W.en.everyOn)
    await expect(said(page)).toContainText(W.en.allOnDone)
    expect(offNow(site)).toEqual([])
  })
})

// ---------- BA-148, MK-86: booking off ----------

/** Reads the address again until the page's text holds `words`, at most the 30 seconds of D58. */
async function follows(page: Page, path: string, words: string) {
  await expect(async () => {
    const answer = await page.goto(path)
    expect(answer?.status(), path).toBe(200)
    await expect(page.getByRole('main')).toContainText(words, { timeout: 1_000 })
  }, `${path} follows the list within 30 seconds`).toPass({ timeout: WITHIN, intervals: [2_000] })
}

async function sitemap(http: APIRequestContext, lang: Lang): Promise<string[]> {
  const xml = await (await http.get('/sitemap.xml')).text()
  const all = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (m) => new URL(must(m[1], 'an address')).pathname,
  )
  return all.filter((path) =>
    lang === 'fa' ? !/^\/(en|ar|tg)\//.test(path) : path.startsWith(`/${lang}/`),
  )
}

/** The page has no booking form and offers no time, and does not say that none is free. */
async function closedBooking(page: Page, lang: Lang, second: boolean) {
  const main = page.getByRole('main')
  await expect(main).toContainText(P[lang].booking)
  await expect(main).toContainText(PHONE[lang])
  await expect(main).toContainText(P[lang].hours)
  await expect(main.locator('input[name="slot"]')).toHaveCount(0)
  await expect(main.getByRole('radio')).toHaveCount(0)
  await expect(main.getByRole('textbox')).toHaveCount(0)
  await expect(main.getByRole('button')).toHaveCount(0)
  expect(await main.innerText()).not.toMatch(P[lang].full)
  await expect(main.getByRole('link', { name: P[lang].second, exact: true })).toHaveCount(
    second ? 1 : 0,
  )
}

for (const lang of LANGS) {
  test(`BA-148, MK-86 (${lang}): with booking off the booking page and the home card say to call, with number, hours and the second way; checked on a phone`, async ({
    page,
    site,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    const map = await client(site)
    const listed = await sitemap(map, lang)
    await page.goto(`${PRE[lang]}/booking/`)
    await expect(page.locator('input[name="slot"]').first()).toBeAttached()
    const head = async () => ({
      title: await page.title(),
      robots: await page
        .locator('meta[name="robots"]')
        .evaluateAll((all) => all.map((m) => m.getAttribute('content'))),
    })
    const on = await head()
    await turnOff(site, 'booking.public')
    await follows(page, `${PRE[lang]}/booking/`, P[lang].booking)
    await closedBooking(page, lang, true)
    // Its title and what it says to search engines are as with booking on.
    expect(await head()).toEqual(on)
    await follows(page, HOME[lang], P[lang].heading)
    const main = page.getByRole('main')
    await expect(main).toContainText(P[lang].booking)
    await expect(main).toContainText(P[lang].hours)
    await expect(main).toContainText(PHONE[lang])
    expect(await main.innerText()).not.toContain(P[lang].old)

    // No page of the language keeps a promise of an online booking.
    const http = map
    const paths = await sitemap(http, lang)
    expect(paths.length).toBeGreaterThan(3)
    expect(paths, 'the sitemap is as before').toEqual(listed)
    const promising: string[] = []
    for (const path of [...paths, `${PRE[lang]}/booking/`]) {
      const answer = await http.get(path)
      expect(answer.status(), path).toBe(200)
      if ((await answer.text()).includes(P[lang].old)) promising.push(path)
    }
    expect(promising).toEqual([])
    await http.dispose()

    allOn(site)
    await expect(async () => {
      await page.goto(`${PRE[lang]}/booking/`)
      await expect(page.locator('input[name="slot"]').first()).toBeAttached({ timeout: 1_000 })
    }).toPass({ timeout: WITHIN, intervals: [2_000] })
  })
}

for (const lang of CORE) {
  // Needs the fix of bug cr-11-sit2-mobile-2-1 (backend-developer, cycle 9).
  test(`BA-148, DS-190, MK-86 (${lang}): with booking off the optometrist's booking page is the same closed page, not a refused form`, async ({
    page,
    site,
  }) => {
    await turnOff(site, 'booking.public')
    await follows(page, `${PRE[lang]}/booking/routine/`, P[lang].booking)
    await closedBooking(page, lang, true)
    await expect(page.getByRole('alert')).toHaveCount(0)
  })
}

// ---------- BA-148, MK-87: call requests off ----------

for (const lang of CORE) {
  test(`BA-148, MK-87 (${lang}): with call requests off the request page says so, no page offers a call request, and booking works`, async ({
    page,
    site,
  }) => {
    await turnOff(site, 'call.public')
    await follows(page, `${PRE[lang]}/request/`, CALL[lang].withBooking)
    const main = page.getByRole('main')
    await expect(main).toContainText(PHONE[lang])
    await expect(main).toContainText(P[lang].hours)
    await expect(main.getByRole('textbox')).toHaveCount(0)
    await expect(main.getByRole('button')).toHaveCount(0)

    const http = await client(site)
    // The request page reads the list for itself; a built page follows within 30 seconds.
    await expect
      .poll(
        async () =>
          (await (await http.get(HOME[lang])).text()).includes(`href="${PRE[lang]}/request/"`),
        {
          timeout: WITHIN,
          intervals: [2_000],
        },
      )
      .toBe(false)
    const offering: string[] = []
    for (const path of [...(await sitemap(http, lang)), `${PRE[lang]}/booking/`]) {
      const answer = await http.get(path)
      expect(answer.status(), path).toBe(200)
      const html = await answer.text()
      if (new RegExp(`href="${PRE[lang]}/request/(optometrist/)?"`).test(html)) offering.push(path)
    }
    expect(offering).toEqual([])
    await http.dispose()

    await page.goto(`${PRE[lang]}/booking/`)
    await expect(page.locator('input[name="slot"]').first()).toBeAttached()
  })
}

// ---------- BA-161: "Practical questions" ----------

interface Question {
  name: string
  text: string
}

interface DataNode {
  mainEntity?: { name: string; acceptedAnswer: { text: string } }[]
}

/** The questions of the page's structured data. */
async function asked(page: Page): Promise<Question[]> {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents()
  for (const block of blocks) {
    const data = JSON.parse(block) as { '@graph'?: DataNode[] } & DataNode
    for (const node of data['@graph'] ?? [data]) {
      const main = node.mainEntity
      if (main !== undefined)
        return main.map((q) => ({ name: q.name, text: q.acceptedAnswer.text }))
    }
  }
  return []
}

const squeezed = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Every question of the data is on the page with its answer, and the page has no other. */
async function dataMatchesPage(page: Page, data: Question[]) {
  const main = page.getByRole('main')
  await page.evaluate(() => {
    document.querySelectorAll('main details').forEach((d) => {
      d.setAttribute('open', '')
    })
  })
  const text = squeezed(await main.innerText())
  for (const q of data) {
    expect(text).toContain(squeezed(q.name))
    for (const line of q.text.split('\n')) expect(text).toContain(squeezed(line))
  }
}

for (const lang of CORE) {
  const other: Core = lang === 'fa' ? 'en' : 'fa'
  test(`BA-161, MK-86, MK-87 (${lang}): "Practical questions" and its data follow each service turned off alone; the other language is unchanged`, async ({
    page,
    site,
  }) => {
    const url = `${PRE[lang]}/questions/`
    const otherUrl = `${PRE[other]}/questions/`
    // A built page may remember, for up to 30 seconds, what the test before this one turned off.
    await expect(async () => {
      await page.goto(url)
      await expect(page.locator(`main a[href="${PRE[lang]}/request/"]`).first()).toBeAttached({
        timeout: 1_000,
      })
      expect(await page.getByRole('main').innerText()).not.toContain(P[lang].booking)
    }).toPass({ timeout: WITHIN, intervals: [2_000] })
    const before = await asked(page)
    await page.goto(otherUrl)
    const otherBefore = await asked(page)
    const sentence = P[lang].booking.replace(/\.$/, '')

    // Public booking off in this language.
    await turnOff(site, { row: 'booking.public', langs: [lang] })
    await follows(page, url, sentence)
    let data = await asked(page)
    // Persian has no structured data check where the page holds none.
    expect(data.length).toBe(before.length)
    if (data.length > 0) {
      const how = must(data[0], 'How do I book?')
      expect(squeezed(how.text).startsWith(sentence)).toBe(true)
      expect(how.text).toContain(PHONE[lang])
      expect(how.text.split(/(?<=\.)\s+/).length).toBeLessThanOrEqual(2)
      await dataMatchesPage(page, data)
    }
    expect(await page.getByRole('main').innerText()).not.toContain(P[lang].old)
    await page.goto(otherUrl)
    expect(await asked(page)).toEqual(otherBefore)
    allOn(site)

    // Call requests off in this language.
    await turnOff(site, { row: 'call.public', langs: [lang] })
    await expect(async () => {
      await page.goto(url)
      await expect(page.locator(`main a[href="${PRE[lang]}/request/"]`)).toHaveCount(0, {
        timeout: 1_000,
      })
    }).toPass({ timeout: WITHIN, intervals: [2_000] })
    await expect(page.getByRole('main')).not.toContainText(CALL[lang].question)
    data = await asked(page)
    if (before.length > 0) {
      expect(data.length).toBe(before.length - 1)
      expect(data.map((q) => q.name).join()).not.toContain(CALL[lang].question)
      await dataMatchesPage(page, data)
    }
    await page.goto(otherUrl)
    expect(await asked(page)).toEqual(otherBefore)
    allOn(site)

    // The portal's booking changes nothing here.
    await turnOff(site, 'booking.portal')
    await expect(async () => {
      await page.goto(url)
      expect(await asked(page)).toEqual(before)
    }).toPass({ timeout: WITHIN, intervals: [2_000] })
  })
}

// ---------- BA-148: everything off ----------

for (const lang of LANGS) {
  test(`BA-148, MK-86 (${lang}): with everything off the phone is offered and nothing else`, async ({
    page,
    site,
  }) => {
    await turnOff(site, 'everything')
    await follows(page, `${PRE[lang]}/booking/`, P[lang].booking)
    await closedBooking(page, lang, false)
    await follows(page, HOME[lang], P[lang].heading)
    // The home may still remember the test before this one: booking off, call requests on.
    await expect(async () => {
      await page.goto(HOME[lang])
      await expect(
        page.getByRole('main').getByRole('link', { name: P[lang].second, exact: true }),
      ).toHaveCount(0, { timeout: 1_000 })
      await expect(page.getByRole('main')).toContainText(P[lang].heading, { timeout: 1_000 })
    }).toPass({ timeout: WITHIN, intervals: [2_000] })
    if (lang === 'fa' || lang === 'en') {
      await follows(page, `${PRE[lang]}/request/`, CALL[lang].only)
      await expect(page.getByRole('main').getByRole('button')).toHaveCount(0)
      await expect(page.getByRole('main')).toContainText(PHONE[lang])
    }
    // No form of any of the three on any page of the language.
    const http = await client(site)
    const still: string[] = []
    for (const path of await sitemap(http, lang)) {
      const html = await (await http.get(path)).text()
      const forms = [...html.matchAll(/<form[^>]*action="([^"]*)"/g)].map((m) => m[1] ?? '')
      if (forms.some((a) => /\/(booking|request)\//.test(a))) still.push(`${path} ${forms.join()}`)
      if (new RegExp(`href="${PRE[lang]}/request/(optometrist/)?"`).test(html)) still.push(path)
      if (html.includes(P[lang].old)) still.push(`${path} promises`)
    }
    expect(still).toEqual([])
    await http.dispose()
  })
}

// ---------- What goes on working ----------

interface Sent {
  status: number
  location: string
  html: string
}

const formToken = (html: string) =>
  must(
    /name="form_token" value="([^"]*)"/.exec(html)?.[1],
    `a form token on ${(/<main[\s\S]*<\/main>/.exec(html)?.[0] ?? html).replace(/<[^>]+>|\s+/g, ' ').slice(0, 600)}`,
  )

/** A form's page once it has its form: a built page may remember, for up to 30 seconds, what the
 *  test before this one turned off. */
async function formPage(http: APIRequestContext, path: string): Promise<string> {
  let html = ''
  await expect
    .poll(
      async () => {
        html = await (await http.get(path)).text()
        return html.includes('name="form_token"')
      },
      { message: `${path} has its form`, timeout: WITHIN, intervals: [2_000] },
    )
    .toBe(true)
    // The message of a failure then shows what the page said instead.
    .catch(() => formToken(html))
  return html
}

function freeSlotIn(html: string): string {
  const free = [...html.matchAll(/<input[^>]*name="slot"[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => !tag.includes('disabled'))
    .map((tag) => /value="([^"]+)"/.exec(tag)?.[1] ?? '')
    .filter((v) => v !== '')
  return must(free[Math.floor(Math.random() * free.length)], 'a free time')
}

async function send(
  http: APIRequestContext,
  path: string,
  form: Record<string, string>,
): Promise<Sent> {
  const answer = await http.post(path, { form, maxRedirects: 0 })
  return {
    status: answer.status(),
    location: answer.headers().location ?? '',
    html: await answer.text(),
  }
}

/** The built abroad page holds an empty token that its script fills: one of the same kind as the
 *  booking page's stands for it. Nothing for the other forms, which have their own. */
async function abroadToken(http: APIRequestContext, kind: string) {
  if (kind !== 'abroad') return {}
  return { form_token: formToken(await (await http.get('/en/booking/')).text()) }
}

const personFields = () => ({ first: 'Sample', last: word(), tel: mobile(), consent: 'on' })

/** The fields of each public form; `page` is where its form is read, before anything goes off. */
const FORMS = {
  booking: {
    page: '/booking/',
    action: '/booking/',
    table: 'booking',
    fields: (html: string) => ({
      form_token: formToken(html),
      slot: freeSlotIn(html),
      child: 'no',
      reason: 'orbit',
      ...personFields(),
    }),
  },
  request: {
    page: '/request/',
    action: '/request/',
    table: 'request',
    fields: (html: string) => ({
      form_token: formToken(html),
      whom: 'doctor',
      reason: 'orbit',
      ...personFields(),
    }),
  },
  abroad: {
    page: '/abroad/',
    action: '/abroad/request/',
    table: 'request',
    fields: (html: string) => ({
      // Empty in the built page: abroadToken() gives one.
      form_token: formToken(html),
      country: 'DE',
      reason: 'orbit',
      via: 'call',
      tel_country: 'OM',
      tel_cc: '968',
      tel_was: 'IR',
      ...personFields(),
      tel: '9000 0031',
    }),
  },
} as const

const count = (site: Site, table: 'booking' | 'request') =>
  Number(site.sql(`SELECT COUNT(*) AS n FROM ${table}`)[0]?.n)

const WARNING: Record<'booking' | 'request' | 'abroad', Record<Core, string>> = {
  booking: {
    fa: 'این نوبت ثبت نشد',
    en: 'This visit was not booked',
  },
  request: { fa: 'درخواست شما فرستاده نشد', en: 'Your request was not sent' },
  abroad: { fa: 'پرسش شما فرستاده نشد', en: 'Your question was not sent' },
}

for (const kind of ['booking', 'request', 'abroad'] as const) {
  const f = FORMS[kind]
  for (const lang of CORE) {
    test(`BA-148 (${lang}, ${kind}): a form opened before the change and a direct POST store nothing, say so and keep the entries`, async ({
      site,
    }) => {
      const http = await client(site)
      const opened = await formPage(http, `${PRE[lang]}${f.page}`)
      const fields = { ...f.fields(opened), ...(await abroadToken(http, kind)) }
      await turnOff(site, 'everything')
      const before = count(site, f.table)
      const refused = await send(http, `${PRE[lang]}${f.action}`, fields)
      expect(refused.status).toBe(409)
      expect(refused.html).toContain(WARNING[kind][lang])
      expect(refused.html).toContain(fields.last)
      // Sent without any page opened.
      const direct = await send(http, `${PRE[lang]}${f.action}`, {
        ...fields,
        form_token: '',
      })
      expect(direct.status).toBe(409)
      expect(count(site, f.table)).toBe(before)
      await http.dispose()
    })
  }

  test(`BA-148 (${kind}): the same form sent again after it was accepted returns its reference and stores nothing more`, async ({
    site,
  }) => {
    const http = await client(site)
    const fields = {
      ...f.fields(await formPage(http, `/en${f.page}`)),
      ...(await abroadToken(http, kind)),
    }
    const before = count(site, f.table)
    const first = await send(http, `/en${f.action}`, fields)
    expect(first.status).toBe(303)
    await turnOff(site, 'everything')
    const again = await send(http, `/en${f.action}`, fields)
    expect(again.status).toBe(303)
    expect(again.location).toBe(first.location)
    expect(count(site, f.table)).toBe(before + 1)
    await http.dispose()
  })
}

test('BA-148: a booking form filled in the browser and sent after the change keeps what was typed and books nothing', async ({
  page,
  site,
}) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/en/booking/')
  const last = word()
  await page.getByRole('link', { name: 'Choose this time' }).click()
  await page
    .getByLabel('Patient’s first name')
    .or(page.getByLabel("Patient's first name"))
    .fill('Sample')
  await page.getByLabel('Patient’s last name').or(page.getByLabel("Patient's last name")).fill(last)
  await page.getByRole('textbox', { name: 'Number', exact: true }).fill(mobile().slice(1))
  await page.getByRole('group', { name: /child/i }).getByRole('radio', { name: 'No' }).check()
  await page.getByRole('radio', { name: 'Eye socket' }).check()
  await page.getByRole('checkbox', { name: /I agree/ }).check()
  await turnOff(site, 'booking.public')
  const before = count(site, 'booking')
  await page.getByRole('button', { name: /^Book/ }).click()
  await expect(page.getByRole('main')).toContainText(WARNING.booking.en)
  await expect(page.getByRole('main')).toContainText(PHONE.en)
  await expect(page.getByLabel(/last name/i)).toHaveValue(last)
  expect(count(site, 'booking')).toBe(before)
})

test('BA-148: a portal booking opened before the change stores nothing, and the portal offers no call request', async ({
  page,
  site,
}) => {
  await signInOn(page, site, SEEDED.mother, 'en')
  await page.goto('/en/portal/book/')
  await page.getByRole('radio', { name: 'Eye socket' }).check()
  await page.getByRole('button', { name: /^Continue/ }).click()
  await expect(page.locator('input[name="slot"]').first()).toBeAttached()
  const slot = page.locator('input[name="slot"]:not([disabled])').first()
  await slot.check({ force: true })
  await turnOff(site, 'booking.portal')
  const before = count(site, 'booking')
  const sent = page.waitForResponse((r) => r.request().method() === 'POST')
  await page.getByRole('main').getByRole('button', { name: 'Book the chosen time' }).click()
  expect((await sent).status()).toBe(409)
  expect(count(site, 'booking')).toBe(before)
  for (const lang of CORE)
    for (const path of ['/portal/', '/portal/book/', '/portal/visits/']) {
      await page.goto(`${PRE[lang]}${path}`)
      await expect(page.locator(`a[href="${PRE[lang]}/request/"]`), `${lang} ${path}`).toHaveCount(
        0,
      )
    }
})

for (const lang of CORE) {
  test(`BA-148 (${lang}): with everything off an earlier booking still shows as booked and can be cancelled`, async ({
    page,
    site,
  }) => {
    const http = await client(site)
    const fields = FORMS.booking.fields(await formPage(http, '/booking/'))
    const made = await send(http, `${PRE[lang]}/booking/`, fields)
    expect(made.status).toBe(303)
    const reference = must(
      site.sql(`SELECT reference FROM booking WHERE name LIKE '%${fields.last}%'`)[0]?.reference,
      'the reference',
    )
    await http.dispose()
    await turnOff(site, 'everything')
    await page.goto(`${PRE[lang]}/check/`)
    const en = lang === 'en'
    await page
      .getByRole('textbox', { name: en ? 'Reference' : 'کد پیگیری' })
      .fill(String(reference))
    await page
      .getByRole('textbox', { name: en ? 'Number' : 'شماره', exact: true })
      .fill(fields.tel.slice(1))
    await press(page, en ? 'Show the booking' : 'دیدن نوبت')
    const main = page.getByRole('main')
    await expect(main).toContainText(fields.last)
    await press(page, en ? 'Cancel this visit' : 'لغو این نوبت')
    await press(page, en ? 'Cancel the visit' : 'لغو نوبت')
    await expect(main).toContainText(en ? 'Your visit is cancelled' : 'نوبت شما لغو شد')
  })
}

test('BA-148: with everything off a patient signs in, sends a message and asks to change details', async ({
  page,
  site,
}) => {
  // The seeded patient has a change waiting for the office, and may have only one.
  site.sql("DELETE FROM admin_request WHERE kind = 'detail_change' AND status = 'open'")
  await turnOff(site, 'everything')
  await signInOn(page, site, SEEDED.mother, 'en')
  await expect(heading(page)).toHaveText('Home')
  await page.goto('/en/portal/record/')
  const text = `A test question ${word()}`
  await page.getByRole('textbox', { name: 'Your message to the office' }).fill(text)
  await press(page, 'Send the message')
  await expect(page.getByRole('main')).toContainText(text)
  await page.goto('/en/portal/details/change/')
  await page.getByRole('textbox', { name: 'City', exact: true }).fill(`Sample ${word()}`)
  await press(page, 'Send the request')
  await expect(page.getByRole('main')).toContainText(
    /office has your request|request has been sent|sent/i,
  )
})

const inAWeek = () => new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10)

test('BA-149, BA-148: with everything off staff enter a phone booking and handle a request received before', async ({
  page,
  site,
}) => {
  const http = await client(site)
  const asked_ = FORMS.request.fields(await formPage(http, '/en/request/'))
  expect((await send(http, '/en/request/', asked_)).status).toBe(303)
  await http.dispose()
  await turnOff(site, 'everything')
  await signInOn(page, site, SEEDED.assistant, 'en')

  await page.goto('/en/staff/requests/')
  const row = page.getByRole('main').getByRole('listitem').filter({ hasText: asked_.last })
  await row.getByRole('button', { name: /called/i }).click()
  await expect
    .poll(
      () => site.sql(`SELECT status FROM request WHERE name LIKE '%${asked_.last}%'`)[0]?.status,
    )
    .toBe('called')

  await page.goto(`/en/staff/bookings/new/month/${inAWeek()}/1/`)
  const slot = await page.locator('input[name="slot"]').last().getAttribute('value')
  const [date = '', time = ''] = must(slot, 'a free time').split('T')
  await page.goto(`/en/staff/bookings/new/${date}/${time.replace(':', '')}/`)
  const last = word()
  await page.getByRole('textbox', { name: /first name/i }).fill('Sample')
  await page.getByRole('textbox', { name: /last name/i }).fill(last)
  await page.getByRole('textbox', { name: 'Number', exact: true }).fill(mobile().slice(1))
  await page.getByRole('group', { name: /child/i }).getByRole('radio', { name: 'No' }).check()
  await page.getByRole('combobox', { name: 'Reason for the visit' }).selectOption('orbit')
  await press(page, 'Save the booking')
  await expect
    .poll(() => site.sql(`SELECT id FROM booking WHERE name LIKE '%${last}%'`).length)
    .toBe(1)
})

// ---------- BA-148, DS-192: the patient's pages while the portal's booking is off ----------

/** The portal's own words for booking and the next check-up, with booking on and off. */
const PT: Record<
  Core,
  {
    book: string
    checkup: string
    call: string
    still: string
    visits: string
    step: string
    cancel: string
    confirm: string
  }
> = {
  fa: {
    book: 'گرفتن نوبت',
    checkup: 'گرفتن نوبت این معاینه',
    call: 'برای گرفتن نوبت این معاینه با مطب تماس بگیرید:',
    still: 'نوبت‌هایی را که گرفته‌اید همچنان می‌توانید ببینید یا لغو کنید.',
    visits: 'نوبت‌ها',
    step: 'قدم بعدی',
    cancel: 'لغو این نوبت',
    confirm: 'لغو نوبت',
  },
  en: {
    book: 'Book a visit',
    checkup: 'Book this check-up',
    call: 'To book this check-up, call the office:',
    still: 'You can still see or cancel the visits you have booked.',
    visits: 'Visits',
    step: 'Next step',
    cancel: 'Cancel this visit',
    confirm: 'Cancel the visit',
  },
}

/** A patient of this test's own with a password of its own, a check-up due and no visit. */
async function ownPatient(site: Site) {
  const desk = await signedIn(site, SEEDED.assistant)
  const last = word()
  const made = await desk.post('/staff/patients/new/', {
    form: {
      csrf: await csrfOf(desk),
      first: 'Sample',
      last,
      tel: mobile(),
      consent: 'on',
      anyway: 'yes',
      login: 'new',
    },
    maxRedirects: 0,
  })
  expect(made.status(), 'the new record and its one-time password').toBe(200)
  const otp = otpIn(await made.text())
  await desk.dispose()
  const own = await client(site)
  const first = await own.post('/sign-in/', {
    form: { user: otp.signIn, pass: otp.password },
    maxRedirects: 0,
  })
  expect(first.status()).toBe(303)
  const password = `pw-${word()}-${word()}`
  const saved = await own.post('/password/', {
    form: { csrf: await csrfOf(own), new: password, again: password, agree: 'on' },
    maxRedirects: 0,
  })
  expect(saved.status(), 'the own password').toBe(303)
  await own.dispose()
  const id = Number(site.sql(`SELECT id FROM patient WHERE last_name = '${last}'`)[0]?.id)
  site.sql(
    `INSERT INTO follow_up (patient_id, kind, due_on, created_at, created_by)
     SELECT ${String(id)}, 'requested', date('now', '+20 days'), unixepoch(), id
     FROM login WHERE sign_in = '${SEEDED.doctor}'`,
  )
  return { id, last, number: otp.signIn, password }
}

/** A visit the office books for the record, more than a week ahead, so it can still be cancelled. */
async function bookFor(site: Site, patient: number) {
  const desk = await signedIn(site, SEEDED.assistant)
  const html = await formPage(desk, '/booking/')
  const slot = must(
    [...html.matchAll(/<input[^>]*name="slot"[^>]*>/g)]
      .map((m) => m[0])
      .filter((tag) => !tag.includes('disabled'))
      .map((tag) => /value="([^"]+)"/.exec(tag)?.[1] ?? '')
      .find((v) => v.slice(0, 10) > inAWeek()),
    'a free time more than a week ahead',
  )
  const made = await desk.post('/staff/bookings/', {
    form: {
      csrf: await csrfOf(desk),
      slot,
      patient: String(patient),
      child: 'no',
      reason: 'orbit',
    },
    maxRedirects: 0,
  })
  expect(made.status(), 'the office books while the portal`s booking is off').toBe(303)
  await desk.dispose()
}

for (const lang of CORE) {
  const other: Core = lang === 'fa' ? 'en' : 'fa'
  const t = PT[lang]
  const called = `${P[lang].booking.replace(/\.$/, '')}: ${PHONE[lang]}`

  test(`BA-148, BA-160, DS-192, MK-88 (${lang}): with the portal's booking off in this language the home card, the next step and the booking page say to call; a booked visit can still be seen and cancelled`, async ({
    page,
    site,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    const p = await ownPatient(site)
    await turnOff(site, { row: 'booking.portal', langs: [lang] })
    await signInOn(page, site, p.number, lang, p.password)
    const main = page.getByRole('main')
    const toBook = main.locator(`a[href="${PRE[lang]}/portal/book/"]`)
    const step = main.getByRole('region', { name: t.step })

    // The home: the card is no link and says to call, without hours; so does the next step.
    const card = main.getByRole('listitem').filter({ hasText: t.book }).filter({ hasText: called })
    await expect(card).toBeVisible()
    await expect(card.getByRole('link')).toHaveCount(1)
    await expect(card.getByRole('link')).toHaveAttribute('href', /^tel:/)
    await expect(step).toContainText(`${t.call} ${PHONE[lang]}`)
    await expect(step.getByRole('button')).toHaveCount(0)
    await expect(toBook).toHaveCount(0)
    await expect(main).not.toContainText(P[lang].hours)

    // The booking page, nothing booked: message, number, hours, and nothing about visits.
    await page.goto(`${PRE[lang]}/portal/book/`)
    await expect(main).toContainText(called)
    await expect(main).toContainText(P[lang].hours)
    await expect(main.getByRole('radio')).toHaveCount(0)
    await expect(main.getByRole('textbox')).toHaveCount(0)
    await expect(main.getByRole('button')).toHaveCount(0)
    await expect(main).not.toContainText(t.still)
    expect(await main.innerText()).not.toMatch(P[lang].full)

    // With a visit booked: the sentence and the way to it.
    await bookFor(site, p.id)
    await page.reload()
    await expect(main).toContainText(t.still)
    await main.getByRole('link', { name: t.visits, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`${PRE[lang]}/portal/visits/$`))
    await expect(main.getByRole('button', { name: t.cancel, exact: true })).toBeVisible()

    // The other language of the portal still books (BA-160).
    await page.goto(`${PRE[other]}/portal/book/`)
    await expect(main.getByRole('button').first()).toBeVisible()
    await expect(main).not.toContainText(P[other].booking.replace(/\.$/, ''))
    await page.goto(`${PRE[other]}/portal/`)
    await expect(main.getByRole('region', { name: PT[other].step })).toContainText(
      PT[other].checkup,
    )

    // Cancelling works with booking off.
    await page.goto(`${PRE[lang]}/portal/visits/`)
    await main.getByRole('button', { name: t.cancel, exact: true }).click()
    await main.getByRole('button', { name: t.confirm, exact: true }).click()
    await expect(main.getByRole('button', { name: t.cancel, exact: true })).toHaveCount(0)
    expect(site.sql(`SELECT status FROM booking WHERE patient_id = ${String(p.id)}`)).toEqual([
      { status: 'cancelled' },
    ])
  })

  test(`BA-148 (${lang}): with the portal's booking off the visits page offers no time to book: its way to book leads to the message`, async ({
    page,
    site,
  }) => {
    const p = await ownPatient(site)
    await bookFor(site, p.id)
    await turnOff(site, 'booking.portal')
    await signInOn(page, site, p.number, lang, p.password)
    await page.goto(`${PRE[lang]}/portal/visits/`)
    const main = page.getByRole('main')
    await expect(main.getByRole('button', { name: t.cancel, exact: true })).toBeVisible()
    await expect(main.locator(`a[href="${PRE[lang]}/request/"]`)).toHaveCount(0)
    // Waiting (contract 1.27.10): the number here in place of the button. Either is true today.
    const button = main.getByRole('link', { name: t.book, exact: true })
    if ((await button.count()) > 0) {
      await button.click()
      await expect(page).toHaveURL(new RegExp(`${PRE[lang]}/portal/book/$`))
    }
    await expect(main).toContainText(called)
  })
}

// ---------- The database away ----------

/** Every table is renamed, so no query of the application finds anything: D1 does not answer. */
function withoutDatabase(site: Site) {
  const names = site
    .sql(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name <> 'd1_migrations'",
    )
    .map((r) => String(r.name))
  for (const n of names) site.sql(`ALTER TABLE "${n}" RENAME TO "${n}__away"`)
  return () => {
    for (const n of names) site.sql(`ALTER TABLE "${n}__away" RENAME TO "${n}"`)
  }
}

for (const lang of CORE) {
  test(`BA-148 (${lang}): with the database unreachable booking, request and the abroad form say to call the office and store nothing`, async ({
    site,
  }) => {
    const http = await client(site)
    const sent = {
      booking: FORMS.booking.fields(await formPage(http, `${PRE[lang]}/booking/`)),
      request: FORMS.request.fields(await formPage(http, `${PRE[lang]}/request/`)),
      abroad: {
        ...FORMS.abroad.fields(await formPage(http, `${PRE[lang]}/abroad/`)),
        ...(await abroadToken(http, 'abroad')),
      },
    }
    const before = [count(site, 'booking'), count(site, 'request')]
    const restore = withoutDatabase(site)
    try {
      for (const kind of ['booking', 'request'] as const) {
        const answer = await http.get(`${PRE[lang]}${FORMS[kind].page}`)
        expect(answer.status(), `GET ${kind}`).toBe(503)
        const html = await answer.text()
        expect(html).toContain(PHONE[lang])
        expect(html).not.toMatch(/name="slot"/)
      }
      for (const kind of ['booking', 'request', 'abroad'] as const) {
        const answer = await send(http, `${PRE[lang]}${FORMS[kind].action}`, sent[kind])
        expect(answer.status, `POST ${kind}`).toBe(503)
        expect(answer.html).toContain(PHONE[lang])
      }
    } finally {
      restore()
    }
    expect([count(site, 'booking'), count(site, 'request')]).toEqual(before)
    await http.dispose()
  })
}
