// cr-4-T16 (SIT round 4): patients outside Iran (cr-4-8). The question form's cr-4 words (MK-27, DS-42), message 9 on
// the home pages (MK-27), the Dushanbe section on the four abroad and contact pages (MK-25, BA-32, DS-39), the Tajik
// home panel (BA-33, MK-28, DS-40), and the photograph in its two states (BA-34, MK-26, DS-41). The shipped
// configuration (consent mark off, no WhatsApp number, no days) is the default site; a scratch site built from a test
// configuration sets the mark, a WhatsApp number and the days (BA-31, BA-32, BA-34).
import { DatabaseSync } from 'node:sqlite'
import { expect, test, type Page } from '@playwright/test'
import { allSitemapPaths } from './cr3-support.js'
import { fact, startScratchSite, text, type ScratchSite } from './cr4-scratch.js'
import { CLANGS, lp, must, type CLang } from './cr4-support.js'

/** The abroad page of a language: the contact page in Arabic and Tajik (R43) lives at the same address. */
const abroad = (lang: CLang) => `${lp(lang)}/abroad/`

const PHONE_TEL = 'tel:+992446400102'
const persianDigits = (v: string) => v.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)] ?? d)
const fold = (t: string) => t.replace(/\s+/g, ' ').trim()

// content/messages.md, "Patients outside Iran: the question form (cr-4-8)" and "His practice in Dushanbe (cr-4-8)".
const HEADING: Record<CLang, string> = {
  fa: 'پرسش خود را برای مطب بفرستید',
  en: 'Send the office your question',
  ar: 'أرسل سؤالك إلى العيادة',
  tg: 'Саволи худро ба кабинет фиристед',
}
const LEAD: Record<CLang, string> = {
  fa: 'اگر تماس تلفنی با ایران برایتان دشوار است، از اینجا بنویسید. مطب مراجعهٔ شما را با خود دکتر فردوسی هماهنگ می‌کند.',
  en: 'If phoning Iran is hard for you, write here. The office arranges your visit with Dr Ferdousi himself.',
  ar: 'إذا كان الاتصال بإيران صعبًا عليك، فاكتب هنا. تنسّق العيادة زيارتك مع الدكتور فردوسي نفسه.',
  tg: 'Агар занг задан ба Эрон барои шумо душвор бошад, аз ин ҷо нависед. Кабинет ташрифи шуморо бо худи духтур Фирдавсӣ ҳамоҳанг мекунад.',
}
const NOTE_LABEL: Record<CLang, string> = {
  fa: 'پرسش شما (اختیاری)',
  en: 'Your question (optional)',
  ar: 'سؤالك (اختياري)',
  tg: 'Саволи шумо (ихтиёрӣ)',
}
const SEND: Record<CLang, string> = {
  fa: 'فرستادن پرسش',
  en: 'Send question',
  ar: 'أرسل السؤال',
  tg: 'Фиристодани савол',
}
const WHATSAPP: Record<CLang, string> = {
  fa: 'پیام به مطب در واتس‌اپ',
  en: 'Message the office on WhatsApp',
  ar: 'راسل العيادة عبر واتساب',
  tg: 'Ба кабинет дар WhatsApp паём нависед',
}
const MESSAGE_9: Record<CLang, string> = {
  fa: 'خارج از ایران زندگی می‌کنید؟ پرسش خود را برای مطب بفرستید. معاینه و جراحی در تهران انجام می‌شود.',
  en: 'Living outside Iran? Send the office your question. Visits are in Tehran, and Dr Ferdousi also sees patients in Dushanbe.',
  ar: 'أرسل سؤالك إلى العيادة. يُجرى الفحص والجراحة في طهران، ويستقبل الدكتور فردوسي المرضى أيضًا في دوشنبه.',
  tg: 'Саволи худро ба кабинет фиристед. Муоина ва ҷарроҳӣ дар Теҳрон анҷом дода мешаванд ва духтур Фирдавсӣ дар Душанбе низ беморонро қабул мекунад.',
}
const DUSHANBE_BUTTON: Record<CLang, string> = {
  fa: 'بپرسید دکتر کی در دوشنبه است',
  en: 'Ask the office when he is in Dushanbe',
  ar: 'اسأل العيادة متى يكون في دوشنبه',
  tg: 'Аз кабинет пурсед, ки духтур кай дар Душанбе аст',
}
const TAJIK_NAME = 'Духтур Аҳмадалӣ Фирдавсӣ'
const PHOTO_ALT: Record<CLang, string> = {
  fa: 'دکتر احمدعلی فردوسی در اتاق معاینه با بیماری گفت‌وگو می‌کند؛ بیمار از پشت دیده می‌شود.',
  en: 'Dr Ahmadali Ferdousi talking with a patient in an examination room; the patient is seen from behind.',
  ar: 'الدكتور أحمد علي فردوسي يتحدث مع مريضة في غرفة الفحص؛ تظهر المريضة من الخلف.',
  tg: 'Духтур Аҳмадалӣ Фирдавсӣ дар утоқи муоина бо бемор сӯҳбат мекунад; бемор аз пушт дида мешавад.',
}
// MK-25: the title names both cities, in the page's language.
const TITLE_CITIES: Record<CLang, [string, string]> = {
  fa: ['تهران', 'دوشنبه'],
  en: ['Tehran', 'Dushanbe'],
  ar: ['طهران', 'دوشنبه'],
  tg: ['Теҳрон', 'Душанбе'],
}
/** MK-25: "clinic" only inside the configured place name. In the Arabic edition the site's own word for the
 *  office is the definite form (see messages.md), so only the bare indefinite noun counts there. */
