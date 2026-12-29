// cr-4-2 regression (cr-4-T9): the grouped menu. BA-22 (Persian and English: the five areas, each with every topic
// of its area page, in the page's order, then the clinic links), BA-23 (Arabic and Tajik: five areas, no topics,
// clinic links with the contact page, nothing outside the language), BA-24 (every link in the served page with
// script off; no sideways scroll; 44 px links; the panel scrolls to its last link), BA-25 (topics off in a test
// configuration), DS-34 (columns by width), DS-31 (the current page is marked after choosing a link).
import { expect, test, type Page } from '@playwright/test'
import { areaNames } from './cr3-support.js'
import { startScratchSite, type ScratchSite } from './cr4-scratch.js'
import { CLANGS, lp, menuButton, menuPanel, must, openMenu, type CLang } from './cr4-support.js'

// stopgap cr-6 (cr-6-T6 folded into cr-6-T7): six areas since cr-6-4, laser-vision last (order 6).
const AREA_SLUGS = [
  'strabismus',
  'eyelids',
  'tear-ducts',
  'orbit',
  'cataract-lasik-glaucoma',
  'laser-vision',
]
const CLINIC: Record<CLang, string[]> = {
  fa: ['about', 'office', 'booking', 'check', 'abroad', 'articles', 'questions', 'sign-in'],
  en: ['about', 'office', 'booking', 'check', 'abroad', 'articles', 'questions', 'sign-in'],
  ar: ['about', 'office', 'booking', 'check', 'abroad'],
  tg: ['about', 'office', 'booking', 'check', 'abroad'],
}
/** (cr-11-T86, DS-132) The site's own pages in the menu's order. Arabic and Tajik end with the English
 *  sign-in, the one link that leaves their language (R50). */
const clinicOf = (lang: CLang) => [
  ...CLINIC[lang].map((c) => `${lp(lang)}/${c}/`),
  ...(lang === 'ar' || lang === 'tg' ? ['/en/sign-in/'] : []),
]

/** (cr-11-T86) Below 1024 px the areas are one closed row under the site's pages. */
async function openAreas(page: Page) {
  const row = menuPanel(page).locator('details.mareas > summary')
  if (await row.isVisible()) await row.click()
}

/** Opens the menu and waits until its opening animation has ended, so sizes are the final ones. */
async function openSettled(page: Page) {
  await openMenu(page)
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter(
          (a) =>
            a.timeline instanceof DocumentTimeline &&
            a.effect?.getComputedTiming().iterations !== Infinity,
        )
        .map((a) => a.finished),
    ),
  )
}

/** What the menu holds: each area group's head link and topic links, and the clinic links. */
async function readMenu(page: Page) {
  return menuPanel(page).evaluate((nav) => {
    const href = (a: Element) => a.getAttribute('href') ?? ''
    const groups = [...nav.querySelectorAll('.mareas--wide li.mgroup')].map((g) => ({
      head: href(must(g.querySelector('a.mgroup__h'))),
      name: (g.querySelector('a.mgroup__h span')?.textContent ?? '').trim(),
      topics: [...g.querySelectorAll(':scope > ul a')].map(href),
    }))
    const clinic = [...nav.querySelectorAll('ul.msite a')].map(href)
    function must<T>(v: T | null): T {
      if (v === null) throw new Error('missing menu part')
      return v
    }
    return { groups, clinic }
  })
}

/** The topic links an area page lists, in its order. */
async function areaPageTopics(page: Page, areaHref: string) {
  await page.goto(areaHref)
  return page.locator('main a').evaluateAll((links, prefix) => {
    const seen: string[] = []
    for (const a of links) {
      const h = (a.getAttribute('href') ?? '').split('#')[0] ?? ''
      if (h.startsWith(prefix) && h !== prefix && !seen.includes(h)) seen.push(h)
    }
    return seen
  }, areaHref)
}

