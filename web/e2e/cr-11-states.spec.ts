// (cr-11-T122; DS-190, DS-192) The pages of the switched-off states in a browser: no violation, the
// number whole on one line, nothing past the edge, the call as the main button.
import { paths } from '@clinic/shared'
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { axe, settle, type Problems } from './support/page-check.js'

const CODES = {
  fa: ['b', 'c', 'bc'],
  en: ['b', 'c', 'bc'],
  ar: ['b', 'ba'],
  tg: ['b', 'ba'],
} as const

for (const lang of ['fa', 'en', 'ar', 'tg'] as const)
  for (const width of [320, 360, 1280])
    test(`DS-190, DS-192 ${lang} ${String(width)} px: home, about, an area page and practical questions with services off`, async ({
      page,
    }) => {
      test.setTimeout(180_000)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.setViewportSize({ width, height: 800 })
      const problems: Problems = []
      const pages = [
        paths.home(lang),
        paths.about(lang),
        paths.area(lang, 'strabismus'),
        ...(lang === 'fa' || lang === 'en' ? [paths.questions(lang)] : []),
      ]
      for (const code of CODES[lang])
        for (const path of pages) {
          const at = `/_state/${code}${path}`
          const res = await page.goto(`${baseUrl('sample')}${at}`)
          expect(res?.status(), at).toBe(200)
          await settle(page)
          await axe(page, at, problems)
          const seen = await page.evaluate(() => {
            const lines = (e: Element) => {
              const range = document.createRange()
              range.selectNodeContents(e)
              return new Set([...range.getClientRects()].map((r) => Math.round(r.bottom))).size
            }
            const calls = [...document.querySelectorAll('main .btn--tel')]
            return {
              over: document.documentElement.scrollWidth - innerWidth,
              calls: calls.length,
              low: calls.filter((e) => e.getBoundingClientRect().height < 44).length,
              split: [...document.querySelectorAll('main .btn--tel bdi, main .or__tel bdi')].filter(
                (e) => e.checkVisibility() && lines(e) > 1,
              ).length,
            }
          })
          const wants = code.startsWith('b') ? 1 : 0
          expect(seen, at).toEqual({ over: 0, calls: wants, low: 0, split: 0 })
        }
      expect(problems).toEqual([])
    })

for (const lang of ['fa', 'en', 'ar', 'tg'] as const)
  test(`DS-52 ${lang}: the home card with booking off at 320 px and 200% text: nothing cut, no sideways scroll`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto(`${baseUrl('sample')}/_state/b${paths.home(lang)}`)
    const seen = await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
      return {
        over: document.documentElement.scrollWidth - innerWidth,
        out: [...document.querySelectorAll('.band :is(h2, p, a, bdi)')].filter((e) => {
          const r = e.getBoundingClientRect()
          return r.left < 0 || r.right > innerWidth
        }).length,
      }
    })
    expect(seen).toEqual({ over: 0, out: 0 })
  })

// (cr-11-T148; BA-159, MK-101, DS-190) The form for patients abroad off: its page, the home and an
// area page in each language, with the script and without it.
const ABROAD = { fa: ['a', 'bca'], en: ['a', 'bca'], ar: ['a', 'ba'], tg: ['a', 'ba'] } as const
/** What a reader would lose: sideways scroll, a part past the edge, a number on two lines. */
const lost = (page: Page) =>
  page.evaluate(() => {
    const lines = (e: Element) => {
      const range = document.createRange()
      range.selectNodeContents(e)
      return new Set([...range.getClientRects()].map((r) => Math.round(r.bottom))).size
    }
    const shown = (sel: string) =>
      [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.checkVisibility())
    return {
      over: document.documentElement.scrollWidth - innerWidth,
      out: shown('main :is(h1, h2, p, a, bdi, .btn, .notice), footer :is(p, a, li)')
        .filter((e) => !e.closest('.trap') && !e.matches('.vh, .vh *'))
        .filter((e) => {
          const r = e.getBoundingClientRect()
          return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1)
        })
        .map((e) => e.outerHTML.slice(0, 80)),
      split: shown('main a[href^="tel:"] bdi')
        .filter((e) => lines(e) > 1)
        .map((e) => e.textContent),
    }
  })

for (const lang of ['fa', 'en', 'ar', 'tg'] as const)
  for (const script of [true, false])
    test(`BA-159 ${lang}, script ${script ? 'on' : 'off'}: the abroad page, the home and an area page with the form off at 320, 360 and 1280 px`, async ({
      browser,
    }) => {
      test.setTimeout(240_000)
      const context = await browser.newContext({
        javaScriptEnabled: script,
        reducedMotion: 'reduce',
      })
      const page = await context.newPage()
      const problems: Problems = []
      for (const code of ABROAD[lang])
        for (const path of [paths.abroad(lang), paths.home(lang), paths.area(lang, 'orbit')]) {
          const at = `/_state/${code}${path}`
          const res = await page.goto(`${baseUrl('sample')}${at}`)
          expect(res?.status(), at).toBe(200)
          for (const width of [320, 360, 1280]) {
            await page.setViewportSize({ width, height: 800 })
            await settle(page)
            expect(await lost(page), `${at} ${String(width)}`).toEqual({
              over: 0,
              out: [],
              split: [],
            })
          }
          if (script) await axe(page, at, problems)
        }
      await page.setViewportSize({ width: 360, height: 800 })
      await page.goto(`${baseUrl('sample')}/_state/a${paths.abroad(lang)}`)
      const call = page.locator('.closed a.closed__tel')
      await expect(call).toHaveAttribute('href', /^tel:\+98/)
      const box = await call.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
      expect(await call.evaluate((e) => getComputedStyle(e).fontSize)).toBe('24px')
      // A link kept from when the form was there still lands on the block in its place.
      await page.goto(`${baseUrl('sample')}/_state/a${paths.abroad(lang)}#h-form`)
      await expect(page.locator('#h-form')).toBeInViewport()
      expect(problems).toEqual([])
      await context.close()
    })

for (const lang of ['fa', 'en', 'ar', 'tg'] as const)
  test(`BA-159 ${lang}: the abroad page and the home with the form off at 320 px and 200% text: nothing cut`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    for (const path of [paths.abroad(lang), paths.home(lang)]) {
      await page.goto(`${baseUrl('sample')}/_state/a${path}`)
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%'
      })
      // Only here may a number wrap, between its groups: the line is narrower than the number.
      expect({ ...(await lost(page)), split: [] }, path).toEqual({ over: 0, out: [], split: [] })
    }
  })
