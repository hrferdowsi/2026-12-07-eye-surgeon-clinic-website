// (cr-4-2, cr-4-T9; cr-11-T86) DS-132 to DS-134, MK-73, BA-118 to BA-120 and BA-24 in the browser: the
// menu's pages first, then the areas as one group. Below 64rem the group is a closed native
// `details`; from there it stands open in three columns beside the pages. Every link at least 44 px
// high; no sideways scroll, nor at 200% text; the last link can be reached. The keyboard, the names
// and the marks of the current page; the whole menu without JavaScript; axe with the group open.
import { paths, type Lang } from '@clinic/shared'
import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { baseUrl, outDir } from './support/env.js'
import { axe, settle, type Problems } from './support/page-check.js'

const MENU = 'header details.menu'
const BUTTON = `${MENU} > summary`
const PANEL = `${MENU} nav`
const PAGES_LIST = `${PANEL} > ul.msite`
const ROW = `${PANEL} .mareas > summary`

const PAGES: Record<Lang, readonly string[]> = {
  fa: [paths.home('fa'), paths.office('fa'), paths.area('fa', 'strabismus')],
  en: [paths.home('en'), paths.topic('en', 'strabismus', 'children')],
  ar: [paths.home('ar'), paths.office('ar')],
  tg: [paths.home('tg'), paths.area('tg', 'eyelids')],
}
const WORDS: Record<Lang, { group: string; pages: readonly string[] }> = {
  fa: {
    group: 'زمینه‌های تخصصی',
    pages: [
      'دربارهٔ دکتر',
      'مطب و مسیر',
      'گرفتن نوبت',
      'پیگیری نوبت',
      'بیماران خارج از ایران',
      'نوشته‌ها',
      'پرسش‌های کاربردی',
      'ورود به حساب',
    ],
  },
  en: {
    group: 'Areas of practice',
    pages: [
      'About the doctor',
      'Office and directions',
      'Book a visit',
      'Check a booking',
      'Patients from abroad',
      'Articles',
      'Practical questions',
      'Sign in',
    ],
  },
  ar: { group: 'مجالات الاختصاص', pages: [] },
  tg: { group: 'Соҳаҳои табобат', pages: [] },
}
const SMALL = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 768, height: 1024 },
] as const
const LARGE = [
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
] as const

async function openAt(
  page: Page,
  path: string,
  size: { width: number; height: number },
  text = '100%',
) {
  await page.setViewportSize(size)
  await page.goto(`${baseUrl('sample')}${path}`)
  await page.evaluate((t) => {
    document.documentElement.style.fontSize = t
    return document.fonts.ready
  }, text)
  await settle(page)
  await page.locator(BUTTON).click()
  await expect(page.locator(`${PAGES_LIST} a`).first()).toBeVisible()
  await settle(page)
}

/** What the open panel draws; nothing is scrolled. */
function look(page: Page) {
  return page.evaluate((sel) => {
    const panel = document.querySelector<HTMLElement>(sel)
    if (panel === null) throw new Error('no panel')
    const p = panel.getBoundingClientRect()
    const stops = [...panel.querySelectorAll('a, summary')].filter((x) => x.checkVisibility())
    const seen = (x: Element) => {
      const r = x.getBoundingClientRect()
      return (
        r.top >= p.top &&
        r.bottom <= Math.min(p.bottom, innerHeight) + 0.5 &&
        r.left >= -0.5 &&
        r.right <= innerWidth + 0.5
      )
    }
    const name = (x: Element) => x.textContent.trim()
    const heads = stops.filter((x) => x.matches('.mgroup__h'))
    return {
      panel: { left: p.left, right: p.right, top: p.top, bottom: p.bottom, width: p.width },
      under: document.querySelector('header.top')?.getBoundingClientRect().bottom ?? 0,
      pages: stops.filter((x) => x.closest('.msite')).map(name),
      pagesSeen: stops.filter((x) => x.closest('.msite')).every(seen),
      icons: [...panel.querySelectorAll('.msite a')].every((a) =>
        a.firstElementChild?.matches('svg[aria-hidden]'),
      ),
      row: stops
        .filter((x) => x.matches('summary'))
        .map((x) => ({
          name: name(x),
          seen: seen(x),
          height: x.getBoundingClientRect().height,
          weight: getComputedStyle(x).fontWeight,
        })),
      heads: heads.map(name),
      headsSeen: heads.every(seen),
      columns: new Set(heads.map((x) => Math.round(x.getBoundingClientRect().left))).size,
      drawings: heads.every((x) => x.querySelector('.sketch') !== null),
      links: stops.filter((x) => x.closest('.menu__groups')).length,
      short: stops.filter((x) => x.getBoundingClientRect().height < 43.99).map(name),
      outside: stops
        .filter((x) => {
          const r = x.getBoundingClientRect()
          return r.left < -0.5 || r.right > innerWidth + 0.5 || x.scrollWidth > x.clientWidth + 1
        })
        .map(name),
      scrolls: panel.scrollHeight > panel.clientHeight + 1,
      sideways: panel.scrollWidth > panel.clientWidth + 1,
      pageScroll: scrollY,
      pagesTop: panel.querySelector('.msite a')?.getBoundingClientRect().top ?? 0,
      order: [...panel.querySelectorAll('.msite')].map((x) => x.getBoundingClientRect().left),
    }
  }, PANEL)
}

