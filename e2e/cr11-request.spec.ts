// cr-11-T31: "Request a call" on its own page (BA-97), the optional email (BA-98) and whom to see
// (BA-99), on the Worker.
import { expect, test } from '@playwright/test'
import {
  BASE,
  assistant,
  freeSlot,
  latinDigits,
  mobile,
  newPatient,
  q,
  sql,
  visitor,
  word,
} from './cr8-support.js'
import {
  handBackRequestPlace,
  pre,
  refusal,
  sendBooking,
  sendRequest,
  stored,
  textOf,
  valueIn,
  openOptional,
} from './cr11-support.js'
import { must } from './cr2-support.js'

test.use({ baseURL: BASE })

// ---------- BA-97 ----------

test('BA-97: "Request a call" has its own page in Persian and English, noindex and out of the sitemap; no booking step holds its form', async ({
  page,
}) => {
  const map = await (await page.request.get('/sitemap.xml')).text()
  for (const lang of ['fa', 'en'] as const) {
    const at = `${pre(lang)}/request/`
    await page.goto(at)
    await expect(
      page.locator('[data-form-region="request"] form, form[data-form-region="request"]').first(),
    ).toBeAttached()
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
    expect(map, at).not.toContain(`${at}<`)

    // The booking page links to it once; it holds no request form.
    await page.goto(`${pre(lang)}/booking/`)
    await expect(page.locator('[data-form-region="request"]')).toHaveCount(0)
    await expect(page.locator(`main a[href="${at}"]`)).toHaveCount(1)
    // The details step neither.
    const slot = freeSlot(await page.content())
    const label = page.locator(`label.slot:has(input[value="${slot}"])`)
    while (!(await label.isVisible())) await page.locator('[data-pager="next"]:visible').click()
    await label.click()
    const next = page.locator('[data-continue]')
    if (await next.isVisible()) await next.click()
    await expect(page.locator('#b-first')).toBeVisible()
    await expect(page.locator(`main a[href="${at}"]:visible`)).toHaveCount(0)

    // The office, patients-abroad and questions pages link to it.
    for (const path of ['office/', 'abroad/', 'questions/']) {
      await page.goto(`${pre(lang)}/${path}`)
      expect(
        await page.locator(`main a[href="${at}"]`).count(),
        `${pre(lang)}/${path} links to ${at}`,
      ).toBeGreaterThan(0)
    }
  }
  // Arabic and Tajik have no such page or link (BA-14).
  for (const lang of ['ar', 'tg']) {
    expect((await page.request.get(`/${lang}/request/`)).status(), lang).toBe(404)
    for (const path of ['', 'booking/', 'office/', 'abroad/']) {
      await page.goto(`/${lang}/${path}`)
      await expect(page.locator('a[href*="/request/"]'), `/${lang}/${path}`).toHaveCount(0)
    }
  }
})

test('BA-97: the confirmation page of a booking does not offer the request', async () => {
  const sent = await sendBooking({})
  expect(sent.status).toBe(303)
  const answer = await (await (await assistant()).get(sent.location)).text()
  expect(answer).not.toMatch(/<main[\s\S]*href="\/request\/"[\s\S]*<\/main>/)
})

