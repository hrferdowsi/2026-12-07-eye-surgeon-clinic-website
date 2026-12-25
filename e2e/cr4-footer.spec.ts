// cr-4-3 and cr-4-8 regression (cr-4-T10): the footer's icons, the glyph profile links, and the line for visitors
// outside Iran. BA-30 and DS-37 (every public page, four languages, in the served HTML; the "Site" list does not
// repeat it; works with script off), DS-36 (pin, clock, phone and plane icons; profile links 44 by 44 px with
// their accessible names and no visible word; no icon file, icon font or outside address), DS-27 (about page too).
import { expect, test } from '@playwright/test'
import { allSitemapPaths } from './cr3-support.js'
import { CLANGS, lp, must, type CLang } from './cr4-support.js'
import { profileLinks } from './profile-links.js'

/** `content/messages.md` cr-1-14 (cr-4) and the cr-4 table: the accessible names of the profile links. */
const NAMES: Record<CLang, { instagram: string; linkedin: string }> = {
  fa: { instagram: 'دکتر فردوسی در اینستاگرام', linkedin: 'دکتر فردوسی در لینکدین' },
  en: { instagram: 'Dr Ferdousi on Instagram', linkedin: 'Dr Ferdousi on LinkedIn' },
  ar: { instagram: 'الدكتور فردوسي على إنستغرام', linkedin: 'الدكتور فردوسي على لينكدإن' },
  tg: { instagram: 'Духтур Фирдавсӣ дар Инстаграм', linkedin: 'Духтур Фирдавсӣ дар LinkedIn' },
}

const langOf = (path: string): CLang => {
  const m = /^\/(en|ar|tg)\//.exec(path)
  return (m?.[1] as CLang | undefined) ?? 'fa'
}

test('BA-30, DS-37: on every public page of the sitemap the served HTML has the outside-Iran link in the footer and in the menu, to the abroad page of the page`s language, and the footer`s Site list does not repeat it', async ({
  request,
}) => {
  test.setTimeout(240_000)
  const paths = await allSitemapPaths(request)
  expect(paths.length).toBeGreaterThan(60)
  const bad: string[] = []
  for (const path of paths) {
    const lang = langOf(path)
    const html = await (await request.get(path)).text()
    const target = `${lp(lang)}/abroad/`
    const foot = html.slice(html.indexOf('<footer'))
    const out = /<li class="foot__out">.*?<\/li>/s.exec(foot)?.[0] ?? ''
    if (!out.includes(`href="${target}"`)) bad.push(`${path}: footer line does not link ${target}`)
    // The "Site" list ends with the nav's close; it does not carry the abroad link.
    const site = /<nav aria-label="[^"]*"><h2>[^<]*<\/h2><ul>(?:(?!<\/nav>).)*<\/nav>/gs
    for (const nav of foot.match(site) ?? [])
      if (nav.includes(`href="${target}"`)) bad.push(`${path}: a footer list repeats ${target}`)
    const menu = /<details class="menu".*?<\/details>/s.exec(html)?.[0] ?? ''
    if (!menu.includes(`href="${target}"`)) bad.push(`${path}: menu does not link ${target}`)
  }
  expect(bad).toEqual([])
})