for (const lang of ['fa', 'en'] as const) {
  test(`BA-22, DS-34 ${lang}: the menu on a home, an area and a topic page has the six areas in order, each with the topics its area page lists, then the clinic links`, async ({
    page,
  }) => {
    const names = areaNames(lang)
    for (const start of [
      `${lp(lang)}/`,
      `${lp(lang)}/strabismus/`,
      `${lp(lang)}/strabismus/children/`,
    ]) {
      await page.goto(start)
      await openMenu(page)
      const menu = await readMenu(page)
      expect(
        menu.groups.map((g) => g.name),
        start,
      ).toEqual(names)
      expect(
        menu.groups.map((g) => g.head),
        start,
      ).toEqual(AREA_SLUGS.map((s) => `${lp(lang)}/${s}/`))
      expect(menu.clinic, start).toEqual(clinicOf(lang))
    }
    await page.goto(`${lp(lang)}/`)
    await openMenu(page)
    const menu = await readMenu(page)
    for (const g of menu.groups) {
      expect(g.topics.length, `${g.head} has topics`).toBeGreaterThan(0)
      const listed = await areaPageTopics(await page.context().newPage(), g.head)
      expect(g.topics, `${g.head}: the menu lists what the area page lists, in its order`).toEqual(
        listed,
      )
    }
    // The lazy-eye topic is under squint, the office services are not areas (R6, R14a, R14b).
    expect(menu.groups[0]?.topics).toContain(`${lp(lang)}/strabismus/lazy-eye/`)
    expect(menu.groups).toHaveLength(AREA_SLUGS.length) // stopgap cr-6: six areas
  })
}

for (const lang of ['ar', 'tg'] as const) {
  test(`BA-23 ${lang}: six areas, no topic links, the clinic links with the contact page, nothing outside /${lang}/ but the English sign-in`, async ({
    page,
  }) => {
    for (const start of [`/${lang}/`, `/${lang}/strabismus/`, `/${lang}/office/`]) {
      await page.goto(start)
      await openMenu(page)
      const menu = await readMenu(page)
      expect(
        menu.groups.map((g) => g.head),
        start,
      ).toEqual(AREA_SLUGS.map((s) => `/${lang}/${s}/`))
      expect(
        menu.groups.flatMap((g) => g.topics),
        `${start}: no topic links`,
      ).toEqual([])
      expect(menu.clinic, start).toEqual(clinicOf(lang))
      const all = await menuPanel(page)
        .locator('a')
        .evaluateAll((a) => a.map((x) => x.getAttribute('href') ?? ''))
      expect(
        all.filter((h) => !h.startsWith(`/${lang}/`)),
        `${start}: only the sign-in leaves ${lang}`,
      ).toEqual(['/en/sign-in/'])
    }
  })
}

for (const lang of CLANGS) {
  test(`BA-24 ${lang}, script off: every menu link is in the served page and the first topic or area link is followed`, async ({
    browser,
    baseURL,
  }) => {
    const ctx = await browser.newContext({
      baseURL: must(baseURL, 'baseURL'),
      javaScriptEnabled: false,
      locale: 'fa',
    })
    try {
      const page = await ctx.newPage()
      for (const start of [`${lp(lang)}/`, `${lp(lang)}/strabismus/`]) {
        await page.goto(start)
        const hrefs = await page
          .locator('header details.menu nav a')
          .evaluateAll((a) => a.map((x) => x.getAttribute('href') ?? ''))
        const expected = lang === 'fa' || lang === 'en' ? 5 + 16 + 8 : 5 + 6
        expect(hrefs.length, start).toBeGreaterThanOrEqual(expected)
        // The summary opens the details with no script.
        await menuButton(page).click()
        await expect(menuPanel(page)).toBeVisible()
      }
      const target = await page.locator('header details.menu nav a').nth(1).getAttribute('href')
      await page.locator('header details.menu nav a').nth(1).click()
      await expect(page).toHaveURL(new RegExp(`${must(target, 'a menu link')}$`))
    } finally {
      await ctx.close()
    }
  })
}