const CLINIC_WORD: Record<CLang, RegExp> = {
  fa: /کلینیک/u,
  en: /clinic/i,
  ar: /(?<!ال)عيادة/u,
  tg: /клиника/iu,
}

const textOf = async (page: Page, selector: string) =>
  fold(await page.locator(selector).first().innerText())
const dushanbeSection = (page: Page) => page.locator('section.dush').first()
const topOf = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((e) => e.getBoundingClientRect().top + window.scrollY)

async function noSideways(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0)
}

// ---------------------------------------------------------------------------------------------------------------
// The shipped configuration: no WhatsApp, no days, the photograph's consent mark off.
// ---------------------------------------------------------------------------------------------------------------
for (const lang of CLANGS) {
  test(`MK-27, DS-42 ${lang}: the form has the cr-4 heading, lead, note label and button, no account or password, and with the default configuration no WhatsApp and no reach-by choice`, async ({
    page,
  }) => {
    await page.goto(abroad(lang))
    const form = page.locator('form[data-form-region="abroad"]')
    await expect(form.getByRole('heading', { name: HEADING[lang], level: 2 })).toBeVisible()
    await expect(form).toContainText(LEAD[lang])
    await expect(form.getByLabel(NOTE_LABEL[lang], { exact: false })).toBeVisible()
    await expect(form.getByRole('button', { name: SEND[lang] })).toBeVisible()
    // The lead comes right under the heading (DS-42).
    expect(await form.locator('h2 + p').first().innerText()).toBe(LEAD[lang])
    // No account, no password (MK-27).
    await expect(page.locator('input[type="password"]')).toHaveCount(0)
    await expect(
      page.locator('a[href*="signup"], a[href*="register"], a[href*="account"]'),
    ).toHaveCount(0)
    // BA-31, DS-42: nothing about WhatsApp while no number is configured; one way, a call, so no choice.
    const html = await page.content()
    expect(html).not.toMatch(/whatsapp|wa\.me|واتس/i)
    await expect(form.locator('input[name="via"]')).toHaveCount(0)
  })

  test(`MK-27 ${lang}: the home page's abroad box carries message 9 and the form's way in`, async ({
    page,
  }) => {
    await page.goto(`${lp(lang)}/`)
    await expect(page.locator('main')).toContainText(
      MESSAGE_9[lang].split(/(?<=[.؟?])\s/u)[0] ?? '',
    )
    const body = fold(await page.locator('main').innerText())
    expect(body).toContain(fold(MESSAGE_9[lang]).slice(0, 60))
    await expect(page.locator(`main a[href="${abroad(lang)}"]`).first()).toBeVisible()
  })
}

