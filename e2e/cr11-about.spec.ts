// cr-11-T138: the about page on the built pages in four languages (BA-131, BA-152 to BA-156, MK-78,
// MK-97 to MK-100, DS-180, DS-182). The three photographs' places, sizes and alternative texts are
// cr5.spec.ts's (DS-176, DS-178, DS-182); the finer layout is web/e2e/cr-11-about.spec.ts's.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { stringify } from 'yaml'
import { WCAG_TAGS } from '../web/e2e/support/page-check.js'
import { ROOT, shippedConfig, text, type Tree } from './cr4-scratch.js'
import { allSitemapPaths } from './cr3-support.js'
import { must } from './cr2-support.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
type Lang = (typeof LANGS)[number]
const about = (lang: Lang) => `${lang === 'fa' ? '' : `/${lang}`}/about/`
const home = (lang: Lang) => `/${lang}/`
const AREAS = [
  'strabismus',
  'eyelids',
  'tear-ducts',
  'orbit',
  'cataract-lasik-glaucoma',
  'laser-vision',
]

const faDigits = (s: string) => s.replace(/\d/g, (d) => String.fromCharCode(0x06f0 + Number(d)))
const digitsOf = (lang: Lang, n: number) => (lang === 'fa' ? faDigits(String(n)) : String(n))
/** BA-153's figure for a build in this year, from the start year of the configuration. */
const figure = (buildYear: number, since = 1979) => Math.floor((buildYear - since - 1) / 5) * 5

const WORDS: Record<
  Lang,
  { surgeon: string; university: string; medicine: (n: string) => string; family: string }
> = {
  fa: {
    surgeon: 'جراح چشم',
    university: 'دانشگاه علوم پزشکی شهید بهشتی',
    medicine: (n) => `بیش از ${n} سال تجربه در پزشکی`,
    family: 'خانواده',
  },
  en: {
    surgeon: 'eye surgeon',
    university: 'Shahid Beheshti University of Medical Sciences',
    medicine: (n) => `more than ${n} years of experience in medicine`,
    family: 'family',
  },
  ar: {
    surgeon: 'جرّاح عيون',
    university: 'جامعة الشهيد بهشتي للعلوم الطبية',
    medicine: (n) => `أكثر من ${n} عامًا من الخبرة في الطب`,
    family: 'عائلت',
  },
  tg: {
    surgeon: 'ҷарроҳи чашм',
    university: 'Донишгоҳи улуми тиббии Шаҳид Беҳиштӣ',
    medicine: (n) => `беш аз ${n} сол таҷриба дар тиб`,
    family: 'оила',
  },
}
/** Headings, a line and words the page no longer has (BA-152, BA-154, MK-78). */
const GONE: Record<Lang, string[]> = {
  fa: ['کجا بیمار می‌بیند', 'چه چیزهایی را جراحی می‌کند', 'یکی از شهرستان‌های استان اصفهان'],
  en: ['Where he sees patients', 'Operations he performs', 'county hospital'],
  ar: ['أين يستقبل المرضى'],
  tg: ['Беморонро дар куҷо қабул мекунад'],
}
const PRAISE =
  /\b(best|most experienced|renowned|trusted|respected|leading)\b|معتبر|باتجربه|برجسته/i

/** The account: everything of the page between the title and the booking panel. */
const account = (page: Page) => page.locator('main .life')

test.describe('BA-152, BA-154, BA-155, MK-78: one account, in four languages', () => {
  for (const lang of LANGS)
    test(`BA-152, BA-153, BA-154, BA-155, MK-78 (${lang}): five paragraphs, one heading, the surgeon first, his family, and no card, list, area link or hours`, async ({
      page,
    }) => {
      await page.goto(about(lang))
      const main = page.getByRole('main')
      const all = await page.locator('h1, main h2, main h3, main h4').allInnerTexts()
      const panel = account(page).locator('h2').last()
      // The title, "Away from work" and the booking panel's own heading.
      expect(all.length, all.join(' | ')).toBeLessThanOrEqual(3)
      await expect(panel).toBeVisible()
      await expect(main.locator('h3, h4, table, dl, ol')).toHaveCount(0)

      const paragraphs = account(page).locator(':scope > p')
      await expect(paragraphs).toHaveCount(5)
      const account5 = await paragraphs.allInnerTexts()
      const n = digitsOf(lang, figure(new Date().getFullYear()))
      const first = must(account5[0], 'the first paragraph')
      const sentence = must(first.split(/(?<=[.。])\s/)[0], 'its first sentence')
      expect(sentence).toContain(WORDS[lang].surgeon)
      expect(first).toContain(WORDS[lang].university)
      expect(first).toContain(WORDS[lang].medicine(n))
      expect(sentence, 'the years do not come first').not.toContain(n)
      for (const p of account5) {
        expect(p.trim().endsWith('.'), p.slice(-40)).toBe(true)
        if (lang === 'en') expect(p).not.toMatch(/\b(I|my|me)\b/)
      }
      const mainText = await main.innerText()
      expect(mainText).not.toMatch(PRAISE)
      expect(mainText).toContain(WORDS[lang].family)
      for (const gone of GONE[lang]) expect(mainText).not.toContain(gone)

      // MK-78: the words are the configured ones, in order.
      const configured = shippedConfig().doctor as {
        account: Record<string, { value: Record<Lang, string> }>
      }
      expect(account5.map((p) => p.replace(/\s+/g, ' ').trim())).toEqual(
        ['lead', 'isfahan', 'tehran', 'travel', 'view'].map((key) =>
          must(configured.account[key], key).value[lang].replace('{years}', n),
        ),
      )

      const areaLink = AREAS.map((a) => `a[href*="/${a}/"]`).join(', ')
      await expect(account(page).locator(areaLink)).toHaveCount(0)
      await expect(account(page).locator('a[href*="/office/"]')).toHaveCount(0)
      // The ways to the areas stay: the menu and the footer of this page, and the home page.
      const prefix = lang === 'fa' ? '' : `/${lang}`
      for (const where of [about(lang), home(lang)]) {
        await page.goto(where)
        for (const area of AREAS) {
          const links = page.locator(`a[href="${prefix}/${area}/"]`)
          expect(await links.count(), `${where} -> ${area}`).toBeGreaterThanOrEqual(
            where === about(lang) ? 2 : 1,
          )
        }
      }
    })
})