for (const lang of ['fa', 'en', 'ar'] as const) {
  for (const width of [1280, 768, 360, 320] as const) {
    test(`DS-34, BA-24 ${lang} at ${String(width)} px: columns, no sideways scroll, links at least 44 px high, the panel scrolls to its last link`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 700 })
      await page.goto(`${lp(lang)}/office/`)
      await openSettled(page)
      await openAreas(page)
      const m = await page.evaluate(() => {
        const nav = document.querySelector('header details.menu nav')
        if (nav === null) throw new Error('no menu panel')
        const shown = [...nav.querySelectorAll('a')].filter((a) => a.checkVisibility())
        const heads = shown
          .filter((a) => a.matches('.mgroup__h'))
          .map((a) => Math.round(a.getBoundingClientRect().left))
        const small = shown
          .map((a) => ({ h: a.getBoundingClientRect().height, t: a.textContent }))
          .filter((l) => l.h < 43.5)
        const panel = nav.getBoundingClientRect()
        const headerEl = document.querySelector('header.top')
        if (headerEl === null) throw new Error('no header')
        const header = headerEl.getBoundingClientRect()
        const last = shown[shown.length - 1] as HTMLElement
        last.scrollIntoView({ block: 'end' })
        const lr = last.getBoundingClientRect()
        const doc = document.documentElement
        return {
          columns: new Set(heads).size,
          small,
          panelW: panel.width,
          panelBottom: panel.bottom,
          headerBottom: header.bottom,
          lastVisible: lr.top >= 0 && lr.bottom <= innerHeight + 1,
          overflow: doc.scrollWidth - doc.clientWidth,
        }
      })
      expect(m.small, 'links under 44 px').toEqual([])
      expect(m.overflow, 'sideways scroll').toBeLessThanOrEqual(0)
      expect(m.panelW).toBeLessThanOrEqual(width)
      expect(m.lastVisible, 'the last link can be scrolled into view').toBe(true)
      // Three columns from 1024 px, one below (DS-133). Arabic has no topics but the same grid.
      expect(m.columns).toBe(width >= 1024 ? 3 : 1)
    })
  }
}

test('DS-34 at 200% text on a phone (360 px, fa and en): no sideways scroll and every link can be reached by scrolling', async ({
  page,
}) => {
  for (const lang of ['fa', 'en'] as const) {
    await page.setViewportSize({ width: 360, height: 700 })
    await page.goto(`${lp(lang)}/`)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    await openMenu(page)
    await openAreas(page)
    const r = await page.evaluate(() => {
      const doc = document.documentElement
      const links = (
        [...document.querySelectorAll('header details.menu nav a')] as HTMLElement[]
      ).filter((a) => a.checkVisibility())
      const cutSideways = links.filter((a) => {
        const b = a.getBoundingClientRect()
        return b.left < -1 || b.right > innerWidth + 1
      }).length
      return { overflow: doc.scrollWidth - doc.clientWidth, cutSideways, n: links.length }
    })
    expect(r.overflow, lang).toBeLessThanOrEqual(0)
    expect(r.cutSideways, lang).toBe(0)
    const last = menuPanel(page).locator('a').filter({ visible: true }).last()
    await last.scrollIntoViewIfNeeded()
    await expect(last).toBeInViewport()
  }
})

test('DS-31, DS-34 en: choosing a topic in the menu opens it, the next page marks it as the current page, and the menu is closed', async ({
  page,
}) => {
  await page.goto('/en/')
  await openMenu(page)
  await openAreas(page)
  await menuPanel(page).getByRole('link', { name: 'Lazy eye', exact: true }).click()
  await expect(page).toHaveURL(/\/en\/strabismus\/lazy-eye\/$/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(menuPanel(page)).toBeHidden()
  await openMenu(page)
  await openAreas(page)
  await expect(
    menuPanel(page).locator('a[aria-current="page"]').filter({ visible: true }),
  ).toHaveAttribute('href', '/en/strabismus/lazy-eye/')
})

test.describe('BA-25 with menu.show_topics switched off in a test configuration', () => {
  test.describe.configure({ mode: 'serial' })
  let site: ScratchSite
  test.beforeAll(async () => {
    test.setTimeout(240_000)
    site = await startScratchSite((tree) => {
      const menu = tree.menu as { show_topics: { value: boolean } }
      menu.show_topics.value = false
    }, 2)
  })
  test.afterAll(async () => {
    await site.stop()
  })

  for (const lang of CLANGS) {
    test(`BA-25 ${lang}: the menu shows the six areas and the clinic links only, and the area page still lists its topics`, async ({
      browser,
    }) => {
      const ctx = await browser.newContext({ baseURL: site.base, locale: 'fa' })
      try {
        const page = await ctx.newPage()
        // The scratch site is the frozen Node server's, which has no page at `/` (cr-11-T118).
        await page.goto(`/${lang}/`)
        await openMenu(page)
        const menu = await readMenu(page)
        expect(menu.groups).toHaveLength(AREA_SLUGS.length) // stopgap cr-6: six areas
        expect(menu.groups.flatMap((g) => g.topics)).toEqual([])
        expect(menu.clinic).toEqual(clinicOf(lang))
        if (lang === 'fa' || lang === 'en') {
          const topics = await areaPageTopics(page, `${lp(lang)}/strabismus/`)
          expect(topics).toContain(`${lp(lang)}/strabismus/lazy-eye/`)
        }
      } finally {
        await ctx.close()
      }
    })
  }
})