for (const lang of CLANGS) {
  test(`MK-25, BA-32, DS-39 ${lang}: the Dushanbe section shows the configured place and address, the phone once as a left-to-right tel link, the map link, the doctor's name, no days, no "clinic" outside the place name, and the title names both cities`, async ({
    page,
  }) => {
    await page.goto(abroad(lang))
    const section = dushanbeSection(page)
    await expect(section).toBeVisible()
    const body = await textOf(page, 'section.dush')
    const place = text('dushanbe.place', lang)
    expect(body).toContain(place)
    expect(body).toContain(text('dushanbe.address', lang))
    // The phone: a tel link, the digits left to right, once on the page; Persian digits on the Persian page.
    const phone = page.locator(`a[href="${PHONE_TEL}"]`)
    await expect(phone).toHaveCount(1)
    await expect(phone.locator('bdi[dir="ltr"]')).toHaveCount(1)
    const shown = fold(await phone.innerText())
    expect(shown.replace(/[\s‎‏]/g, '')).toBe(
      lang === 'fa' ? persianDigits('+992446400102') : '+992446400102',
    )
    expect(fold(await page.locator('main').innerText()).split(shown).length - 1).toBe(1)
    // The map: the configured link, a plain anchor.
    await expect(section.locator(`a[href="${String(fact('dushanbe.map'))}"]`)).toHaveCount(1)
    // The doctor's name in the page's language, and in Tajik letters (MK-25, DS-39).
    expect(body.toLowerCase()).toContain(text('doctor.name', lang).toLowerCase())
    if (lang === 'tg') expect(body.toLowerCase()).toContain(TAJIK_NAME.toLowerCase())
    else await expect(section.locator('b[lang="tg"]')).toHaveText(TAJIK_NAME)
    // The days are unset: no sentence names days.
    const days = fact('dushanbe.days')
    expect(days).toBeNull()
    expect(body).not.toMatch(/معمولاً|usually|عادةً|одатан|first week|هر ماه/iu)
    // "Clinic" stands only inside the place's own name.
    expect(body.split(place).join('')).not.toMatch(CLINIC_WORD[lang])
    // The title names Tehran and Dushanbe.
    const title = await page.title()
    for (const city of TITLE_CITIES[lang]) expect(title).toContain(city)
    // No sideways scrolling at 320 px (DS-39).
    await page.setViewportSize({ width: 320, height: 640 })
    await noSideways(page)
  })

  test(`DS-39, DS-42 ${lang}: at 360 px the button to the form is above the place's number, it leads to the same page's form and puts focus on the form's heading`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(abroad(lang))
    const button = dushanbeSection(page).getByRole('link', { name: DUSHANBE_BUTTON[lang] })
    await expect(button).toHaveAttribute('href', '#h-form')
    expect(await topOf(page, 'section.dush .btn')).toBeLessThan(
      await topOf(page, `a[href="${PHONE_TEL}"]`),
    )
    // Order of DS-39: the paragraphs, the button and map chip, the phoning notice.
    expect(await topOf(page, 'section.dush .dush__acts')).toBeLessThan(
      await topOf(page, 'section.dush .dush__call'),
    )
    await button.click()
    await expect(page.locator('#h-form')).toBeFocused()
  })

  test(`DS-42 ${lang}: the Dushanbe section comes after the contact information (MK-25)`, async ({
    page,
  }) => {
    await page.goto(abroad(lang))
    expect(await topOf(page, '#contact')).toBeLessThan(await topOf(page, '#dushanbe'))
  })
}

test('BA-33 tg: on the Tajik contact page the Dushanbe section comes before the information about visiting in Tehran', async ({
  page,
}) => {
  await page.goto('/tg/abroad/')
  const dush = await topOf(page, '#dushanbe')
  for (const id of ['hours', 'prepare', 'reach'])
    expect(dush, id).toBeLessThan(await topOf(page, `#${id}`))
})

