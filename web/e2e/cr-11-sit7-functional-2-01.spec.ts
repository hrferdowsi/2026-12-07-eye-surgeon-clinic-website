// Bug cr-11-sit7-functional-2-01 (design-spec "Staff sign in with an email", DS-195): the sign-in
// email on a staff login's one-time password page is never broken in the middle of a word.
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const gallery = (lang: 'fa' | 'en', id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

/** The lines an element's text is drawn on, as text. */
const drawn = (page: Page, selector: string) =>
  page.locator(selector).evaluate((el) => {
    const lines: { y: number; text: string }[] = []
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    while (texts.nextNode()) {
      const node = texts.currentNode
      for (let i = 0; i < (node.textContent ?? '').length; i++) {
        const one = document.createRange()
        one.setStart(node, i)
        one.setEnd(node, i + 1)
        const y = one.getBoundingClientRect().top
        const last = lines.at(-1)
        if (last !== undefined && Math.abs(last.y - y) < 4) last.text += one.toString()
        else lines.push({ y, text: one.toString() })
      }
    }
    return lines.map((l) => l.text)
  })

for (const lang of ['fa', 'en'] as const)
  test(`cr-11-sit7-functional-2-01 (DS-195): the sign-in email of a staff login breaks only at "@" and at dots, at 320 px (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    for (const id of ['portal-otp-staff', 'portal-otp-staff-reset'])
      for (const size of ['100%', '200%']) {
        await page.goto(gallery(lang, id))
        await page.evaluate((s) => {
          document.documentElement.style.fontSize = s
          return document.fonts.ready
        }, size)
        const lines = await drawn(page, '[data-otp-number] bdi')
        expect(lines.join('')).toBe('doctor2@example.com')
        for (const [i, line] of lines.entries())
          if (i > 0) expect(lines[i - 1]?.endsWith('@') === true || line.startsWith('.')).toBe(true)
        if (size === '100%') expect(lines).toHaveLength(1)
        else expect(lines.length).toBeGreaterThan(1)
        const [box, sheet] = await Promise.all([
          page.locator('[data-otp-number] bdi').boundingBox(),
          page.locator('.otp').boundingBox(),
        ])
        expect(box?.x ?? -1).toBeGreaterThanOrEqual(sheet?.x ?? 0)
        expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(
          (sheet?.x ?? 0) + (sheet?.width ?? 0),
        )
      }
  })
