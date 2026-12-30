// (cr-11-T90; BA-123, BA-125 to BA-130, DS-145) Linking a record to another account, in a browser: by
// keyboard, without script, each refusal's focus, at 320 px and 200% text, axe.
// The page is put into the document of the "new message" page, which has the same head, scripts and
// frame: so it is tested as it is built, whatever the renderer answers.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, type Page } from '@playwright/test'
import { testConfig } from '@clinic/shared/fixtures'
import { suggestStates } from '../dist/fixtures/combo.js'
import { linkLoginVMs } from '../dist/fixtures/staff.js'
import { portalDict } from '../dist/i18n/portal.js'
import { staffEn, staffFa } from '../dist/i18n/staff.js'
import { StaffLinkLoginPage } from '../dist/pages/staff/link-login.js'
import { StaffViewProvider, staffView } from '../dist/pages/staff/view.js'
import { LANGS, plang, posts, suggests, type L } from './support/look-up.js'
import { axe, reachingPast, type Problems } from './support/page-check.js'

const TYPED = { fa: 'نمونه', en: 'nemou' }
const users = (lang: L, id: string) => {
  const vm = suggestStates(lang)[id]
  if (vm === undefined) throw new Error(id)
  return vm
}

async function openState(page: Page, lang: L, id = ''): Promise<void> {
  const state = linkLoginVMs(lang).find((x) => x.id === `record-link-login${id}`)
  if (state === undefined) throw new Error(id)
  const view = staffView(testConfig('sample'), lang, state.vm.chrome)
  const body = renderToStaticMarkup(
    createElement(StaffViewProvider, { value: view }, createElement(StaffLinkLoginPage, state)),
  )
  const url = `${process.env.E2E_SAMPLE ?? ''}${plang(lang)}/_gallery/message-new/`
  await page.route(url, async (route) => {
    const res = await route.fetch()
    const html = await res.text()
    await route.fulfill({
      response: res,
      body: html.replace(
        /<a class="skip"[\s\S]*<\/main>/,
        () => /<a class="skip"[\s\S]*<\/main>/.exec(body)?.[0] ?? '',
      ),
    })
  })
  await page.goto(url)
  await expect(page.locator('h1')).toHaveText(
    state.vm.chrome.lang === 'fa' ? staffFa.rec.linkLogin.heading : staffEn.rec.linkLogin.heading,
  )
}

for (const lang of LANGS) {
  const t = lang === 'fa' ? staffFa : staffEn
  const w = portalDict(lang).combo

  test(`cr-11-T90, BA-125 (${lang}): by keyboard: the account from the list, the relationship, "Link"`, async ({
    page,
  }) => {
    const asked = await suggests(page, users(lang, 'users'))
    const sent = await posts(page, '**/staff/patients/*/links/new/')
    await openState(page, lang)
    const field = page.getByRole('combobox', { name: w.logins.label, exact: true })
    await field.focus()
    await page.keyboard.type(TYPED[lang])
    await expect(page.locator('.combo__list [role=option]')).toHaveCount(2)
    expect(asked.at(-1)?.get('q')).toBe(TYPED[lang])
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: w.changeName })).toBeFocused()
    expect(sent).toHaveLength(0)
    await page.keyboard.press('Tab')
    const rel = page.locator('#lk-rel')
    await expect(rel).toBeFocused()
    await expect(rel).toHaveValue('')
    await rel.selectOption('mother')
    await page.keyboard.press('Tab')
    const link = page.getByRole('button', { name: t.rec.linkDo, exact: true })
    await expect(link).toBeFocused()
    await page.keyboard.press('Enter')
    await expect.poll(() => sent.length).toBe(1)
    expect(sent[0]?.get('login')).toMatch(/\d/)
    expect(sent[0]?.get('rel')).toBe('mother')
    expect(sent[0]?.has('find')).toBe(false)
  })

  test(`cr-11-T90, BA-126 (${lang}): Enter with nothing marked searches; nobody found: the sentence, and no record offered`, async ({
    page,
  }) => {
    await suggests(page, users(lang, 'noLogins'))
    const sent = await posts(page, '**/staff/patients/*/links/new/')
    await openState(page, lang)
    const field = page.locator('#lk-login')
    await field.fill(TYPED[lang])
    await expect(page.locator('.combo__pop')).toContainText(w.none.logins(TYPED[lang]))
    await expect(page.locator('.combo__list [role=option]')).toHaveCount(0)
    await field.press('Enter')
    await expect.poll(() => sent.length).toBe(1)
    expect(sent[0]?.get('find')).toBe('login')
    expect(sent[0]?.get('login_q')).toBe(TYPED[lang])
  })

  test(`cr-11-T90 (${lang}): without script: Search, a found person, the relationship and "Link"`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
    const page = await context.newPage()
    const sent = await posts(page, '**/staff/patients/*/links/new/')
    await openState(page, lang, '-choose')
    await expect(page.locator('#lk-rel')).toHaveValue('mother')
    await page.locator('#lk-login').press('Enter')
    await expect.poll(() => sent.length).toBe(1)
    await page.getByRole('radio').first().check()
    await page.getByRole('button', { name: t.rec.linkDo, exact: true }).click()
    await expect.poll(() => sent.length).toBe(2)
    expect(sent[1]?.get('login')).toMatch(/\d/)
    expect(sent[1]?.get('rel')).toBe('mother')
    await context.close()
  })

  test(`cr-11-T90, WCAG 3.3.1 (${lang}): after a refusal focus is on what is wrong, in view at 360 px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    for (const [id, at] of [
      ['-empty', '#lk-login'],
      ['-choose', '#lk-login'],
      ['-invalid', '#lk-login'],
      ['-rel', '#lk-rel'],
      ['-self', '.notice--danger'],
      ['-linked', '.notice--danger'],
    ] as const) {
      await openState(page, lang, id)
      await expect(page.locator(at), id).toBeFocused()
      await expect(page.locator(at), id).toBeInViewport()
      await page.unrouteAll()
    }
  })

  test(`cr-11-T90, BA-129 (${lang}): nothing reaches past the page at 320 px, 200% text, 360 and 1280 px, the list over what follows; axe`, async ({
    page,
  }) => {
    test.setTimeout(240_000)
    const problems: Problems = []
    for (const [width, text] of [
      [320, '100%'],
      [320, '200%'],
      [360, '100%'],
      [1280, '100%'],
    ] as const) {
      await page.setViewportSize({ width, height: 700 })
      for (const id of ['', '-empty', '-rel', '-none', '-long']) {
        await openState(page, lang, id)
        await page.evaluate((x) => (document.documentElement.style.fontSize = x), text)
        expect(await reachingPast(page), `${id} ${String(width)} ${text}`).toEqual([])
        if (text === '100%' && width !== 1280)
          await axe(page, `${lang} ${id} ${String(width)}`, problems)
        await page.unrouteAll()
      }
      await suggests(page, users(lang, 'users'))
      await openState(page, lang)
      await page.evaluate((x) => (document.documentElement.style.fontSize = x), text)
      const top = () =>
        page.locator('#lk-rel').evaluate((el) => el.getBoundingClientRect().top + scrollY)
      const before = await top()
      await page.locator('#lk-login').fill(TYPED[lang])
      await expect(page.locator('.combo__list [role=option]')).toHaveCount(2)
      expect(await top()).toBe(before)
      expect(await reachingPast(page)).toEqual([])
      await axe(page, `${lang} open ${String(width)} ${text}`, problems)
      await page.unrouteAll()
    }
    expect(problems).toEqual([])
  })
}