test('BA-33, MK-28, DS-40 tg: the Tajik home page has the Dushanbe panel first below the first screen, then the abroad box, and BA-9 still holds at 360 by 640', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/tg/')
  const panel = page.locator('.dush--panel')
  await expect(panel).toHaveCount(1)
  await expect(
    panel.getByRole('heading', { name: 'Қабули духтур Фирдавсӣ дар Душанбе' }),
  ).toBeVisible()
  await expect(panel).toContainText(text('dushanbe.place', 'tg'))
  await expect(panel).toContainText(text('dushanbe.address', 'tg'))
  await expect(panel.locator('a[href="/tg/abroad/#h-form"]')).toHaveText(DUSHANBE_BUTTON.tg)
  await expect(panel.locator(`a[href="${PHONE_TEL}"]`)).toHaveCount(1)
  await expect(panel.locator(`a[href="${String(fact('dushanbe.map'))}"]`)).toHaveCount(1)
  // First block of the sheet, after the first screen, and before the box for patients abroad.
  const firstSection = await page
    .locator('.sheet > section')
    .first()
    .getAttribute('aria-labelledby')
  expect(firstSection).toBe('h-dushanbe')
  expect(await topOf(page, '.dush--panel')).toBeGreaterThanOrEqual(640)
  expect(await topOf(page, '.dush--panel')).toBeLessThan(await topOf(page, '#h-abroad'))
  // BA-9 itself is checked by cr2-ar-tg-mobile.spec.ts; here: the panel does not push the call control out of the
  // first screen.
  const call = page.locator('.hero a[href^="tel:"]').first()
  await expect(call).toBeVisible()
  expect(await call.evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(640)
  await noSideways(page)
  // The photo's panel exists only on the Tajik home page.
  for (const lang of ['fa', 'en', 'ar'] as const) {
    await page.goto(`${lp(lang)}/`)
    await expect(page.locator('.dush, #h-dushanbe')).toHaveCount(0)
    await expect(page.locator(`a[href="${PHONE_TEL}"]`)).toHaveCount(0)
  }
})

test('BA-31, MK-27, DS-42: with the default configuration no public page names WhatsApp, links to it or draws its glyph', async ({
  request,
}) => {
  expect(fact('links.whatsapp')).toBeNull()
  const paths = await allSitemapPaths(request)
  for (const p of paths) {
    const html = await (await request.get(p)).text()
    expect(html, p).not.toMatch(/whatsapp|wa\.me|واتس/i)
  }
})

test('BA-34, MK-26, DS-41: with the consent mark off the photograph appears on no page and leaves no empty box', async ({
  page,
  request,
}) => {
  expect(fact('photos.dushanbe.consent_confirmed')).toBe(false)
  for (const p of [...CLANGS.map(abroad), '/tg/']) {
    await page.goto(p)
    await expect(page.locator('.dush__photo, section.dush img, .dush--panel img'), p).toHaveCount(0)
    for (const lang of CLANGS) expect(await page.content(), p).not.toContain(PHOTO_ALT[lang])
  }
  // Nowhere else either: scan every public page's HTML for the photograph's alt text and its file name.
  const paths = await allSitemapPaths(request)
  expect(paths.length).toBeGreaterThan(50)
  for (const p of paths) {
    const html = await (await request.get(p)).text()
    expect(html.includes('dushanbe-visit'), p).toBe(false)
    for (const lang of CLANGS) expect(html.includes(PHOTO_ALT[lang]), p).toBe(false)
  }
})

