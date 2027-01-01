// (cr-11-T117; design-spec "Messages (cr-11-59)", standards section 13h) Every message on every
// gallery page, in the browser: its colours, its hidden first word in the language of the place it
// stands in, its role, and forced colours (DS-156, DS-157, MK-84).
import { expect, test, type Page } from '@playwright/test'
import { baseUrl, galleryPaths } from './support/env.js'

/** What is wrong with the messages of a page, those a script shows later (<template>) included. */
function wrongMessages(page: Page): Promise<{ seen: string[]; wrong: string[] }> {
  return page.evaluate(() => {
    const WORDS: Record<string, string[]> = {
      fa: ['برای اطلاع:', 'انجام شد:', 'هشدار:', 'خطا:'],
      en: ['Information:', 'Done:', 'Warning:', 'Error:'],
      ar: ['للعلم:', 'تم:', 'تنبيه:', 'خطأ:'],
      tg: ['Маълумот:', 'Иҷро шуд:', 'Огоҳӣ:', 'Хато:'],
    }
    // ground, edge and icon: brand.md section 4
    const COLOURS = [
      ['rgb(221, 231, 240)', 'rgb(44, 83, 114)'],
      ['rgb(227, 236, 223)', 'rgb(31, 77, 58)'],
      ['rgb(251, 232, 191)', 'rgb(122, 82, 0)'],
      ['rgb(249, 227, 222)', 'rgb(142, 26, 34)'],
    ]
    const light = (c: string) =>
      (c.match(/[\d.]+/g) ?? []).slice(0, 3).reduce((sum, x, i) => {
        const v = Number(x) / 255
        return (
          sum +
          ([0.2126, 0.7152, 0.0722][i] ?? 0) *
            (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
        )
      }, 0)
    const contrast = (a: string, b: string) => {
      const [x, y] = [light(a), light(b)]
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
    }
    const kindOf = (el: Element) =>
      el.matches('.notice--danger, .say--danger')
        ? 3
        : el.matches('.notice--warn, .say--warn')
          ? 2
          : el.matches('.notice--ok, .say--ok')
            ? 1
            : 0
    const main = document.querySelector('main')
    for (const t of document.querySelectorAll('template')) {
      const lang = t.closest('[lang]')?.getAttribute('lang') ?? ''
      const box = document.createElement('div')
      box.lang = lang
      box.append(t.content.cloneNode(true))
      main?.append(box)
    }
    // the entrance of an alert would be measured half way
    for (const a of document.getAnimations()) a.finish()
    const seen: string[] = []
    const wrong: string[] = []
    for (const el of document.querySelectorAll('.notice, .say')) {
      const kind = kindOf(el)
      const allergy = el.matches('.notice--allergy')
      const last = el.matches('.notice--last')
      const say = (what: string) => wrong.push(`${what}: ${el.textContent.trim().slice(0, 50)}`)
      seen.push(allergy ? 'allergy' : last ? 'last' : String(kind))
      const words = WORDS[el.closest('[lang]')?.getAttribute('lang') ?? ''] ?? []
      const first = el.querySelector(':scope > .vh')?.textContent.trim()
      if (first !== (allergy ? undefined : words[last ? 2 : kind])) say(`first word ${first ?? ''}`)
      // (cr-11-T123, DS-190; off-states.fa.html) one warning is an alert: it answers a send that was
      // refused because the service went off
      const refused = kind === 2 && el.matches('form[data-closed] > .refused')
      if (el.getAttribute('role') === 'alert' && kind !== 3 && !refused) say('alert, and no error')
      if (el.getAttribute('role') === 'alert' && (allergy || last)) say('alert, no send')
      const icon = el.querySelector(':scope > .icon')
      if (icon?.getAttribute('aria-hidden') !== 'true') say('icon')
      if (icon === null || !el.matches('.notice') || !el.checkVisibility()) continue
      const c = getComputedStyle(el)
      const [ground, deep] = COLOURS[kind] ?? []
      if (c.backgroundColor !== ground || c.borderTopColor !== deep) say('box colours')
      if (getComputedStyle(icon).color !== deep) say('icon colour')
      if (c.boxShadow !== 'none') say('shadow')
      if (contrast(getComputedStyle(icon).color, c.backgroundColor) < 3) say('icon contrast')
      for (const t of el.querySelectorAll('p, span, b, a, li'))
        if (t.closest('.btn, .vh, .error, .tag, input') === null)
          if (contrast(getComputedStyle(t).color, c.backgroundColor) < 4.5) say('text contrast')
    }
    return { seen, wrong }
  })
}

for (const lang of ['fa', 'en', 'ar', 'tg'])
  test(`DS-156, MK-84 ${lang}: every message of every gallery page has its kind's colours, word and role`, async ({
    page,
  }) => {
    test.setTimeout(180_000)
    const all = new Set<string>()
    const wrong: string[] = []
    for (const path of galleryPaths('sample', [lang])) {
      await page.goto(baseUrl('sample') + path)
      const r = await wrongMessages(page)
      for (const s of r.seen) all.add(s)
      wrong.push(...r.wrong.map((w) => `${path} ${w}`))
    }
    expect(wrong).toEqual([])
    // the pages hold every kind there is, so none passed by being absent
    const core = lang === 'fa' || lang === 'en'
    expect([...all].sort()).toEqual(
      expect.arrayContaining(core ? ['0', '1', '2', '3', 'allergy', 'last'] : ['0', '3']),
    )
  })

test('the check above can fail: a word of another language, an alert, another ground', async ({
  page,
}) => {
  await page.goto(`${baseUrl('sample')}/_gallery/ticket/`)
  expect((await wrongMessages(page)).wrong).toEqual([])
  await page.evaluate(() => {
    const n = document.querySelector<HTMLElement>('.notice')
    if (n === null) throw new Error('no message')
    n.setAttribute('role', 'alert')
    n.style.backgroundColor = 'rgb(122, 82, 0)'
    const word = n.querySelector('.vh')
    if (word !== null) word.textContent = 'Information: '
  })
  const wrong = (await wrongMessages(page)).wrong.join('\n')
  for (const what of ['first word', 'alert, and no error', 'box colours', 'text contrast'])
    expect(wrong).toContain(what)
})

test('DS-157: in forced colours a message keeps a 2 px edge and a visible icon', async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: 'active' })
  for (const path of [
    '/_gallery/ticket/',
    '/_gallery/taken/',
    '/en/_gallery/portal-signin-wrong/',
  ]) {
    await page.goto(baseUrl('sample') + path)
    const box = page.locator('main .notice').first()
    await expect(box).toHaveCSS('border-top-width', '2px')
    const same = await box.evaluate((el) => {
      const probe = document.createElement('i')
      probe.style.color = 'CanvasText'
      el.append(probe)
      const text = getComputedStyle(probe).color
      const icon = el.querySelector('.icon')
      return [getComputedStyle(el).borderTopColor, icon && getComputedStyle(icon).color].every(
        (c) => c === text,
      )
    })
    expect(same, path).toBe(true)
  }
})