for (const lang of LANGS)
  test(`MK-99, BA-152, DS-182 (${lang}): under the name stand the home page's titles, with the other spelling on its own line and no short role`, async ({
    page,
  }) => {
    const titles = text('doctor.fellowship_line', lang)
    await page.goto(home(lang))
    const onHome = (await page.getByRole('main').innerText()).replace(/\s+/g, ' ')
    for (const title of titles.split(' · ')) expect(onHome).toContain(title)
    await page.goto(about(lang))
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(text('doctor.name', lang))
    for (const title of titles.split(' · '))
      await expect(page.getByRole('main').getByText(title).first()).toBeVisible()
    await expect(page.getByRole('main')).not.toContainText(text('doctor.role', lang))
    await expect(page.getByRole('main').getByText('Ferdosi')).toBeVisible()
  })

/** What the page serves, without the addresses of files (their hashes hold any digits). */
const servedWords = async (request: APIRequestContext, path: string) =>
  (await (await request.get(path)).text()).replace(/\b(?:src|srcset|href|d)="[^"]*"/gi, '')

for (const lang of LANGS)
  test(`BA-153, MK-97 (${lang}): the year he entered medicine, his age then and an exact count stand nowhere in what is served; the birth year once`, async ({
    request,
  }) => {
    const html = await servedWords(request, about(lang))
    for (const gone of ['1979', '1358', faDigits('1358'), faDigits('1979'), 'بیست‌ساله', 'twenty'])
      expect(html, gone).not.toContain(gone)
    const birth = lang === 'fa' ? faDigits('1338') : '1959'
    const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'))
    expect(main.split(birth).length - 1, birth).toBe(1)
    const visible = main.replace(/<[^>]+>/g, ' ')
    expect(visible).not.toMatch(new RegExp(`(?<!\\d)47(?!\\d)|${faDigits('47')}`))
  })