// ---------------------------------------------------------------------------------------------------------------
// A test configuration: the consent mark set, a WhatsApp number, his days in Dushanbe.
// ---------------------------------------------------------------------------------------------------------------
test.describe('a test configuration with the photograph, WhatsApp and days set', () => {
  test.describe.configure({ mode: 'serial' })
  const WA = 'https://wa.me/989120000011'
  const DAYS: Record<CLang, string> = {
    fa: 'دکتر معمولاً در هفتهٔ اول هر ماه در دوشنبه است (آزمون).',
    en: 'He is usually in Dushanbe in the first week of each month (test).',
    ar: 'يكون عادةً في دوشنبه في الأسبوع الأول من كل شهر (اختبار).',
    tg: 'Духтур одатан дар ҳафтаи аввали ҳар моҳ дар Душанбе аст (озмоиш).',
  }
  let site: ScratchSite
  test.beforeAll(async () => {
    test.setTimeout(240_000)
    site = await startScratchSite((tree) => {
      const t = tree as {
        photos: { dushanbe: { consent_confirmed: { value: boolean } } }
        links: { whatsapp: { value: string } }
        abroad: { ways: { value: string[] } }
        dushanbe: { days: { value: Record<string, string> } }
      }
      t.photos.dushanbe.consent_confirmed.value = true
      t.links.whatsapp.value = WA
      t.abroad.ways.value = ['call', 'whatsapp']
      t.dushanbe.days.value = DAYS
    }, 5)
  })
  test.afterAll(async () => {
    await site.stop()
  })

  const FIVE = [...CLANGS.map(abroad), '/tg/']

  test('BA-34, MK-26, DS-41: the photograph appears on exactly the four abroad pages and the Tajik home page, and on no other page', async ({
    request,
  }) => {
    const paths = await allSitemapPaths(request)
    const shows: string[] = []
    for (const p of paths) {
      const res = await request.get(`${site.base}${p}`)
      const html = await res.text()
      if (CLANGS.some((l) => html.includes(PHOTO_ALT[l]))) shows.push(p)
    }
    expect(shows.sort()).toEqual([...FIVE].sort())
  })

  for (const p of FIVE) {
    const lang: CLang = p === '/tg/' ? 'tg' : (CLANGS.find((l) => p === abroad(l)) ?? 'fa')
    test(`BA-34, DS-41 ${p}: the photograph is whole, sized, lazy, below the first screen at 360 by 640, has the alt text and no caption, is at most 60 kB and carries no metadata, and is not in a sharing image or the structured data`, async ({
      browser,
    }) => {
      const ctx = await browser.newContext({
        baseURL: site.base,
        viewport: { width: 360, height: 640 },
      })
      try {
        const page = await ctx.newPage()
        await page.goto(p)
        const img = page.locator('.dush__photo img, .dush img').first()
        await expect(img).toHaveCount(1)
        await expect(img).toHaveAttribute('alt', PHOTO_ALT[lang])
        await expect(img).toHaveAttribute('loading', 'lazy')
        const w = Number(must(await img.getAttribute('width'), 'width'))
        const h = Number(must(await img.getAttribute('height'), 'height'))
        expect(w).toBeGreaterThan(0)
        expect(h).toBeGreaterThan(0)
        // Shown whole: the proportion of 1466 by 867.
        expect(Math.abs(w / h - 1466 / 867)).toBeLessThan(0.02)
        await expect(page.locator('.dush figcaption, .dush__photo figcaption')).toHaveCount(0)
        expect(
          await img.evaluate((e) => e.getBoundingClientRect().top + window.scrollY),
        ).toBeGreaterThanOrEqual(640)
        await img.scrollIntoViewIfNeeded()
        await expect
          .poll(() =>
            img.evaluate(
              (e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth,
            ),
          )
          .toBeGreaterThan(0)
        // Proportion shown matches the file's (nothing cropped).
        const box = must(await img.boundingBox(), 'img box')
        expect(Math.abs(box.width / box.height - 1466 / 867)).toBeLessThan(0.03)
        // Every file offered: at most 60 kB, no metadata chunks.
        const srcs = await img.evaluate((e) => {
          const i = e as HTMLImageElement
          const list = [i.getAttribute('src') ?? '']
          for (const part of (i.getAttribute('srcset') ?? '').split(',')) {
            const u = part.trim().split(/\s+/)[0]
            if (u) list.push(u)
          }
          return list.filter(Boolean)
        })
        expect(srcs.length).toBeGreaterThan(0)
        for (const src of srcs) {
          const res = await page.request.get(src)
          expect(res.status(), src).toBe(200)
          const body = await res.body()
          expect(body.length, src).toBeLessThanOrEqual(60 * 1024)
          const latin = body.toString('latin1')
          for (const chunk of ['EXIF', 'ICCP', 'XMP ', 'Exif'])
            expect(latin.includes(chunk), `${src} ${chunk}`).toBe(false)
        }
        // Not in the structured data or a sharing image.
        const html = await page.content()
        const ld = [
          ...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
        ]
          .map((m) => m[1] ?? '')
          .join('')
        const og = [...html.matchAll(/<meta[^>]+(?:og:image|twitter:image)[^>]*>/g)]
          .map((m) => m[0])
          .join('')
        for (const src of srcs) {
          const name = src.split('/').pop() ?? src
          expect(ld.includes(name), `structured data has ${name}`).toBe(false)
          expect(og.includes(name), `sharing image is ${name}`).toBe(false)
        }
      } finally {
        await ctx.close()
      }
    })
  }

  for (const lang of CLANGS) {
    test(`BA-32 ${lang}: with the days set the section shows them`, async ({ browser }) => {
      const ctx = await browser.newContext({ baseURL: site.base })
      try {
        const page = await ctx.newPage()
        await page.goto(abroad(lang))
        await expect(dushanbeSection(page)).toContainText(DAYS[lang])
      } finally {
        await ctx.close()
      }
    })

    test(`BA-31, MK-27, DS-42 ${lang}: with a WhatsApp number the chip sits directly under the lead and in the Dushanbe actions, the reach-by choice offers WhatsApp, the form is still there, and loading the page asks no other origin`, async ({
      browser,
    }) => {
      const ctx = await browser.newContext({ baseURL: site.base })
      try {
        const page = await ctx.newPage()
        const foreign: string[] = []
        page.on('request', (r) => {
          if (new URL(r.url()).origin !== new URL(site.base).origin) foreign.push(r.url())
        })
        await page.goto(abroad(lang), { waitUntil: 'networkidle' })
        const form = page.locator('form[data-form-region="abroad"]')
        const chip = form.getByRole('link', { name: WHATSAPP[lang] })
        await expect(chip).toHaveAttribute('href', WA)
        // Directly under the lead: the next block after the lead paragraph.
        expect(await form.locator('h2 + p + p a.chip').count()).toBe(1)
        // In the Dushanbe actions too.
        await expect(dushanbeSection(page).locator(`.dush__acts a[href="${WA}"]`)).toHaveCount(1)
        // A chip glyph is drawn inline.
        await expect(chip.locator('svg')).toHaveCount(1)
        // The choice of how to be reached has WhatsApp, and the form is still offered.
        await expect(form.locator('input[name="via"]')).toHaveCount(2)
        await expect(form.getByRole('button', { name: SEND[lang] })).toBeVisible()
        expect(foreign).toEqual([])
      } finally {
        await ctx.close()
      }
    })

    test(`BA-31 ${lang}: a request sent with WhatsApp is accepted, the confirmation shows the configured answer sentence, and the office's list holds WhatsApp as the way`, async ({
      browser,
    }) => {
      const ctx = await browser.newContext({ baseURL: site.base })
      try {
        const page = await ctx.newPage()
        await page.goto(abroad(lang))
        const form = page.locator('form[data-form-region="abroad"]')
        const name = `Regression ${lang} ${String(Date.now())}`
        await form.locator('input[name="name"]').fill(name)
        await form.locator('select[name="country"]').selectOption(lang === 'ar' ? 'IQ' : 'TJ')
        await form.locator('input[name="reason"]').first().check()
        await form.locator('input[name="via"][value="whatsapp"]').check()
        await form.locator('input[name="tel"]').fill('+992 93 123 4567')
        await form.locator('input[name="consent"]').check()
        await form.locator('button[type="submit"]').click()
        await expect(page).toHaveURL(/\/request\/done\//)
        await expect(page.locator('main')).toContainText(text('booking.abroad_answer', lang))
        const db = new DatabaseSync(site.db, { readOnly: true })
        try {
          const row = db.prepare('SELECT reach_by FROM request WHERE name = ?').get(name) as
            { reach_by: string } | undefined
          expect(row?.reach_by).toBe('whatsapp')
        } finally {
          db.close()
        }
      } finally {
        await ctx.close()
      }
    })
  }
})