for (const lang of ['fa', 'en'] as const)
  test(`BA-97: a request sent without script gives a reference and reaches the office’s list with every part (${lang})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ ...visitor(), javaScriptEnabled: false })
    const page = await context.newPage()
    const last = `Called${word()}`
    const email = `${word()}@example.com`
    const note = `Note ${word()}`
    await page.goto(`${pre(lang)}/request/`)
    await page.locator('#r-first').fill('Sample')
    await page.locator('#r-last').fill(last)
    await page.locator('#r-tel_country').selectOption('IQ')
    await page.locator('#r-tel_cc').fill('964')
    const tel = mobile().slice(1)
    await page.locator('#r-tel').fill(`0${tel}`)
    await openOptional(page)
    await page.locator('#r-email').fill(email)
    await page.locator('input[name="whom"][value="doctor"]').check()
    await page.locator('input[name="reason"][value="orbit"]').check()
    await page.locator('input[name="days"][value="mon"]').check()
    await page.locator('#r-note').fill(note)
    await page.locator('#r-consent').check()
    await page.locator('[data-form-region="request"] button[type="submit"]').click()
    await expect(page).toHaveURL(/\/request\/done\//)
    handBackRequestPlace(page.url())
    const [row] = sql(`SELECT reference FROM request WHERE last_name = ${q(last)}`)
    const reference = String(must(row, 'the request').reference)
    expect(latinDigits(await page.locator('main').innerText())).toContain(reference)
    await context.close()

    const desk = await assistant()
    let found = ''
    for (let n = 1; n <= 10 && !found.includes(last); n += 1)
      found = await (
        await desk.get(`/en/staff/requests/${n === 1 ? '' : `page/${String(n)}/`}`)
      ).text()
    const item = must(
      found.split(/<li\b/).find((part) => part.includes(last)),
      'the request in the list',
    )
    const shown = textOf(item).replace(/\s+/g, ' ')
    expect(item).toContain(`tel:+964${tel}`)
    for (const part of [`Sample ${last}`, note, email, 'Monday'])
      expect(shown, part).toContain(part)
    expect(shown, 'the reason').toMatch(/socket|orbit/i)
    expect(shown, 'the day promised for the call').toMatch(/call by|by \w+day/i)
    await desk.close()
  })

// ---------- BA-98 ----------

test('BA-98: a booking and a request need no email, and a broken one is refused beside the field', async () => {
  expect(stored('booking', await sendBooking({})).email).toBeNull()
  expect(stored('request', await sendRequest({})).email).toBeNull()
  for (const email of ['a@b', 'a b@example.com']) {
    for (const lang of ['fa', 'en'] as const) {
      const answer = await sendBooking({ email }, lang)
      expect(answer.status, `${email} ${lang}`).toBe(422)
      expect(refusal(answer.html, 'b-email')).toContain('name@example.com')
      expect(valueIn(answer.html, 'b-email')).toBe(email)
      expect((await sendRequest({ email }, lang)).status).toBe(422)
    }
  }
})

test('BA-98: a valid email shows on the office’s request row', async () => {
  // The booking's row and the record made at check-in do not take it yet (cr-11-T39, T69, T114).
  const email = `${word()}@example.com`
  const last = `Mailed${word()}`
  stored('request', await sendRequest({ email, last }))
  const desk = await assistant()
  let found = ''
  for (let n = 1; n <= 10 && !found.includes(last); n += 1)
    found = await (
      await desk.get(`/en/staff/requests/${n === 1 ? '' : `page/${String(n)}/`}`)
    ).text()
  const item = must(
    found.split(/<li\b/).find((part) => part.includes(last)),
    'the request in the list',
  )
  expect(textOf(item)).toContain(email)
  await desk.close()
})

test('BA-98: an email that belongs to another login gets the same confirmation', async () => {
  const email = `${word()}@example.com`
  const desk = await assistant()
  await newPatient(desk, { email, login: 'new' })
  const taken = await sendBooking({ email })
  const fresh = await sendBooking({ email: `${word()}@example.com` })
  expect([taken.status, fresh.status]).toEqual([303, 303])
  // The two visits differ in reference and time: the words of the day and hour are cut out.
  const shape = async (location: string) =>
    textOf(
      (await (await desk.get(location)).text())
        .replace(/^[\s\S]*<main[^>]*>/, '')
        .replace(/<\/main>[\s\S]*$/, '')
        .replace(/<(dl|time)\b[\s\S]*?<\/\1>/g, ''),
    )
      .replace(/کد پیگیری[\s\S]*?ساعت [0-9۰-۹:]+/, '')
      .replace(/[0-9۰-۹]+/g, '0')
      .replace(/\s+/g, ' ')
  const [one, other] = [await shape(taken.location), await shape(fresh.location)]
  expect(one.length).toBeGreaterThan(100)
  expect(one).toBe(other)
  await desk.close()
})

// ---------- BA-99 ----------

test('BA-99: the booking page opens with Dr Ferdousi and his times, both choices and their lines seen; #strabismus opens with him too', async ({
  page,
}) => {
  const lines = {
    fa: ['دکتر فردوسی', 'بیماری‌های چشم و پلک', 'بینایی‌سنج', 'عینک، لنز تماسی'],
    en: ['Dr Ferdousi', 'squint, surgery', 'The optometrist', 'Glasses, contact lenses'],
  } as const
  for (const lang of ['fa', 'en'] as const) {
    for (const hash of ['', '#strabismus']) {
      await page.goto(`${pre(lang)}/booking/${hash}`)
      const whom = page.locator('nav[aria-labelledby="whom-h"]')
      for (const words of lines[lang]) await expect(whom).toContainText(words)
      await expect(whom.locator('[aria-current="page"]')).toContainText(lines[lang][0])
      await expect(page.locator('label.slot:visible').first()).toBeVisible()
    }
  }
})
