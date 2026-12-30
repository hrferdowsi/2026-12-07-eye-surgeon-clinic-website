// (cr-11-T126, cr-11-T127; R33a, R33b, R68a; BA-145 to BA-147, BA-157; DS-168 to DS-170) The
// working days: each day says its state and its visits in words, only a day that can be changed is a
// link, the notices say what is true from what the page holds, a closed run has a button for each
// day, and every refusal of the two forms has its sentence. From the gallery, in both languages.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { daysDict } from '../src/i18n/days.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-days-'))
const LANGS: CoreLang[] = ['fa', 'en']
const pages = new Map<string, string>()

beforeAll(async () => {
  const outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
  const renderer = createRenderer(outDir)
  for (const lang of LANGS)
    for (const s of portalStaffStates(testConfig('sample'), lang))
      if (/^(days|close-day|open-day)/.test(s.id)) pages.set(`${lang}/${s.id}`, s.render(renderer))
}, 300_000)

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  // the templates of the sending script are not on the page
  return (/<main[\s\S]*<\/main>/.exec(html)?.[0] ?? '').replace(
    /<template[\s\S]*?<\/template>/g,
    '',
  )
}
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replaceAll('&#x27;', "'")
    .replace(/\s+/g, ' ')
    .trim()
/** The month's cells: each `li` that is a day. */
const cells = (lang: CoreLang, id: string) =>
  [
    ...(/<ol class="month[ "][\s\S]*?<\/ol>/.exec(page(lang, id))?.[0] ?? '').matchAll(
      /<li(?:(?!<\/li>)[\s\S])*class="md[\s\S]*?<\/li>/g,
    ),
  ].map(([html]) => ({ html, text: text(html), href: /<a [^>]*href="([^"]+)"/.exec(html)?.[1] }))
const cell = (lang: CoreLang, id: string, start: string) => {
  const found = cells(lang, id).find((c) => c.text.startsWith(start))
  if (found === undefined) throw new Error(`no day ${start} in ${lang}/${id}`)
  return found
}
/** The notice's words, without the hidden word for its kind ("Done:"). */
const notice = (lang: CoreLang, id: string) =>
  text(
    (
      /<(p|div) class="notice[^>]*role="(?:status|alert)"[\s\S]*?<\/\1>/.exec(
        page(lang, id),
      )?.[0] ?? ''
    ).replace(/<span class="vh">[^<]*<\/span>/, ''),
  )
const posts = (html: string) =>
  [...html.matchAll(/<form[^>]*action="([^"]+)"[^>]*>/g)].map((m) => m[1] ?? '')

