// (cr-11-T146, cr-11-T131; BA-143, BA-146, DS-161) A wrong link corrected, in a browser: by keyboard
// and without script, what each step sends, where the answer takes the focus, 320 px, 200% text, axe.
import { expect, test } from '@playwright/test'
import { suggestStates } from '../dist/fixtures/combo.js'
import { portalDict } from '../dist/i18n/portal.js'
import { staffEn, staffFa } from '../dist/i18n/staff.js'
import { LANGS, plang, posts, suggests } from './support/look-up.js'
import { axe, reachingPast, type Problems } from './support/page-check.js'

const base = process.env.E2E_SAMPLE ?? ''

for (const lang of LANGS) {
  const v = (lang === 'fa' ? staffFa : staffEn).visit
  const at = (id: string) => `${base}${plang(lang)}/_gallery/${id}/`

  test(`cr-11-T146 (${lang}): without script, "link to this record" sends the record linked now; a search does not`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      serviceWorkers: 'block',
      viewport: { width: 360, height: 640 },
    })
    const page = await context.newPage()
    const sent = await posts(page, '**/staff/bookings/*/link/**')
    await page.goto(at('link-again'))
    const link = page.getByRole('button', { name: v.match.link })
    await expect(link).toHaveCount(1)
    await link.focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => sent.length).toBe(1)
    expect(Object.fromEntries(sent[0] ?? [])).toMatchObject({ patient: '17', replace: '15' })
    await page.goto(at('link-again'))
    await page.locator('#ci-q').fill('نمونه')
    await page.locator('#ci-q').press('Enter')
    await expect.poll(() => sent.length).toBe(2)
    expect([...(sent[1] ?? [])].map(([k]) => k).filter((k) => k !== 'csrf')).toEqual(['q'])
    await context.close()
  })

  test(`cr-11-T146 (${lang}): the look-up chooses a record by keyboard and links it in place of the other`, async ({
    page,
  }) => {
    const sent = await posts(page, '**/staff/bookings/*/link/**')
    const results = suggestStates(lang).results
    if (results === undefined) throw new Error('fixture: results')
    await suggests(page, results)
    await page.goto(at('link-again'))
    const field = page.getByRole('combobox', { name: portalDict(lang).combo.pick.label })
    await field.fill('')
    await field.pressSequentially('نمونه')
    await expect(page.getByRole('option').first()).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    const picked = page.locator('[data-picked]')
    await expect(picked).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(picked.getByRole('button', { name: v.match.link })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect.poll(() => sent.length).toBe(1)
    const body = Object.fromEntries(sent[0] ?? [])
    expect(body.replace).toBe('15')
    expect(body.patient).toMatch(/^\d+$/)
  })

  test(`cr-11-T146 (${lang}): the answer takes the focus, with and without script; the question takes it too`, async ({
    browser,
  }) => {
    for (const javaScriptEnabled of [true, false]) {
      const context = await browser.newContext({ javaScriptEnabled, serviceWorkers: 'block' })
      const page = await context.newPage()
      for (const id of ['portal-staff-visits-relinked', 'portal-staff-visits-unlinked']) {
        await page.goto(`${at(id)}#done`)
        await expect(page.locator('#done')).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(page.getByRole('link', { name: v.wrong.checkEmail })).toBeFocused()
      }
      if (javaScriptEnabled) {
        await page.goto(at('unlink'))
        await expect(page.locator('h1')).toBeFocused()
      }
      await context.close()
    }
  })

  // The unsteady run of the test above on sit f10067c: the script and the browser both gave the notice
  // the focus, a frame apart, and the second took it back from the link that Tab had reached.
  test(`cr-11-T146 (${lang}): once the answer has had the focus, it does not take it back`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      document.addEventListener('focusin', (e) => {
        const el = e.target as HTMLElement
        if (el.id === 'done') el.nextElementSibling?.querySelector('a')?.focus()
      })
    })
    for (const id of ['portal-staff-visits-relinked', 'portal-staff-visits-unlinked']) {
      await page.goto(`${at(id)}#done`)
      const link = page.getByRole('link', { name: v.wrong.checkEmail })
      await expect(link).toBeFocused()
      await page.evaluate(
        () =>
          new Promise((done) => {
            let n = 0
            const next = () => {
              if (++n > 5) done(null)
              else requestAnimationFrame(next)
            }
            next()
          }),
      )
      await expect(link).toBeFocused({ timeout: 1 })
    }
  })

  test(`cr-11-T146, cr-11-T131 (${lang}): nothing reaches past the page at 320 px, 200% text and 1280 px; 44 px; axe`, async ({
    page,
  }) => {
    const problems: Problems = []
    // An error fades in: its colours are read once it stands.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const id of [
      'portal-staff-visits',
      'portal-staff-visits-must-change',
      'portal-staff-visits-relinked',
      'link-again',
      'link-again-seen',
      'unlink',
    ])
      for (const [width, text] of [
        [320, '100%'],
        [320, '200%'],
        [1280, '100%'],
      ] as const) {
        await page.setViewportSize({ width, height: 800 })
        await page.goto(at(id))
        await page.evaluate((t) => {
          document.documentElement.style.fontSize = t
          document.querySelectorAll('details.v, details.more').forEach((d) => {
            ;(d as HTMLDetailsElement).open = true
          })
        }, text)
        const past = await reachingPast(page)
        expect(past, `${id} ${String(width)} ${text}`).toEqual([])
        for (const el of await page.locator('.match--linked .btn:visible').all())
          expect((await el.boundingBox())?.height).toBeGreaterThanOrEqual(44)
        if (text === '100%') await axe(page, `${lang} ${id} ${String(width)}`, problems)
      }
    expect(problems).toEqual([])
    // On paper the record's number stays, and its two controls do not.
    await page.goto(at('portal-staff-visits'))
    await page.evaluate(() => {
      document.querySelectorAll('details.more').forEach((d) => {
        ;(d as HTMLDetailsElement).open = true
      })
    })
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('.match--linked .code:visible').first()).toBeVisible()
    await expect(page.locator('.match--linked .btn:visible')).toHaveCount(0)
  })
}