/** The about page in four languages, built from an edited configuration at a given moment. */
function builtAbout(at: string, edit: (tree: Tree) => void): Record<Lang, string> {
  const scratch = mkdtempSync(join(tmpdir(), 'clinic-e2e-about-'))
  try {
    const tree = shippedConfig()
    edit(tree)
    writeFileSync(join(scratch, 'site.yaml'), stringify(tree))
    const out = join(scratch, 'out')
    execFileSync('node', ['web/dist/build/cli.js'], {
      cwd: ROOT,
      env: {
        ...process.env,
        FAKE_NOW: at,
        SITE_CONFIG: join(scratch, 'site.yaml'),
        OUT_DIR: out,
      },
      stdio: 'pipe',
    })
    const read = (lang: Lang) =>
      readFileSync(join(out, 'public', lang === 'fa' ? '' : lang, 'about', 'index.html'), 'utf8')
    return { fa: read('fa'), en: read('en'), ar: read('ar'), tg: read('tg') }
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

test('BA-153: a build of 2026 says 45, one of 2030 says 50, and a start year of 1990 gives 35, with no text edited', () => {
  for (const [at, since, n] of [
    ['2026-06-01T00:00:00Z', 1979, 45],
    ['2030-06-01T00:00:00Z', 1979, 50],
    ['2026-06-01T00:00:00Z', 1990, 35],
  ] as const) {
    const built = builtAbout(at, (tree) => {
      ;(tree.doctor as { medicine_since: { value: number } }).medicine_since.value = since
    })
    for (const lang of LANGS)
      expect(built[lang], `${lang} ${at} since ${String(since)}`).toContain(
        WORDS[lang].medicine(digitsOf(lang, n)),
      )
  }
})

test('BA-152: changing doctor.fellowship_line changes the line under the name', () => {
  const changed = 'Sample first title · Sample second title'
  const built = builtAbout('2026-06-01T00:00:00Z', (tree) => {
    ;(
      tree.doctor as { fellowship_line: { value: Record<Lang, string> } }
    ).fellowship_line.value.en = changed
  })
  for (const title of changed.split(' · ')) expect(built.en).toContain(title)
  expect(built.en).not.toContain('Strabismus subspecialist, LASIK')
})

for (const lang of LANGS)
  test(`BA-131 (${lang}): the structured data names no school and no hospital the page does not`, async ({
    page,
  }) => {
    await page.goto(about(lang))
    const scripts = await page.locator('script[type="application/ld+json"]').allTextContents()
    const data = scripts.join('\n')
    expect(data).not.toContain('alumniOf')
    const hospital = must(
      /"hospitalAffiliation":\{"@type":"Hospital","name":"([^"]+)"/.exec(data)?.[1],
      'the hospital of the structured data',
    )
    // The page names it inside its sentence, so the name's own words are looked for.
    const words = await page.getByRole('main').innerText()
    const own = hospital.split(/\s+/).filter((w) => w.length > 3)
    expect(
      own.some((w) => words.includes(w.replace(/[«»]/g, ''))),
      hospital,
    ).toBe(true)
  })

for (const lang of LANGS)
  test(`DS-180, DS-182, BA-131 (${lang}): at 320, 360, 1120 and 1280 px nothing scrolls sideways and axe finds nothing; at 320 px with text at 200% too`, async ({
    page,
  }) => {
    const sideways = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
    for (const width of [320, 360, 1120, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(about(lang))
      await page.evaluate(() => document.fonts.ready)
      expect(await sideways(), String(width)).toBeLessThanOrEqual(0)
      const name = must(await page.getByRole('heading', { level: 1 }).boundingBox(), 'the name')
      const portrait = must(await page.locator('main img').first().boundingBox(), 'the portrait')
      // Beside the name, not above or below it.
      expect(portrait.y, `${String(width)} px`).toBeLessThan(name.y + name.height + 200)
      expect(
        portrait.x >= name.x + name.width - 1 || portrait.x + portrait.width <= name.x + 1,
        `${String(width)} px`,
      ).toBe(true)
      const found = (await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()).violations
      expect(
        found.map((v) => v.id),
        String(width),
      ).toEqual([])
    }
    await page.setViewportSize({ width: 320, height: 800 })
    await page.evaluate(async () => {
      document.documentElement.style.fontSize = '200%'
      await document.fonts.ready
    })
    expect(await sideways(), '200%').toBeLessThanOrEqual(0)
  })

test('BA-156: every address of every photograph of the about pages holds no metadata, and the retired files are served nowhere', async ({
  page,
  request,
}) => {
  const files = new Set<string>()
  for (const lang of LANGS) {
    await page.goto(about(lang))
    const found = await page
      .locator('main img, main picture source')
      .evaluateAll((all) =>
        all.flatMap((e) => [
          e.getAttribute('src') ?? '',
          ...(e.getAttribute('srcset') ?? '').split(',').map((s) => s.trim().split(/\s+/)[0] ?? ''),
        ]),
      )
    for (const file of found) if (file !== '') files.add(file)
  }
  expect(files.size).toBeGreaterThan(8)
  for (const file of files) {
    const res = await request.get(file)
    expect(res.status(), file).toBe(200)
    const bytes = (await res.body()).toString('latin1')
    for (const mark of ['Exif\0', 'EXIF', 'XMP ', 'ns.adobe.com/xap', 'Photoshop 3.0'])
      expect(bytes, `${file}: ${JSON.stringify(mark)}`).not.toContain(mark)
  }
  const retired = /doctor-panel-492|building-front-(600|900)/
  for (const path of await allSitemapPaths(request))
    expect(await (await request.get(path)).text(), path).not.toMatch(retired)
})

test('MK-100, BA-121: Dushanbe is in the present on the about page, and the Persian page for patients abroad still names neither it nor Tajikistan', async ({
  page,
}) => {
  await page.goto(about('en'))
  await expect(account(page)).toContainText(
    'has also worked with the Ibn Sina hospital in Dushanbe, the capital of Tajikistan, and he still spends a week there',
  )
  await expect(account(page)).toContainText('he went to Sulaymaniyah and Erbil')
  await page.goto('/abroad/')
  // «دوشنبه» is also Monday, in the office's hours, so the country's name and the section are
  // looked for; the request form's country lists name every country, Tajikistan too.
  await expect(page.locator('#dushanbe, a[href*="#dushanbe"]')).toHaveCount(0)
  await expect(
    page.locator('main :is(h1, h2, h3, p, li)').filter({ hasText: 'تاجیکستان' }),
  ).toHaveCount(0)
})