describe('DS-168, BA-145: the month', () => {
  it('says the state of each day and its visits in words', () => {
    expect(cell('en', 'days', 'Monday 14 December').text).toBe(
      'Monday 14 December Closed for some hours 5 visits · 17:00 to 18:00 closed : Close this day',
    )
    expect(cell('en', 'days', 'Wednesday 16 December').text).toBe(
      'Wednesday 16 December Closed The whole office 2 visits must change',
    )
    expect(cell('en', 'days', 'Thursday 17 December').text).toContain(
      'Open, outside the weekly hours 10:00 to 12:00 · 2 visits',
    )
    expect(cell('en', 'days', 'Monday 21 December').text).toContain('Open 1 visit ')
    expect(cell('fa', 'days', 'دوشنبه ۲۳ آذر').text).toContain(
      'چند ساعت بسته ۵ نوبت · ۱۷:۰۰ تا ۱۸:۰۰ بسته',
    )
  })

  it('leads each day to what can be done: close, open, or its button under the month', () => {
    const { dayForm, daysOf } = portalPaths.staff
    for (const lang of LANGS) {
      const day = (fa: string, en: string) => cell(lang, 'days', lang === 'fa' ? fa : en).href
      expect(day('دوشنبه ۲۳', 'Monday 14')).toBe(dayForm(lang, '2026-12-14', 'office', 'close'))
      expect(day('یکشنبه ۲۲', 'Sunday 13')).toBe(dayForm(lang, '2026-12-13', 'office', 'open'))
      expect(day('چهارشنبه ۲۵', 'Wednesday 16')).toBe(`${daysOf(lang, '2026-12-16', 'office')}#day`)
      expect(page(lang, 'days')).toContain('id="day"')
      // a day gone by has no control
      expect(day('چهارشنبه ۱۸', 'Wednesday 9')).toBeUndefined()
    }
  })

  it('bug cr-11-T141-regression-2: in the last month a day past twelve months is no link', () => {
    for (const lang of LANGS) {
      const all = cells(lang, 'days-last')
      const day = (fa: string, en: string) => cell(lang, 'days-last', lang === 'fa' ? fa : en).href
      expect(day('یکشنبه ۲۱', 'Sunday 12')).toContain('/2027-12-12/office/')
      expect(day('دوشنبه ۲۲', 'Monday 13')).toBeUndefined()
      expect(all.filter((c) => c.href === undefined)).toHaveLength(lang === 'fa' ? 9 : 19)
      // a server that does not say the date yet: every day is a link, as before
      expect(cells(lang, 'days-last-no-today').filter((c) => c.href === undefined)).toEqual([])
    }
  })

  it('has every day of the month once, in order, under Saturday first', () => {
    expect(cells('en', 'days')).toHaveLength(31)
    expect(cells('fa', 'days')).toHaveLength(30)
    for (const lang of LANGS) {
      const month = /<ol class="month[ "][\s\S]*?<\/ol>/.exec(page(lang, 'days'))?.[0] ?? ''
      const heads = [...month.matchAll(/<li class="month__wd"[^>]*>([^<]+)</g)].map((m) => m[1])
      expect(heads[0]).toBe(lang === 'fa' ? 'شنبه' : 'Saturday')
      // 1 December 2026 is a Tuesday; 1 Azar 1405 is a Sunday
      expect(month.match(/<li class="is-off" aria-hidden="true">/g)).toHaveLength(
        lang === 'fa' ? 1 : 3,
      )
    }
  })

  it('offers thirteen months, the shown one marked, and the year where it is needed', () => {
    for (const lang of LANGS) {
      const nav = /<ol class="months"[\s\S]*?<\/ol>/.exec(page(lang, 'days'))?.[0] ?? ''
      const names = [...nav.matchAll(/<a [^>]*>(.*?)<\/a>/g)].map((m) =>
        (m[1] ?? '').replace(/<[^>]+>/g, ''),
      )
      expect(names).toHaveLength(13)
      expect(nav.match(/aria-current="true"/g)).toHaveLength(1)
      expect(names.filter((n) => /[\d۰-۹]/.test(n))).toEqual(
        lang === 'fa'
          ? ['آذر ۱۴۰۵', 'فروردین ۱۴۰۶', 'آذر ۱۴۰۶']
          : ['December 2026', 'January 2027', 'December 2027'],
      )
    }
  })

  it('gives a doctor no control over what is not theirs (BA-147, DS-170)', () => {
    for (const lang of LANGS) {
      const other = page(lang, 'days-other')
      expect(posts(other)).toEqual([])
      expect(cells(lang, 'days-other').filter((c) => c.href !== undefined)).toEqual([])
      // the companion: the same month is full of links for the one who may change it
      expect(cells(lang, 'days-own-optometrist').filter((c) => c.href !== undefined)).not.toEqual(
        [],
      )
      const own = page(lang, 'days-own')
      expect(text(own)).toContain(daysDict(lang).askDesk)
      expect(posts(own)).not.toContain(portalPaths.staff.reopenDay(lang, 2))
      expect(posts(own)).toContain(portalPaths.staff.reopenDay(lang, 4))
      expect(own).not.toContain(portalPaths.staff.hours(lang, 1))
      expect(page(lang, 'days-own-optometrist')).toContain(portalPaths.staff.hours(lang, 3))
      // bug cr-11-sit3-functional-3, MK-93: the doctor's own hours lead back here
      expect(page(lang, 'days-own-optometrist')).toMatch(
        lang === 'fa'
          ? /id="done"[\s\S]*?>ساعت کار هفتگی ثبت شد\.</
          : /id="done"[\s\S]*?>Your weekly hours are saved\.</,
      )
    }
  })
})

