// cr-11-T31: the words of the built pages (BA-121, MK-74, MK-75, MK-81).
import { expect, test, type APIRequestContext } from '@playwright/test'
import { allSitemapPaths } from './cr3-support.js'
import { BASE, q, sql, visitor, word } from './cr8-support.js'
import { handBackRequestPlace, textOf } from './cr11-support.js'
import { must } from './cr2-support.js'

test.use({ baseURL: BASE })

const langOf = (path: string) => /^\/(en|ar|tg)\//.exec(path)?.[1] ?? 'fa'

/** Every page of the sitemap, and the two request pages it leaves out, as served. */
async function pages(request: APIRequestContext): Promise<{ path: string; html: string }[]> {
  const paths = [...(await allSitemapPaths(request)), '/request/', '/en/request/']
  return Promise.all(
    paths.map(async (path) => ({ path, html: await (await request.get(path)).text() })),
  )
}

/** The page's words and its head, without the lists to choose from. */
const withoutLists = (html: string) => html.replace(/<select\b[\s\S]*?<\/select>/g, ' ')

// ---------- BA-121 ----------

test('BA-121: the Persian page for patients abroad, head and structured data included, holds nothing of Dushanbe', async ({
  request,
}) => {
  const html = await (await request.get('/abroad/')).text()
  const rest = withoutLists(html)
  for (const gone of [
    'تاجیکستان',
    'Dushanbe',
    'ابن سینا',
    'ابن‌سینا',
    'Ibn Sina',
    'id="dushanbe"',
    'class="dush',
    '446400102',
    '44 640 0102',
    '۴۴ ۶۴۰ ۰۱۰۲',
  ])
    expect(rest, gone).not.toContain(gone)
  // The weekday stays in the office's hours; no other «دوشنبه» is left.
  expect(rest.replace(/شنبه، دوشنبه و چهارشنبه/g, ''), 'the city').not.toContain('دوشنبه')
  // Cyrillic: the language control's «Тоҷикӣ» and nothing else.
  expect(new Set(rest.match(/[\u0400-\u04FF]+/g))).toEqual(new Set(['Тоҷикӣ']))
  expect(rest).not.toMatch(/<img[^>]+dushanbe/)
})

test('BA-121: the other three languages keep the section, no Persian page links to it, and the old address opens at the top', async ({
  page,
  request,
}) => {
  for (const lang of ['en', 'ar', 'tg']) {
    await page.goto(`/${lang}/abroad/`)
    await expect(page.locator('section#dushanbe, [aria-labelledby="dushanbe"]')).toHaveCount(1)
  }
  for (const { path, html } of await pages(request))
    if (langOf(path) === 'fa') expect(html, path).not.toContain('#dushanbe')

  await page.goto('/abroad/#dushanbe')
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  const levels = await page
    .locator('main')
    .locator('h1, h2, h3, h4')
    .evaluateAll((all) => all.map((h) => Number(h.tagName[1])))
  expect(levels[0]).toBe(1)
  levels.slice(1).forEach((level, i) => {
    expect(
      level - must(levels[i], 'the heading before'),
      'no level is skipped',
    ).toBeLessThanOrEqual(1)
  })
  for (const heading of await page.locator('main').getByRole('heading').allInnerTexts())
    expect(heading.trim()).not.toBe('')
})

