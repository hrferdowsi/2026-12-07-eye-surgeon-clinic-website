// W4: the reading pages in a browser: page checks on every type in both languages, with the
// minimum age unset (`sample`) and set (`filled`); T2's first screen; the sticky visit panel; R9a.
import { existsSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { expect, test } from '@playwright/test'
import { testConfig } from '@clinic/shared/fixtures'
import { formatPhone } from '../dist/format.js'
import { baseUrl, type Variant } from './support/env.js'
import { shortAtEnd } from './support/motion.js'
import { REAL_CONTENT } from '../test/support/content-fixture.js'
import { checkPage, settle } from './support/page-check.js'

// Every topic and article of the real content set (T6), by its path under a language.
const md = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.md'))
    .map((f) => relative(dir, join(dir, f)).replace(/\.md$/, '/'))
    .sort()
const REAL_PAGES = [
  ...md(join(REAL_CONTENT, 'en', 'topics')),
  ...md(join(REAL_CONTENT, 'en', 'articles')).map((p) => `articles/${p}`),
]
const FIRST_ARTICLE = REAL_PAGES.find((p) => p.startsWith('articles/')) ?? 'articles/'

const TYPES = [
  { type: 'area', path: 'strabismus/' },
  { type: 'topic', path: 'strabismus/children/' },
  { type: 'article', path: FIRST_ARTICLE },
  { type: 'articles', path: 'articles/' },
  { type: 'questions', path: 'questions/' },
  // (cr-11-T29) from the day its words are in content/ (cr-11-T32); the same template as questions
  ...(existsSync(join(REAL_CONTENT, 'en', 'pages', 'other-cities.md'))
    ? [{ type: 'other-cities', path: 'other-cities/' } as const]
    : []),
  { type: 'privacy', path: 'privacy/' },
  { type: 'about', path: 'about/' },
  { type: 'office', path: 'office/' },
] as const
const LANGS = [
  { lang: 'fa', prefix: '/', book: 'گرفتن نوبت' },
  { lang: 'en', prefix: '/en/', book: 'Book a visit' },
] as const
const VARIANTS: readonly Variant[] = ['sample', 'filled']

for (const variant of VARIANTS)
  for (const { lang, prefix } of LANGS)
    for (const { type, path } of TYPES)
      test(`criterion 9: the page checks pass on the ${type} page (${lang}, ${variant})`, async ({
        browser,
      }) => {
        expect(await checkPage(browser, `${baseUrl(variant)}${prefix}${path}`)).toEqual([])
      })

for (const { prefix } of LANGS)
  for (const path of REAL_PAGES)
    test(`T6 criterion 9: the page checks pass on the real page ${prefix}${path}`, async ({
      browser,
    }) => {
      expect(await checkPage(browser, `${baseUrl('filled')}${prefix}${path}`)).toEqual([])
    })

for (const { lang, prefix, book } of LANGS) {
  const url = `${baseUrl('sample')}${prefix}strabismus/children/`
  const config = testConfig('sample')

  test(`T2: at 360 by 640 the topic's first screen holds the heading, the name and role, the number and book (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(url)
    await settle(page)
    const inView = async (selector: string) => {
      const box = await page.locator(selector).first().boundingBox()
      expect(box, selector).not.toBeNull()
      expect((box?.y ?? 999) + (box?.height ?? 0), selector).toBeLessThanOrEqual(640)
      await expect(page.locator(selector).first()).toBeVisible()
    }
    await inView('h1')
    await expect(page.locator('.brand b')).toHaveText(config.doctor.name[lang])
    await expect(page.locator('.brand b + span')).toHaveText(config.doctor.role[lang])
    await inView('.brand')
    await inView('.bar__num')
    await expect(page.locator('.bar__num')).toHaveText(formatPhone(config.office.phone, lang))
    await inView(`.bar a.btn:has-text("${book}")`)
  })

  test(`T2: from 1120 px the visit panel is the sticky side column beside the text (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1120, height: 800 })
    await page.goto(url)
    await settle(page)
    const article = await page.locator('article').boundingBox()
    const visit = await page.locator('.aside .visit').boundingBox()
    expect(article !== null && visit !== null).toBe(true)
    if (article === null || visit === null) return
    expect(visit.y).toBeLessThan(article.y + article.height)
    const beside =
      lang === 'fa' ? visit.x + visit.width <= article.x : visit.x >= article.x + article.width
    expect(beside).toBe(true)
    await page.evaluate(() => {
      window.scrollTo({ top: document.documentElement.scrollHeight / 2, behavior: 'instant' })
    })
    const stuck = await page.locator('.aside .visit').boundingBox()
    expect(stuck?.y ?? -1).toBeGreaterThanOrEqual(0)
    expect(stuck?.y ?? 999).toBeLessThan(100)
  })

  test(`R9a: at the end of every reading page no scroll-linked animation is short of its end (${lang})`, async ({
    page,
  }) => {
    for (const width of [360, 1280, 1920])
      for (const { path } of TYPES) {
        await page.setViewportSize({ width, height: width === 360 ? 640 : 900 })
        await page.goto(`${baseUrl('filled')}${prefix}${path}`)
        expect(await shortAtEnd(page), `${path} at ${String(width)} px`).toEqual([])
      }
  })

  test(`keyboard: a contents chip shows its focus ring and takes the reader to its section (${lang})`, async ({
    page,
  }) => {
    // html { scroll-behavior: smooth } makes the jump take time, and the pipeline once measured
    // the section before it arrived. With reduced motion (motion.css: scroll-behavior: auto) the
    // jump is immediate, so the test checks the keyboard path, not the animation's timing.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(url)
    const chip = page.locator('.toc a').last()
    await page.locator('.toc a').nth(-2).focus()
    await page.keyboard.press('Tab')
    await expect(chip).toBeFocused()
    expect(await chip.evaluate((el) => getComputedStyle(el).outlineWidth)).toBe('3px')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/#risks$/)
    await expect(page.locator('#risks')).toBeInViewport()
  })
}