describe('DS-168, DS-169: the notices, from what the page holds', () => {
  it.each([
    ['days-closed', 'Wednesday 16 December is closed for the whole office.'],
    ['days-opened', 'Thursday 17 December is open.'],
    ['days-reopened', 'Wednesday 16 December is open.'],
    [
      'days-reopened-still',
      '2 visits on Wednesday 16 December still need a new time, because that time is still closed. Phone the patients.',
    ],
    [
      'days-reopened-still-one',
      '1 visit on Wednesday 16 December still needs a new time, because that time is still closed. Phone the patient.',
    ],
    ['days-reopened-office', 'Wednesday 16 December is still closed for the whole office.'],
    ['days-removed', 'Thursday 17 December is no longer open outside the weekly hours.'],
    [
      'days-has-visits',
      'A visit is booked on this day, so its hours cannot be changed and it cannot be removed. Use “Close this day” instead.',
    ],
  ])('%s', (id, words) => {
    expect(notice('en', id)).toBe(words)
  })

  it('names the run and the doctor of a closing, and the hours a day is still closed for', () => {
    const name = testConfig('sample').doctor.name
    expect(notice('en', 'days-closed-run')).toBe(
      `Saturday 26 December to Wednesday 30 December is closed for ${name.en}.`,
    )
    expect(notice('en', 'days-reopened-hours')).toBe(
      `Wednesday 16 December is still closed for ${name.en}, from 16:00 to 17:30.`,
    )
    expect(notice('fa', 'days-reopened-hours')).toBe(
      `چهارشنبه ۲۵ آذر هنوز برای ${name.fa}، از ساعت ۱۶:۰۰ تا ۱۷:۳۰ بسته است.`,
    )
  })

  it('says one thing only: the general word does not stand beside it', () => {
    for (const lang of LANGS)
      for (const id of ['days-closed', 'days-opened', 'days-reopened', 'days-removed'])
        expect(page(lang, id).match(/role="status"/g), `${lang}/${id}`).toHaveLength(1)
  })
})

describe('R33a: the closed days', () => {
  it('gives each working day of a run its own button, sent by the browser itself', () => {
    for (const lang of LANGS) {
      const html = page(lang, 'days')
      const { reopenDay, deleteOpening } = portalPaths.staff
      for (const id of [1, 2, 3, 4, 6, 8]) expect(posts(html)).toContain(reopenDay(lang, id))
      for (const id of [5, 7]) expect(posts(html)).not.toContain(reopenDay(lang, id))
      expect(posts(html)).toContain(deleteOpening(lang, 1))
      // a sending by script would lose the one-shot notice of the page it lands on
      expect(html).not.toContain('data-staff-action')
    }
    expect(text(page('en', 'days'))).toContain(
      'Saturday 26 December to Wednesday 30 December, the whole day',
    )
    expect(text(page('en', 'days'))).toContain('Open Monday 28 December')
  })
})