test('BA-121: a request from the Persian abroad page with Tajikistan and a +992 number is accepted', async ({
  page,
}) => {
  await page.context().setExtraHTTPHeaders(visitor().extraHTTPHeaders)
  const last = `Dush${word()}`
  await page.goto('/abroad/')
  await page.locator('#a-first').fill('Sample')
  await page.locator('#a-last').fill(last)
  await page.locator('#a-country').selectOption('TJ')
  await expect(page.locator('#a-tel_cc')).toHaveValue('992')
  await page.locator('#a-tel').fill('93 000 0014')
  await page.locator('input[name="reason"]').first().check()
  await page.locator('#a-consent').check()
  await page
    .locator('#a-consent')
    .locator('xpath=ancestor::form')
    .locator('button[type="submit"]')
    .click()
  await expect(page).toHaveURL(/\/done\//)
  handBackRequestPlace(page.url())
  expect(sql(`SELECT phone FROM request WHERE last_name = ${q(last)}`)).toEqual([
    { phone: '+992930000014' },
  ])
})

// ---------- MK-74 ----------

const CARD = {
  fa: {
    home: '/',
    heading: 'نوبت خود را آنلاین بگیرید',
    lead: 'روز و ساعت را انتخاب کنید؛ نوبتتان همان لحظه ثبت می‌شود. مطب فقط اگر زمان نوبت باید تغییر کند با شما تماس می‌گیرد.',
    hours: 'روزها و ساعت‌های مطب: ',
    book: 'گرفتن نوبت',
  },
  en: {
    home: '/en/',
    heading: 'Book your visit online',
    lead: 'Choose a day and time, and your visit is booked at once. The office will phone only if the time has to change.',
    hours: 'Office hours: ',
    book: 'Book a visit',
  },
  ar: {
    home: '/ar/',
    heading: 'احجز موعد\u0643 عبر الإنترنت',
    lead: 'اختر ال\u064Aوم والساعة و\u064Aُثبَّت موعد\u0643 فورًا. لا تتصل ب\u0643 الع\u064Aادة إلا إذا اضطرت إلى تغ\u064A\u064Aر الموعد.',
    hours: 'مواع\u064Aد الع\u064Aادة: ',
    book: 'حجز موعد',
  },
  tg: {
    home: '/tg/',
    heading: 'Онлайн ба қабул сабт шавед',
    lead: 'Рӯз ва соатро интихоб кунед, қабули шумо дарҳол сабт мешавад. Кабинет танҳо дар сурате занг мезанад, ки вақт бояд тағйир ёбад.',
    hours: 'Вақти кори кабинет: ',
    book: 'Сабт ба қабул',
  },
} as const

for (const [lang, words] of Object.entries(CARD))
  test(`MK-74 ${lang}: the home page’s booking card says the new words, and its seven day circles are hidden from screen readers`, async ({
    page,
  }) => {
    await page.goto(words.home)
    const card = page.locator('section[aria-labelledby="h-book"]')
    await expect(card.getByRole('heading', { level: 2 })).toHaveText(words.heading)
    await expect(card.locator('p.lead')).toHaveText(words.lead)
    await expect(card.locator('p', { hasText: words.hours })).toHaveText(
      new RegExp(`^${words.hours}.*16|^${words.hours}.*۱۶`),
    )
    await expect(card.getByRole('link', { name: words.book })).toHaveCount(1)
    const week = card.locator('ol.week')
    await expect(week.locator('li')).toHaveCount(7)
    await expect(week).toHaveAttribute('aria-hidden', 'true')
    await expect(card.getByRole('list')).toHaveCount(0)
  })

test('MK-74: the visit panels of the topic pages show the card’s line, in every language that has them', async ({
  request,
}) => {
  const all = await pages(request)
  for (const [lang, words] of Object.entries(CARD)) {
    const panels = all.filter((p) => langOf(p.path) === lang && textOf(p.html).includes(words.lead))
    expect(panels.length, `${lang}: pages besides the home page with the line`).toBeGreaterThan(1)
  }
})

// ---------- MK-75 ----------

const OLD = [
  'Ask to be called',
  'ask to be called',
  'asking to be called',
  'rather be called',
  'request to be called',
  'Book a time at the office here',
  'It is kept for you. The office',
  'The time is kept for you. The office',
  'نوبت مطب را همین‌جا بگیرید',
  'زمان برای شما نگه داشته می‌شود؛ اگر لازم',
  'ترجیح می‌دهید با شما تماس بگیرند',
  'احجز موعدًا ف\u064A الع\u064Aادة من هنا',
  '\u064Aُحجز الوقت ل\u0643. لا تتصل',
  'Ба қабули кабинет аз ҳамин ҷо',
  'Вақт барои шумо нигоҳ дошта мешавад. Кабинет',
]

test('MK-75: no built page holds "Ask to be called", "rather be called" or the old card’s sentences', async ({
  request,
}) => {
  // The text of the questions and privacy pages is a content file that the product has not taken in
  // yet (cr-11-T32, cr-11-T62): their old sentences are not read here.
  const all = (await pages(request)).filter((p) => !/\/(questions|privacy)\/$/.test(p.path))
  expect(all.length).toBeGreaterThan(40)
  const found = all.flatMap(({ path, html }) =>
    OLD.filter((old) => html.includes(old)).map((old) => `${path}: ${old}`),
  )
  expect(found).toEqual([])
})

test('MK-75: the button on the home, booking, about, area and topic pages reads "Request a call", and so does the request page', async ({
  page,
}) => {
  for (const [prefix, label] of [
    ['', 'درخواست تماس'],
    ['/en', 'Request a call'],
  ] as const) {
    for (const path of ['/', '/booking/', '/about/', '/strabismus/', '/strabismus/children/']) {
      await page.goto(`${prefix}${path}`)
      const buttons = page.locator(`main a[href^="${prefix}/request/"]`)
      expect(await buttons.count(), `${prefix}${path} has the button`).toBeGreaterThan(0)
      for (const text of await buttons.allInnerTexts()) expect(text.trim()).toBe(label)
    }
    await page.goto(`${prefix}/request/`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(label)
    await expect(page).toHaveTitle(new RegExp(`^${label}`))
    await expect(page.locator('[data-form-region="request"] button[type="submit"]')).toHaveText(
      prefix === '' ? 'فرستادن درخواست تماس' : 'Request a call',
    )
  }
})

// ---------- MK-81 ----------

test('MK-81: the Arabic pages join the office days with «و», the Tajik pages write them small unless a full stop precedes', async ({
  request,
}) => {
  const all = await pages(request)
  const counts = { ar: 0, tg: 0 }
  for (const { path, html } of all) {
    const text = textOf(html).replace(/\s+/g, ' ')
    if (langOf(path) === 'ar') {
      expect(text, path).not.toMatch(/السبت\s*[،,]\s*(و)?الاثن\u064Aن/)
      counts.ar += text.split('السبت والاثن\u064Aن والأربعاء').length - 1
    }
    if (langOf(path) === 'tg') {
      for (const found of text.matchAll(/(.{0,2})([Шш]анбе, ([Дд])ушанбе ва ([Чч])оршанбе)/g)) {
        const [, before = '', days = '', d, ch] = found
        expect([d, ch], `${path}: ${days}`).toEqual(['д', 'ч'])
        expect(days.startsWith('Ш'), `${path}: "${before}${days}"`).toBe(before.endsWith('. '))
        counts.tg += 1
      }
    }
  }
  expect(counts.ar, 'the days stand on the Arabic pages').toBeGreaterThan(3)
  expect(counts.tg, 'the days stand on the Tajik pages').toBeGreaterThan(3)
})
