// cr-11, the office page's map (BA-134, MK-69, DS-149), the leaves mark and the icons with the
// switch on (BA-132, MK-80), and the practical questions (MK-63, DS-125). Public pages of the
// built site; nothing is changed, so the tests need no data of their own.
import { expect, test, type Page } from '@playwright/test'

const LANGS = [
  {
    lang: 'fa',
    prefix: '',
    labels: ['خیابان شریعتی', 'خیابان زیبا', 'به سمت ظفر', 'به سمت میرداماد', 'مطب', 'مترو'],
  },
  {
    lang: 'en',
    prefix: '/en',
    labels: ['Shariati St', 'Ziba St', 'To Zafar', 'To Mirdamad', 'Office, No.', 'metro'],
  },
  { lang: 'ar', prefix: '/ar', labels: [] },
  { lang: 'tg', prefix: '/tg', labels: [] },
] as const

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

const mapOf = (page: Page) =>
  page.getByRole('img', { name: /Shariati|شریعتی|شر\u064Aعت\u064A|Шариат/i })

for (const { lang, prefix, labels } of LANGS) {
  for (const width of [320, 1280]) {
    test(`BA-134, MK-69 (${lang}, ${String(width)} px): the office map holds its six labels, no other street, the north sign at 30 degrees`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 700 })
      await page.goto(`${prefix}/office/`)
      const map = mapOf(page)
      await expect(map).toHaveCount(1)
      const svg = await map.evaluate((el) => {
        const texts = [...el.querySelectorAll('text')]
        const box = el.getBoundingClientRect()
        const scale = box.width / 360
        const rects = texts.map((t) => t.getBoundingClientRect())
        return {
          words: el.textContent,
          texts: texts.length,
          smallest: Math.min(...texts.map((t) => parseFloat(getComputedStyle(t).fontSize) * scale)),
          cut: rects.filter((r) => r.left < box.left - 1 || r.right > box.right + 1).length,
          north: el.querySelector('.north g')?.getAttribute('transform') ?? '',
          streets: el.querySelectorAll('path.st').length,
          blocks: el.querySelectorAll('.blk').length,
          name: el.getAttribute('aria-label') ?? '',
        }
      })
      expect(svg.texts).toBe(6)
      expect(svg.streets).toBe(2)
      expect(svg.blocks).toBe(0)
      expect(svg.north).toMatch(/^rotate\(30 /)
      expect(svg.cut).toBe(0)
      expect(svg.smallest).toBeGreaterThanOrEqual(11.95)
      for (const word of labels) expect(svg.words).toContain(word)
      // The bus stop's name stays in the written line only; "Koodakan-e Minab" is Ziba St's name.
      const all = `${svg.words} ${svg.name}`.replace(/Koodakan-e Minab|کودکان میناب/g, '')
      expect(all).not.toMatch(/Shovari|Mina\b|شوری|ایستگاه مینا/)
      expect(await sideways(page)).toBe(0)
    })
  }
}

for (const { lang, prefix } of LANGS) {
  for (const path of ['/', '/office/']) {
    for (const width of [320, 1280]) {
      test(`BA-132, MK-80 (${lang} ${path}, ${String(width)} px): the leaves mark is in the header, hidden from screen readers, inside the screen`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 700 })
        await page.goto(`${prefix}${path}`)
        // The mark is decoration with no role or name of its own, so it is found by its class.
        const mark = page.getByRole('banner').locator('svg.mark')
        await expect(mark).toHaveCount(1)
        await expect(mark).toBeVisible()
        await expect(mark).toHaveAttribute('aria-hidden', 'true')
        const box = await mark.boundingBox()
        expect(box?.x ?? -1).toBeGreaterThanOrEqual(0)
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width)
        expect(await sideways(page)).toBe(0)
      })
    }
  }
}

test('BA-132, MK-80: a public page and a portal page name the same three icons, and each is served', async ({
  page,
  request,
}) => {
  const icons = async (path: string) => {
    await page.goto(path)
    return page
      .locator('link[rel="icon"], link[rel="apple-touch-icon"]')
      .evaluateAll((all) => all.map((l) => l.getAttribute('href') ?? ''))
  }
  const open = await icons('/en/')
  expect(open).toHaveLength(3)
  expect(await icons('/en/sign-in/')).toEqual(open)
  for (const href of open) {
    expect(href).not.toContain('mark-off')
    expect((await request.get(href)).status(), href).toBe(200)
  }
})

for (const { lang, prefix } of [LANGS[0], LANGS[1]]) {
  for (const script of [true, false]) {
    test.describe(`${lang}, script ${script ? 'on' : 'off'}`, () => {
      test.use({ javaScriptEnabled: script })

      test(`MK-63, DS-125 (${lang}, script ${script ? 'on' : 'off'}): the FAQPage data holds the visible questions in order, each answer opens under its question, and no review is claimed`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: 360, height: 640 })
        await page.goto(`${prefix}/questions/`)
        const data = await page
          .locator('script[type="application/ld+json"]')
          .evaluateAll((all) => all.map((s) => s.textContent))
        const text = data.join('\n')
        expect(text).not.toMatch(/aggregateRating|reviewRating|"Review"/)
        interface Question {
          name: string
          acceptedAnswer: { text: string }
        }
        const nodes = data.flatMap((d) => {
          const json = JSON.parse(d) as { '@graph'?: unknown[] }
          return (json['@graph'] ?? [json]) as {
            '@type': string | string[]
            mainEntity?: Question[]
          }[]
        })
        const faqs = nodes.filter((n) => [n['@type']].flat().includes('FAQPage'))
        expect(faqs).toHaveLength(1)
        const questions = faqs[0]?.mainEntity ?? []
        expect(questions.length).toBeGreaterThan(2)
        const headings = page.getByRole('main').locator('summary').getByRole('heading')
        await expect(headings).toHaveText(questions.map((q) => q.name))

        const first = page.getByRole('main').locator('details').first()
        const summary = first.locator('summary')
        expect((await summary.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(52)
        const answer = first.getByRole('paragraph').first()
        await expect(answer).toBeHidden()
        await summary.focus()
        await page.keyboard.press('Enter')
        await expect(answer).toBeVisible()
        const squeeze = (s: string) => s.replace(/\s+/g, '')
        expect(squeeze(questions[0]?.acceptedAnswer.text ?? '')).toContain(
          squeeze(await answer.innerText()),
        )
        expect(await sideways(page)).toBe(0)
      })
    })
  }
}

test('MK-63: no page but the questions page carries FAQPage', async ({ page }) => {
  for (const path of ['/en/', '/en/office/', '/en/about/', '/en/articles/', '/ar/', '/tg/']) {
    await page.goto(path)
    const data = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((all) => all.map((s) => s.textContent).join('\n'))
    expect(data, path).not.toContain('FAQPage')
  }
})
