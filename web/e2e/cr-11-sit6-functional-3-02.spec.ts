// Bug cr-11-sit6-functional-3-02 (R25 (f), BA-164, DS-107): after a booking and Back no time is chosen.
// The gallery's pages stand for the server's, as it makes them anew: the time booked is taken, so the
// browser finds another one at its place in the list. Also in WebKit, which CI does not install here:
//   npx playwright test cr-11-sit6-functional-3-02 --browser=webkit
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { expect, test, type Page } from '@playwright/test'
import { dict } from '../dist/i18n/index.js'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const at = (lang: L, id: string, site = baseUrl('sample')) =>
  `${site}${lang === 'fa' ? '' : `/${lang}`}/_gallery/${id}/`

const PAGES = ['booking', 'portal-patient-book-time', 'portal-staff-booking-month', 'move'] as const

const checked = (page: Page) => page.locator('input[name="slot"]:checked')

/** The gallery behind a server of its own (WebKit's route gives no redirect): a post is kept and
 *  leads to /after/, and the time it held is gone from the pages served from then on. */
async function serve() {
  const sent: URLSearchParams[] = []
  const gone = new Set<string>()
  const answer = async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method === 'POST') {
      let body = ''
      for await (const part of req) body += String(part)
      const form = new URLSearchParams(body)
      sent.push(form)
      const slot = form.get('slot')
      if (slot !== null) gone.add(slot)
      res.writeHead(303, { location: '/after/' }).end()
      return
    }
    const html = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
    if (req.url === '/after/') {
      res.writeHead(200, html).end('<!doctype html><title>Booked</title><h1>Booked</h1>')
      return
    }
    const real = await fetch(`${baseUrl('sample')}${req.url ?? '/'}`)
    const type = real.headers.get('content-type') ?? ''
    if (!type.startsWith('text/html')) {
      res.writeHead(real.status, { 'content-type': type })
      res.end(Buffer.from(await real.arrayBuffer()))
      return
    }
    let text = await real.text()
    for (const slot of gone)
      text = text.replace(new RegExp(`<input[^>]*name="slot"[^>]*value="${slot}"[^>]*>`), '')
    res.writeHead(real.status, html).end(text)
  }
  const server = createServer((req, res) => void answer(req, res))
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  return {
    sent,
    url: `http://127.0.0.1:${String(port)}`,
    close: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}

for (const id of PAGES)
  for (const lang of LANGS)
    for (const javaScriptEnabled of [true, false])
      test(`BA-164 (${id}, ${lang}, script ${javaScriptEnabled ? 'on' : 'off'}): booked, then Back: no time is chosen, and sending holds none`, async ({
        browser,
      }) => {
        const context = await browser.newContext({ javaScriptEnabled, serviceWorkers: 'block' })
        const page = await context.newPage()
        const { sent, url, close } = await serve()
        await page.goto(at(lang, id, url))
        const opened = page.locator('.daypick details').first()
        if ((await opened.count()) > 0) await opened.locator('summary').click()
        const first = page.locator('label.slot:visible').first()
        const value = await first.locator('input').inputValue()
        await first.click()
        await expect(checked(page)).toHaveValue(value)
        const form = page.locator('form:has(input[type=radio][name="slot"])')
        const name = form.locator('input[name="first"]')
        const go = page.locator('[data-continue]')
        if (javaScriptEnabled && (await go.count()) > 0) await go.click()
        if ((await name.count()) > 0) await name.fill('Sample')
        const send = form.locator('button[type="submit"]:not([name])').last()
        await send.click()
        await page.waitForURL(/\/after\//)
        expect(sent[0]?.get('slot')).toBe(value)

        await page.goBack()
        await expect(page.locator(`input[name="slot"][value="${value}"]`)).toHaveCount(0)
        await page.waitForTimeout(300)
        await expect(checked(page)).toHaveCount(0)
        if (id === 'booking' && javaScriptEnabled) {
          // DS-107: the step as it first opens; its button asks for a time.
          await expect(page.locator('#details')).toBeHidden()
          await expect(page.locator('#time')).toBeVisible()
          await go.evaluate((a) => {
            ;(a as HTMLAnchorElement).click()
          })
          await expect(page.locator('[data-js-notice]')).toBeFocused()
          await expect(page.locator('#details')).toBeHidden()
        } else {
          await send.click()
          await expect.poll(() => sent.length).toBe(2)
          expect(sent[1]?.has('slot')).toBe(false)
        }
        await context.close()
        close()
      })

for (const id of PAGES)
  test(`BA-164 (${id}): a page the browser kept whole holds no chosen time after Back`, async ({
    page,
  }) => {
    // The test browser keeps no page: the event is the one it sends.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(at('en', id))
    const back = () =>
      page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
    const opened = page.locator('.daypick details').first()
    if ((await opened.count()) > 0) await opened.locator('summary').click()
    await page.locator('label.slot:visible').first().click()
    await expect(checked(page)).toHaveCount(1)
    if (id !== 'booking') {
      await back()
      await expect(checked(page)).toHaveCount(0)
      return
    }
    const t = dict('en').forms.booking
    await expect(page.locator('[data-chosen] b')).toHaveCount(1)
    await page.locator('[data-continue]').click()
    await page.locator('input[name="first"]').fill('Sample')
    await back()
    await expect(checked(page)).toHaveCount(0)
    await expect(page.locator('[data-chosen]')).toHaveText(t.chosenPrompt)
    await expect(page.locator('#details')).toBeHidden()
    await expect(page.locator('input[name="first"]')).toHaveValue('Sample')
    // One that was sent is asked for anew.
    await page.evaluate(() => {
      const form = document.querySelector<HTMLFormElement>('form[data-form-region]')
      if (form) form.dataset.busy = '1'
    })
    await Promise.all([page.waitForEvent('load'), back()])
    await expect(checked(page)).toHaveCount(0)
  })

test('BA-164: the selects for several people hold no time after Back to a page kept whole', async ({
  page,
}) => {
  await page.goto(at('en', 'portal-patient-book-time-two'))
  const selects = page.locator('select[name="slot"]')
  await expect(selects).toHaveCount(2)
  for (const i of [0, 1]) await selects.nth(i).selectOption({ index: i + 1 })
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  for (const i of [0, 1]) await expect(selects.nth(i)).toHaveValue('')
})