describe('DS-169: the forms', () => {
  const alert = (lang: CoreLang, id: string, field: string) =>
    text(new RegExp(`id="${field}-e"[^>]*(>[\\s\\S]*?</p>)`).exec(page(lang, id))?.[1] ?? '')
  const focused = (lang: CoreLang, id: string) =>
    [...page(lang, id).matchAll(/<(?:input|select)[^>]*data-focus="field"[^>]*>/g)].map(
      ([tag]) => / name="([^"]+)"/.exec(tag)?.[1],
    )

  it('asks what happens to the visits, with no answer chosen, only when there are visits', () => {
    for (const lang of LANGS) {
      const html = page(lang, 'close-day')
      const stands = [...html.matchAll(/<input[^>]*name="stand"[^>]*>/g)].map(([t]) => t)
      expect(stands).toHaveLength(2)
      expect(stands.join('')).not.toContain('checked')
      expect(html).toContain('href="tel:')
      expect(page(lang, 'close-day-free')).not.toContain('name="stand"')
    }
    expect(text(page('en', 'close-day'))).toContain(
      '2 visits are booked on this day. Closing the day does not cancel them.',
    )
    expect(text(page('en', 'close-day-run'))).toContain(
      '2 visits are booked on these days. Closing the days does not cancel them.',
    )
  })

  /** The values a select offers, the chosen one marked. */
  const offered = (html: string, name: string) => {
    const select = new RegExp(`<select[^>]*name="${name}"[\\s\\S]*?</select>`).exec(html)?.[0] ?? ''
    return {
      days: [...select.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]),
      chosen: /<option value="([^"]+)" selected/.exec(select)?.[1],
    }
  }

  it('1.27.8: the lists of days start today, in one run without a gap; before that, on the form’s day', () => {
    for (const lang of LANGS) {
      for (const [id, name, first, chosen, last] of [
        ['close-day', 'date', '2026-12-12', '2026-12-16', '2027-01-15'],
        ['close-day', 'to_date', '2026-12-12', '2026-12-16', '2027-03-18'],
        ['open-day', 'date', '2026-12-12', '2026-12-17', '2027-01-16'],
        ['close-day-later', 'date', '2026-12-12', '2027-07-17', '2027-08-16'],
        // a quarter after that day, and never past the twelve months staff may reach
        ['close-day-later', 'to_date', '2026-12-12', '2027-07-17', '2027-10-17'],
        ['close-day-no-today', 'date', '2026-12-16', '2026-12-16', '2027-01-15'],
        ['open-day-no-today', 'date', '2026-12-17', '2026-12-17', '2027-01-16'],
      ] as const) {
        const { days, chosen: now } = offered(page(lang, id), name)
        expect([days[0], now, days.at(-1)], `${id} ${name}`).toEqual([first, chosen, last])
        expect(days.length - 1).toBe((Date.parse(last) - Date.parse(first)) / 86_400_000)
      }
    }
  })

  it('1.27.8, Q22: sends which visits were listed, and asks again about a new list with the rest kept', () => {
    for (const lang of LANGS) {
      const shown = (id: string) =>
        /<input type="hidden" name="visits_shown" value="([^"]*)"/.exec(page(lang, id))?.[1]
      expect(shown('close-day')).toBe('1,2')
      expect(shown('close-day-added')).toBe('1,2,3')
      expect(shown('close-day-free')).toBeUndefined()
      const html = page(lang, 'close-day-added')
      expect(focused(lang, 'close-day-added')).toEqual(['stand'])
      expect(alert(lang, 'close-day-added', 'k-stand')).toContain(daysDict(lang).standNone)
      for (const [t] of html.matchAll(/<input[^>]*name="stand"[^>]*>/g))
        expect(t).not.toContain('checked')
      // the question is read with the number of visits it is now about
      expect(html).toMatch(/<fieldset[^>]*id="k-stand"[^>]*aria-describedby="k-inside k-stand-e"/)
      expect(html).toContain('id="k-inside"')
      // nothing typed is lost
      expect(offered(html, 'from').chosen).toBe('16:00')
      expect(offered(html, 'to').chosen).toBe('19:00')
      expect(html).toMatch(/<input[^>]*checked=""[^>]*value="hours"/)
      expect(html).toMatch(
        lang === 'fa' ? /name="note"[^>]*value="جلسه"/ : /name="note"[^>]*value="Meeting"/,
      )
    }
  })

  it.each([
    ['close-day-unanswered', 'k-stand', 'Say whether these visits will take place.', 'stand'],
    ['close-day-hours', 'k-to', 'The end time must be later than the start time.', 'to'],
    [
      'close-day-hours-run',
      'k-to_date',
      'Some hours can be closed on one day only. Set the last day to the first day.',
      'to_date',
    ],
    ['close-day-date', 'k-date', 'Choose a day from today to 12 months ahead.', 'date'],
    ['open-day-nobody', 'o-doctors', 'Choose at least one doctor.', 'doctors'],
  ])('%s: the sentence is by its field and focus goes there', (id, field, words, name) => {
    expect(alert('en', id, field)).toContain(words)
    for (const lang of LANGS) expect(focused(lang, id)).toEqual([name])
  })

  it('names the doctor who already works that day', () => {
    const { name } = testConfig('sample').doctor
    expect(alert('en', 'open-day-works', 'o-date')).toContain(
      `${name.en} already works on this day. You do not need to open it.`,
    )
  })

  it('keeps what was sent, a day outside the list and text that is no day included', () => {
    for (const lang of LANGS) {
      expect(page(lang, 'close-day-date')).toMatch(
        /<input[^>]*name="date"[^>]*value="1405\/13\/40"/,
      )
      expect(page(lang, 'close-day-run')).toContain('<option value="2026-12-30" selected="">')
      expect(page(lang, 'open-day-nobody')).toContain('<option value="10:05" selected="">')
    }
  })

  it('does not ask a doctor for whom', () => {
    for (const lang of LANGS)
      for (const [id, field] of [
        ['close-day-own', 'doctor'],
        ['open-day-own', 'doctors'],
      ] as const)
        expect(page(lang, id)).toMatch(new RegExp(`<input type="hidden" name="${field}" value="3"`))
  })

  it.each(['office-closed', 'closed', 'has-visits'])(
    'says the refusal %s with focus on it',
    (p) => {
      for (const lang of LANGS)
        expect(page(lang, `open-day-${p}`)).toMatch(/<div class="notice[^>]*role="alert"/)
    },
  )
})

it('standards 7: a page of these weighs at most 28 kB compressed', () => {
  for (const [id, html] of pages)
    expect(brotliCompressSync(html).length, id).toBeLessThanOrEqual(28_000)
})
