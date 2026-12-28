// cr-11-T85 (cr-11-49, R15b, BA-121, DS-139) in a browser: the Persian page for patients abroad
// without the Dushanbe section, and a request from it with a phone in Tajikistan.
import { abroadForm, paths } from '@clinic/shared'
import { testConfig } from '@clinic/shared/fixtures'
import { expect, test } from '@playwright/test'
import { PERSON } from '../dist/fixtures/states.js'
import { baseUrl } from './support/env.js'
import * as fill from './support/fill.js'

const url = `${baseUrl('sample')}${paths.abroad('fa')}`
const TJ = '+992900000011'

test('BA-121: the keyboard goes from "contact the office" to the next link that is seen, and nothing between them is focusable', async ({
  page,
}) => {
  await page.goto(url)
  // The office's number is the link of "contact the office"; every later stop is drawn, in order.
  await page.locator('main .prose a[href^="tel:"]').first().focus()
  let before = await page.evaluate(() => document.activeElement?.getBoundingClientRect().bottom)
  const next = await page.evaluate(() => {
    const all = [...document.querySelectorAll<HTMLElement>('main a[href]')]
    return all[all.indexOf(document.activeElement as HTMLElement) + 1]?.getAttribute('href')
  })
  await page.keyboard.press('Tab')
  const got = await page.evaluate(() => {
    const el = document.activeElement
    const box = el?.getBoundingClientRect()
    return {
      href: el?.getAttribute('href'),
      width: box?.width ?? 0,
      height: box?.height ?? 0,
      top: box?.top ?? 0,
    }
  })
  expect(got.href).toBe(next)
  expect(got.href).not.toContain('dushanbe')
  expect(got.width * got.height).toBeGreaterThan(0)
  before ??= 0
  expect(got.top).toBeGreaterThan(before - 1)
})

for (const [name, width, script] of [
  ['320 px', 320, true],
  ['1280 px', 1280, true],
  ['320 px with 200% text, no script', 320, false],
] as const)
  test(`BA-121: no empty block and no gap where the section was (${name})`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width, height: 640 },
      javaScriptEnabled: script,
      // the test's own style tag for 200% text
      bypassCSP: !script,
    })
    const page = await context.newPage()
    if (!script)
      await page.route(url, async (route) => {
        const response = await route.fetch()
        const body = (await response.text()).replace(
          '</head>',
          '<style>html{font-size:200%}</style></head>',
        )
        await route.fulfill({ response, body })
      })
    await page.goto(url)
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(
      script ? '16px' : '32px',
    )
    const found = await page.evaluate(() => {
      const blocks = [
        ...document.querySelectorAll<HTMLElement>('main .stack-l > *, main .prose > *'),
      ]
      const empty = blocks.filter(
        (b) => b.getBoundingClientRect().height > 0 && b.innerText.trim() === '',
      )
      const hours = document.getElementById('hours')
      const above = hours?.previousElementSibling
      const others = [...document.querySelectorAll('main .prose > h2[id]')]
        .filter((h) => h !== hours && h.previousElementSibling !== null)
        .map(
          (h) =>
            h.getBoundingClientRect().top -
            (h.previousElementSibling?.getBoundingClientRect().bottom ?? 0),
        )
      return {
        empty: empty.length,
        gap:
          (hours?.getBoundingClientRect().top ?? 0) - (above?.getBoundingClientRect().bottom ?? 0),
        others,
        sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        figures: document.querySelectorAll('main figure, .dush, #dushanbe').length,
      }
    })
    expect(found.empty).toBe(0)
    expect(found.figures).toBe(0)
    expect(found.sideways).toBe(false)
    expect(found.others.length).toBeGreaterThan(0)
    // The space above "the office's hours" is the space above every other heading of the page.
    expect(found.gap).toBeLessThanOrEqual(Math.max(...found.others) + 1)
    await context.close()
  })

test('BA-121: the old address with #dushanbe opens the page at its top', async ({ page }) => {
  await page.goto(`${url}#dushanbe`)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

test('BA-121: a request from the Persian page with a phone in Tajikistan is one the contract takes', async ({
  page,
}) => {
  const posts: string[] = []
  await page.route('**/*', (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    posts.push(route.request().postData() ?? '')
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>sent</p>' })
  })
  await page.goto(url)
  await fill.fillAbroad(page, { ...PERSON.fa, tel: '' })
  await page.locator('#a-tel_country').selectOption('TJ')
  await page.locator('#a-tel').fill(TJ.replace('+992', ''))
  await page.locator('[data-form-region="abroad"] button[type="submit"]').click()
  await expect.poll(() => posts.length).toBe(1)
  const got = abroadForm(testConfig('sample'), Object.fromEntries(new URLSearchParams(posts[0])))
  expect(got.ok ? got.data.phone : got.errors).toMatchObject({ e164: TJ })
})