/** The areas and their topics, as the build wrote them (D26). */
function areasOf(lang: Lang) {
  return (
    JSON.parse(readFileSync(join(outDir('sample'), 'web-render.json'), 'utf8')) as {
      areas: Record<Lang, { name: string; topics: { name: string }[] }[]>
    }
  ).areas[lang]
}

for (const lang of ['fa', 'en', 'ar', 'tg'] as const) {
  const areas = areasOf.bind(null, lang)
  for (const path of PAGES[lang])
    test(`DS-132, DS-133, MK-73 ${lang}: at 320, 360 and 768 px the site's pages and the closed group are on screen without scrolling; the group opens under them and closes (${path})`, async ({
      page,
    }) => {
      for (const size of SMALL) {
        const at = `${path} at ${String(size.width)} px`
        await openAt(page, path, size)
        const m = await look(page)
        if (WORDS[lang].pages.length > 0) expect(m.pages, at).toEqual(WORDS[lang].pages)
        else expect(m.pages, at).toHaveLength(6)
        expect(m.pagesSeen, `${at}: every page of the site on screen`).toBe(true)
        expect(m.icons, at).toBe(true)
        expect(m.row, at).toEqual([
          {
            name: WORDS[lang].group,
            seen: true,
            height: expect.any(Number),
            weight: '700',
          },
        ])
        expect(m.row[0]?.height, at).toBeGreaterThanOrEqual(48)
        expect(m.heads, `${at}: no area name`).toEqual([])
        expect(m.links, at).toBe(0)
        expect(m.short, at).toEqual([])
        expect(m.outside, at).toEqual([])
        expect(m.pageScroll, at).toBe(0)
        expect(m.panel.top, `${at}: under the header`).toBeGreaterThanOrEqual(m.under - 1)
        if (size.width === 320) expect(m.panel.bottom, at).toBeLessThanOrEqual(534)
        if (size.width === 768) expect(m.panel.width, at).toBe(384)

        await page.locator(ROW).click()
        await settle(page)
        const open = await look(page)
        expect(open.heads, at).toEqual(areas().map((a) => a.name))
        expect(open.drawings, at).toBe(true)
        expect(open.links, at).toBe(areas().reduce((n, a) => n + 1 + a.topics.length, 0))
        expect(open.short, at).toEqual([])
        expect(open.outside, at).toEqual([])
        expect(open.sideways, at).toBe(false)
        expect(open.pagesTop, `${at}: the pages did not move`).toBe(m.pagesTop)
        expect(open.panel.bottom, at).toBeLessThanOrEqual(size.height)
        expect(
          await page
            .locator(ROW)
            .evaluate((x) => [
              getComputedStyle(x).backgroundColor,
              getComputedStyle(x.lastElementChild ?? x).transform,
            ]),
          at,
        ).toEqual([await cream(page), 'matrix(-1, 0, 0, -1, 0, 0)'])
        const last = page.locator(`${PANEL} a:visible`).last()
        await last.scrollIntoViewIfNeeded()
        await expect(last, at).toBeInViewport({ ratio: 1 })
        await page.locator(ROW).click()
        expect((await look(page)).links, `${at}: closed again`).toBe(0)
      }
    })

  test(`DS-134 ${lang}: at 1024 and 1280 px the pages stand at the start side and every area is open in three columns, with no closed row`, async ({
    page,
  }) => {
    for (const path of PAGES[lang])
      for (const size of LARGE) {
        const at = `${path} at ${String(size.width)} px`
        await openAt(page, path, size)
        const m = await look(page)
        expect(m.row, `${at}: the phone's row is not drawn`).toEqual([])
        expect(m.heads, at).toEqual(areas().map((a) => a.name))
        expect(m.columns, at).toBe(3)
        expect(m.pagesSeen && m.headsSeen, `${at}: pages and area names on screen`).toBe(true)
        expect(m.links, at).toBe(areas().reduce((n, a) => n + 1 + a.topics.length, 0))
        expect(m.short, at).toEqual([])
        expect(m.outside, at).toEqual([])
        expect(m.sideways, at).toBe(false)
        if (size.width === 1280) expect(m.scrolls, `${at}: nothing scrolls inside`).toBe(false)
        const side = await page.evaluate(
          ([list, wide]) => {
            const a = document.querySelector(list ?? '')?.getBoundingClientRect()
            const b = document.querySelector(wide ?? '')?.getBoundingClientRect()
            return (a?.left ?? 0) > (b?.left ?? 0) ? 'right' : 'left'
          },
          [PAGES_LIST, `${PANEL} .mareas--wide`],
        )
        expect(side, at).toBe(lang === 'fa' || lang === 'ar' ? 'right' : 'left')
        await expect(page.locator(`${PANEL} .mlabel`)).toHaveText(WORDS[lang].group)
      }
  })

  test(`WCAG 1.4.4, BA-24 ${lang}: at 320 px with text at 200% the names wrap, nothing scrolls sideways and the last link can be reached`, async ({
    page,
  }) => {
    for (const path of PAGES[lang]) {
      await openAt(page, path, { width: 320, height: 568 }, '200%')
      await page.locator(ROW).click()
      const m = await look(page)
      expect(m.outside, path).toEqual([])
      expect(m.short, path).toEqual([])
      expect(m.sideways, path).toBe(false)
      const last = page.locator(`${PANEL} a:visible`).last()
      await last.evaluate((x) => {
        x.scrollIntoView({ block: 'center', behavior: 'instant' })
      })
      await expect(last, path).toBeInViewport({ ratio: 1 })
    }
  })

  for (const js of [true, false])
    test(`BA-120 ${lang}, JavaScript ${js ? 'on' : 'off'}: Tab goes through the pages to the group; Enter and Space open it with focus kept; closed links are skipped; an area is followed`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ javaScriptEnabled: js })
      const page = await context.newPage()
      try {
        await page.setViewportSize({ width: 360, height: 640 })
        await page.goto(`${baseUrl('sample')}${paths.office(lang)}`)
        await page.locator(BUTTON).focus()
        await page.keyboard.press('Enter')
        const pages = page.locator(`${PAGES_LIST} a`)
        const row = page.locator(ROW)
        for (let i = 0; i < (await pages.count()); i++) {
          await page.keyboard.press('Tab')
          await expect(pages.nth(i)).toBeFocused()
        }
        await page.keyboard.press('Tab')
        await expect(row).toBeFocused()
        const inner = page.locator(`${PANEL} .mareas--narrow`)
        for (const [key, open] of [
          ['Enter', true],
          ['Space', false],
          ['Space', true],
        ] as const) {
          await page.keyboard.press(key)
          await expect(inner).toHaveJSProperty('open', open)
          await expect(row).toBeFocused()
          await expect(page.locator(MENU)).toHaveJSProperty('open', true)
        }
        await page.keyboard.press('Tab')
        const first = inner.locator('a').first()
        await expect(first).toBeFocused()
        if (js) {
          await page.keyboard.press('Escape')
          await expect(page.locator(MENU)).toHaveJSProperty('open', false)
          await expect(page.locator(BUTTON)).toBeFocused()
          await page.keyboard.press('Enter')
        }
        await first.click()
        await expect(page).toHaveURL(`${baseUrl('sample')}${paths.area(lang, 'strabismus')}`)
      } finally {
        await context.close()
      }
    })

  test(`BA-120 ${lang}: the group and the list have their names, one drawn link is the current page, no id is twice, axe finds nothing with the group open`, async ({
    page,
  }) => {
    for (const [path, width] of [
      [paths.office(lang), 360],
      [paths.area(lang, 'eyelids'), 360],
      [paths.area(lang, 'eyelids'), 1280],
    ] as const) {
      const at = `${path} at ${String(width)} px`
      await openAt(page, path, { width, height: 800 })
      if (width === 360) {
        // A native disclosure: its name is the words alone, the icons are silent.
        await expect(page.locator(ROW)).toHaveAccessibleName(WORDS[lang].group)
        await page.locator(ROW).click()
      }
      const nav = page.locator(PANEL)
      await expect(nav.getByRole('list', { name: WORDS[lang].group })).toHaveCount(1)
      await expect(nav.locator('.msite')).toHaveAttribute('aria-label', /.+/)
      await expect(nav.locator('a[aria-current="page"]:visible'), at).toHaveCount(1)
      expect(
        await page.evaluate(() => {
          const ids = [...document.querySelectorAll('[id]')].map((x) => x.id)
          return ids.filter((x, i) => ids.indexOf(x) !== i)
        }),
        at,
      ).toEqual([])
      await settle(page)
      const problems: Problems = []
      await axe(page, `${at}, menu open`, problems)
      expect(problems).toEqual([])
    }
  })
}

/** `--cream-2` as the browser computes it. */
function cream(page: Page): Promise<string> {
  return page.evaluate(() => {
    const drawing = document.querySelector('.mareas--narrow .mgroup__h:not([aria-current]) .sketch')
    return drawing === null ? '' : getComputedStyle(drawing).backgroundColor
  })
}