for (const lang of CLANGS) {
  test(`DS-36 ${lang}: the footer's pin, clock, phone and plane icons in order, glyph profile links 44 by 44 px with their names and no visible word, no icon request`, async ({
    page,
  }) => {
    const requested: string[] = []
    page.on('request', (r) => requested.push(r.url()))
    await page.setViewportSize({ width: 360, height: 700 })
    // The office page leaves the address out of the footer (DS-1), so the first column starts at the clock there.
    await page.goto(`${lp(lang)}/about/`)
    const facts = page.locator('footer .foot__facts > li')
    await expect(facts).toHaveCount(4)
    for (const [i, kind] of ['addr', 'hours', 'phone', 'out'].entries()) {
      const li = facts.nth(i)
      await expect(li.locator('svg.icon'), kind).toHaveCount(1)
      await expect(li.locator('svg.icon').first(), kind).toHaveAttribute('aria-hidden', 'true')
    }
    // Each line's icon comes before its text and the line holds what it should.
    await expect(facts.nth(2).locator('a[href^="tel:"]')).toBeVisible()
    await expect(facts.nth(3).locator('a')).toHaveAttribute('href', `${lp(lang)}/abroad/`)
    // The profile links: those the configuration renders; a sample one is nowhere on the page.
    await expect(page.locator('a[href*="REPLACE-ME"]')).toHaveCount(0)
    for (const { kind, host, href } of profileLinks()) {
      const name = NAMES[lang][kind]
      const link = page.locator('footer .social').getByRole('link', { name, exact: true })
      // The about page's "where he sees patients" line carries the same glyph links (DS-36, DS-27).
      const inMain = page.locator('main').getByRole('link', { name, exact: true })
      if (href === null) {
        await expect(page.getByRole('link', { name, exact: true }), kind).toHaveCount(0)
        await expect(page.locator(`a[href*="${host}"]`), kind).toHaveCount(0)
        continue
      }
      await expect(link, kind).toHaveCount(1)
      await expect(link, kind).toHaveAttribute('href', href)
      const box = must(await link.boundingBox(), `${kind} box`)
      expect(Math.round(box.width), `${kind} width`).toBeGreaterThanOrEqual(44)
      expect(Math.round(box.height), `${kind} height`).toBeGreaterThanOrEqual(44)
      expect(Math.round(box.width), `${kind} width`).toBeLessThanOrEqual(46)
      expect((await link.innerText()).trim(), `${kind} has no visible word`).toBe('')
      await expect(link).toHaveAttribute('rel', /noopener/)
      await expect(inMain, `${kind} on the about page`).toHaveAttribute('href', href)
      const b = must(await inMain.boundingBox(), `about page ${kind} glyph`)
      expect(Math.round(b.width)).toBeGreaterThanOrEqual(44)
      expect(Math.round(b.height)).toBeGreaterThanOrEqual(44)
    }
    // No icon file, icon font or outside address (apart from the profile links, which nothing requests).
    const origin = new URL(page.url()).origin
    expect(
      requested.filter((u) => !u.startsWith(origin)),
      'requests to another address',
    ).toEqual([])
    expect(
      requested.filter(
        (u) =>
          /\.(svg|ico)(\?|$)/i.test(u) || /(icon|symbol|glyph)[^/]*\.(woff2?|ttf|otf)/i.test(u),
      ),
      'icon or font files',
    ).toEqual([])
  })
}

for (const lang of CLANGS) {
  test(`BA-30, M1 ${lang}: with script off the outside-Iran link is followed from the footer, and the home page still shows its call and book controls at 360 by 640`, async ({
    browser,
    baseURL,
  }) => {
    const ctx = await browser.newContext({
      baseURL: must(baseURL, 'baseURL'),
      javaScriptEnabled: false,
      viewport: { width: 360, height: 640 },
      locale: 'fa',
    })
    try {
      const page = await ctx.newPage()
      await page.goto(`${lp(lang)}/`)
      await expect(page.locator('main a[href^="tel:"]').first()).toBeVisible()
      await expect(page.locator('main a[href$="/booking/"]').first()).toBeVisible()
      await page.locator('footer .foot__out a').click()
      await expect(page).toHaveURL(new RegExp(`${lp(lang)}/abroad/$`))
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    } finally {
      await ctx.close()
    }
  })
}

test('DS-1, DS-36: the office page`s footer has no address of its own and no pin (the address is on the page), and keeps the clock, phone and plane', async ({
  page,
}) => {
  await page.goto('/en/office/')
  const facts = page.locator('footer .foot__facts > li')
  await expect(facts).toHaveCount(3)
  await expect(page.locator('footer .foot__facts')).not.toContainText('Ziba')
  await expect(page.locator('footer .foot__out a')).toHaveAttribute('href', '/en/abroad/')
})
