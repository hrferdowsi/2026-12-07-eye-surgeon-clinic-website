// (cr-11-T123; BA-148, BA-159, BA-161, MK-86, MK-87, MK-101, DS-190, DS-192) The pages the server
// draws while a service is off in the page's language or cannot be read, and a form sent after it went
// off: the message, the number, the hours, the second way only while it is on, the entries kept. The
// words are those of content/messages.md, "Online services switched off", tables A to D.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ALL_LANGS, paths, type BookingPageVM, type CoreLang, type Lang } from '@clinic/shared'
import { BODIES, PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { galleryStates, switches } from '../src/fixtures/states.js'
import { formatPhone, formatPhoneIntl, hoursLine } from '../src/format.js'
import { coreDict, dict } from '../src/i18n/index.js'
import { isCoreLang } from '../src/i18n/langs.js'
import { portalDict } from '../src/i18n/portal.js'
import { AbroadForm } from '../src/pages/abroad-form.js'
import { BookingPage } from '../src/pages/booking.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const config = testConfig('sample')
const CORE = ['fa', 'en'] as const
const WORDS = {
  off: {
    fa: 'فعلاً از اینجا نمی‌توانید آنلاین نوبت بگیرید. برای گرفتن نوبت با مطب تماس بگیرید.',
    en: 'You cannot book online here at the moment. To book a visit, call the office.',
    ar: 'لا \u064Aم\u0643ن\u0643 الحجز عبر الإنترنت من هنا حال\u064Aًا. لحجز موعد، اتصل بالع\u064Aادة.',
    tg: 'Ҳоло аз ин ҷо онлайн сабт шудан мумкин нест. Барои сабт ба кабинет занг занед.',
  },
  hours: {
    fa: 'روزها و ساعت‌های مطب:',
    en: 'Office hours:',
    ar: 'مواع\u064Aد الع\u064Aادة:',
    tg: 'Вақти кори кабинет:',
  },
  go: {
    fa: 'درخواست تماس',
    en: 'Request a call',
    ar: 'أرسل سؤال\u0643 إلى الع\u064Aادة',
    tg: 'Саволи худро ба кабинет фиристед',
  },
  existing: {
    fa: 'نوبت دارید؟ آن را در «پیگیری نوبت» ببینید یا لغو کنید.',
    en: 'Already have a booking? See it or cancel it in "Check a booking".',
    ar: 'لد\u064A\u0643 حجز؟ اطّلع عل\u064Aه أو ألغِه ف\u064A «متابعة الحجز».',
    tg: 'Аллакай сабт шудаед? Онро дар «Санҷиши сабт» бинед ё бекор кунед.',
  },
  booking: {
    fa: 'این نوبت ثبت نشد، چون فعلاً از اینجا نمی‌توانید آنلاین نوبت بگیرید. برای گرفتن نوبت با مطب تماس بگیرید:',
    en: 'This visit was not booked, because you cannot book online here at the moment. To book, call the office:',
    ar: 'لم \u064Aُحجز هذا الموعد، لأنه لا \u064Aم\u0643ن\u0643 الحجز عبر الإنترنت من هنا حال\u064Aًا. للحجز اتصل بالع\u064Aادة:',
    tg: 'Ин қабул сабт нашуд, зеро ҳоло аз ин ҷо онлайн сабт шудан мумкин нест. Барои сабт ба кабинет занг занед:',
  },
  abroad: {
    fa: 'پرسش شما فرستاده نشد، چون فعلاً نمی‌توانید از این صفحه پرسش بفرستید. با مطب تماس بگیرید:',
    en: 'Your question was not sent, because you cannot send one from this page at the moment. Call the office:',
    ar: 'لم \u064Aُرسل سؤال\u0643، لأن إرسال الأسئلة من هذه الصفحة غ\u064Aر متاح حال\u064Aًا. اتصل بالع\u064Aادة:',
    tg: 'Саволи шумо фиристода нашуд, зеро ҳоло аз ин саҳифа савол фиристодан мумкин нест. Ба кабинет занг занед:',
  },
  /** (cr-11-sit6-functional-3-01) Under the abroad refusal, in the same message. */
  had: {
    fa: 'اگر پیش‌تر برای همین پرسش کد پیگیری گرفته‌اید، پرسش به مطب رسیده است.',
    en: 'If you have already been given a reference for this question, the office has it.',
    ar: 'إذا ظهر ل\u0643 من قبل رقم لهذا السؤال، فقد وصل سؤال\u0643 إلى الع\u064Aادة.',
    tg: 'Агар барои ҳамин савол аллакай рақам гирифта бошед, саволи шумо ба кабинет расидааст.',
  },
  cant: {
    fa: 'وقت مناسبی پیدا نکردید؟ با مطب تماس بگیرید.',
    en: "Can't find a time that suits you? Call the office.",
    ar: 'لم تجد وقتًا \u064Aناسب\u0643؟ اتصل بالع\u064Aادة.',
    tg: 'Вақти мувофиқ наёфтед? Ба кабинет занг занед.',
  },
  end: {
    fa: ' می‌توانید نوبت بگیرید. برای پس از آن، با مطب تماس بگیرید.',
    en: '. For a later date, call the office.',
    ar: '. لموعد بعده، اتصل بالع\u064Aادة.',
    tg: ' сабт шудан мумкин аст. Барои санаи баъдтар ба кабинет занг занед.',
  },
} as const satisfies Record<string, Record<Lang, string>>
const CALLS = {
  orBook: {
    fa: 'فعلاً از اینجا نمی‌توانید درخواست تماس بفرستید. با مطب تماس بگیرید یا آنلاین نوبت بگیرید.',
    en: 'You cannot request a call here at the moment. Call the office, or book online.',
  },
  only: {
    fa: 'فعلاً از اینجا نمی‌توانید درخواست تماس بفرستید. با مطب تماس بگیرید.',
    en: 'You cannot request a call here at the moment. Call the office.',
  },
  refused: {
    fa: 'درخواست شما فرستاده نشد، چون فعلاً از اینجا نمی‌توانید درخواست تماس بفرستید. با مطب تماس بگیرید:',
    en: 'Your request was not sent, because you cannot request a call here at the moment. Call the office:',
  },
  optometrist: {
    fa: 'فعلاً زمان خالی برای بینایی‌سنج نیست. با مطب تماس بگیرید.',
    en: 'The optometrist has no free time at the moment. Call the office.',
  },
  pointer: {
    fa: 'خارج از ایران زندگی می‌کنید؟ صفحهٔ بیماران خارج از ایران را ببینید.',
    en: 'Living outside Iran? See the page for patients from abroad.',
  },
} as const

let renderer: ReturnType<typeof createRenderer>
let outDir: string
beforeAll(async () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-off-forms-'))
  outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    states: false,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [],
  })
  renderer = createRenderer(outDir)
})

const draw = (id: string, lang: Lang) => {
  const state = galleryStates(config).find((s) => s.id === id)
  if (state === undefined) throw new Error(id)
  const html = state.render(renderer, lang)
  return html.slice(html.indexOf('<main'), html.indexOf('</main>'))
}
const text = (html: string) =>
  html
    .replace(/<template[\s\S]*?<\/template>/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
const phone = (lang: Lang) => formatPhone(config.office.phone, lang)
const secondHref = (lang: Lang) =>
  isCoreLang(lang) ? paths.request(lang) : `${paths.abroad(lang)}#h-form`
const between = (html: string, from: string, to: string) => {
  const at = html.indexOf(from)
  return at < 0 ? '' : html.slice(at, html.indexOf(to, at))
}
/** The message, the number as a call link, the hours, in this order. */
function closedBlock(html: string, lang: Lang, sentence: string) {
  const order = [
    '<p class="notice" role="status">',
    `<span>${sentence}</span>`,
    `<a class="closed__tel" href="tel:${config.office.phone}">`,
    `<bdi dir="ltr">${phone(lang)}</bdi></a>`,
    `<p>${WORDS.hours[lang]} ${hoursLine(config, lang)}</p>`,
  ].map((w) => html.indexOf(w))
  expect(
    order.every((i) => i > 0),
    `${sentence} ${String(order)}`,
  ).toBe(true)
  expect([...order].sort((a, b) => a - b)).toEqual(order)
}
/** Every named value of a body is on the page: typed, ticked, chosen or carried. */
function keeps(html: string, values: Readonly<Record<string, string | readonly string[]>>) {
  for (const [name, value] of Object.entries(values)) {
    if (['form_token', 'company_site', 'name', 'calendar'].includes(name)) continue
    for (const v of typeof value === 'string' ? [value] : value) {
      if (v === '') continue
      const tags = [...html.matchAll(new RegExp(`<input[^>]*name="${name}"[^>]*>`, 'g'))].map(
        (m) => m[0],
      )
      const kept =
        tags.some(
          (tag) =>
            tag.includes(`value="${v}"`) &&
            (!/type="(radio|checkbox)"/.test(tag) || tag.includes('checked')),
        ) ||
        new RegExp(`<textarea[^>]*name="${name}"[^>]*>${v}</textarea>`).test(html) ||
        between(html, `name="${name}"`, '</select>').includes(`value="${v}" selected`) ||
        new RegExp(`<option[^>]*value="${v}"[^>]*selected`).test(
          between(html, `name="${name}"`, '</select>'),
        )
      expect(kept, `${name}=${v}`).toBe(true)
    }
  }
}
function refusal(html: string, region: string, sentence: string, number: string) {
  expect(html).toMatch(new RegExp(`<form[^>]*data-form-region="${region}"[^>]*data-closed=""`))
  const form = between(html, '<form', '</form>')
  const box = between(form, '<div class="notice notice--warn', '</div>')
  expect(box).toContain('role="alert"')
  expect(box).toContain('data-focus="problem"')
  expect(box).toMatch(/tabindex="-1"/i)
  expect(box).toMatch(/autofocus=""/i)
  expect(text(box)).toContain(`${sentence} ${number}`)
  expect(box).toContain(`href="tel:${config.office.phone}"`)
  expect(form).not.toMatch(/<button|type="submit"/)
  expect(form).not.toContain('notice--danger')
  return form
}
/** What none of these pages may say. */
const never = (lang: Lang) => [
  dict(lang).forms.booking.noneFreeFirst,
  dict(lang).forms.booking.noneFree,
  dict(lang).forms.errorPage.faultLead,
  dict(lang).forms.notice.failed,
]

for (const lang of ALL_LANGS)
  describe(`${lang}: the booking page`, () => {
    it('booking off: the message, the number, the hours, the second action, the way to a booking', () => {
      const html = draw('booking-off', lang)
      expect(html).toContain(`<h1 id="booking-h">${dict(lang).forms.booking.heading}</h1>`)
      closedBlock(html, lang, WORDS.off[lang])
      expect(html).toContain(
        `<a class="btn btn--line" href="${secondHref(lang)}">${WORDS.go[lang]}</a>`,
      )
      expect(text(html)).toContain(WORDS.existing[lang])
      expect(html).toContain(`<a href="${paths.check(lang)}">`)
      expect(html).not.toMatch(/<(form|input|button|ol)\b/)
      for (const words of never(lang)) expect(text(html)).not.toContain(words)
    })
    it('the second action off too, or nothing readable: the number and the hours only', () => {
      for (const id of ['booking-off-second', 'booking-unreadable']) {
        const html = draw(id, lang)
        closedBlock(html, lang, WORDS.off[lang])
        expect(html, id).not.toContain('class="btn')
        expect(html, id).not.toContain(secondHref(lang))
        if (!isCoreLang(lang)) expect(html, id).toContain(config.office.languages_line[lang])
        for (const words of never(lang)) expect(text(html), id).not.toContain(words)
      }
      if (!isCoreLang(lang))
        expect(draw('booking-off', lang)).not.toContain(config.office.languages_line[lang])
    })
    it('BA-159: a refused booking keeps every entry under a warning that takes the focus', () => {
      const html = draw('booking-refused', lang)
      const form = refusal(html, 'booking', WORDS.booking[lang], phone(lang))
      const typed = { ...BODIES.booking, slot: '' }
      keeps(form, { ...typed, first: 'مریم', last: 'نمونه' })
      expect(form).toMatch(/<input type="hidden" name="slot" value="2026-[^"]+"/)
      expect(text(form)).toContain(dict(lang).forms.booking.yourTime)
      expect(form).not.toMatch(/id="time"|data-week|href="#time"/)
      expect(text(html)).not.toContain(WORDS.off[lang])
    })
    it('a booking sent while the list cannot be read: the same warning and entries, no word of a fault', () => {
      const html = renderer.booking(
        {
          mode: 'request_first',
          requestFirstCause: 'none_free',
          nextFree: null,
          weeks: [],
          booking: {
            token: 'x',
            values: { first: 'Sample', last: 'Parent', note: 'Typed before' },
            errors: [],
            problem: null,
            nearest: [],
            earlierViewKey: null,
          },
          request: { token: '', values: {}, errors: [], problem: null },
          switches: switches(lang, '?'),
        },
        lang,
      )
      const form = refusal(html, 'booking', WORDS.booking[lang], phone(lang))
      keeps(form, { first: 'Sample', last: 'Parent', note: 'Typed before' })
      expect(text(form)).not.toContain(dict(lang).forms.booking.yourTime)
      for (const words of never(lang)) expect(text(html)).not.toContain(words)
    })
    it('booking on, the second action off: under the times and at the end of the calendar only the call', () => {
      const html = draw('booking-second-off', lang)
      expect(text(between(html, '<div class="or"', '</div>'))).toContain(WORDS.cant[lang])
      expect(text(between(html, '<p class="weeks__end">', '</p>')).endsWith(WORDS.end[lang])).toBe(
        true,
      )
      expect(html).not.toContain(secondHref(lang))
      expect(html).toContain('id="time"')
      // With it on, the same places name it.
      const on = draw('booking', lang)
      expect(on).toContain(secondHref(lang))
      expect(text(between(on, '<p class="weeks__end">', '</p>'))).not.toContain(WORDS.end[lang])
    })
    it('no free time and the daily ceiling with the second action off: the call', () => {
      const none = draw('no-free-time-second-off', lang)
      expect(text(none)).toContain(
        `${dict(lang).forms.booking.noneFreeFirst} ${dict(lang).cant.callOnly}`,
      )
      const paused = draw('paused-second-off', lang)
      // R26a: the ceiling keeps its own line, but for the two languages where it asks for a number.
      expect(text(paused)).toContain(
        isCoreLang(lang) ? WORDS.off[lang] : config.booking.paused_line[lang],
      )
      if (isCoreLang(lang)) expect(text(paused)).not.toContain(config.booking.paused_line[lang])
      expect(text(draw('paused', lang))).toContain(config.booking.paused_line[lang])
      for (const html of [none, paused]) expect(html).not.toContain(secondHref(lang))
    })
    it('BA-159: a refused question keeps its entries; the number is in international form', () => {
      const intl = formatPhoneIntl(config.office.phone, lang)
      const form = refusal(draw('abroad-refused', lang), 'abroad', WORDS.abroad[lang], intl)
      keeps(form, {
        ...BODIES.abroad,
        first: 'Sample',
        last: 'Parent',
        tel_cc: '968',
        tel: '9000 0011',
      })
      // The check can fail: something that was not typed is not found.
      expect(() => {
        keeps(form, { first: 'Nobody' })
      }).toThrow(/first=Nobody/)
      expect(form).toContain(`<h2 id="h-form" tabindex="-1">${dict(lang).abroadOff.heading}</h2>`)
      expect(text(form)).not.toContain(dict(lang).forms.abroad.lead)
    })
    it('a question sent while the list cannot be read: the same, from the page’s switches', () => {
      const html = renderToStaticMarkup(
        createElement(AbroadForm, {
          ctx: {
            config,
            lang,
            areas: [],
            articles: [],
            images: new Map(),
            switches: switches(lang, '?'),
          },
          form: { token: 'x', values: { note: 'Typed before' }, errors: [], problem: null },
        }),
      )
      const intl = formatPhoneIntl(config.office.phone, lang)
      keeps(refusal(html, 'abroad', WORDS.abroad[lang], intl), { note: 'Typed before' })
    })
    it('bug cr-11-sit6-functional-3-01, MK: the refusal adds what a reference given before means, once and in the same message', () => {
      const box = between(draw('abroad-refused', lang), '<div class="notice notice--warn', '</div>')
      expect(box.endsWith(`</p><p>${WORDS.had[lang]}</p>`)).toBe(true)
      expect(text(draw('abroad-refused', lang)).split(WORDS.had[lang])).toHaveLength(2)
      expect(text(draw('booking-refused', lang))).not.toContain(WORDS.had[lang])
    })
    it('cr-11-T160: the footer of a drawn page names the form only while it is there', () => {
      const footer = (off: string | null) => {
        const html = renderer.requestForm(
          {
            kind: 'abroad',
            form: { token: 'x', values: {}, errors: [], problem: null },
            ...(off === null ? {} : { switches: switches(lang, off) }),
          },
          lang,
        )
        return text(between(html, '<li class="foot__out">', '</li>'))
      }
      const named = dict(lang).footer.outside.link
      expect(footer('')).toContain(named)
      expect(footer(null)).toContain(named)
      for (const off of ['a', '?']) {
        expect(footer(off), off).not.toContain(named)
        expect(footer(off), off).toContain(dict(lang).home.abroadButton)
      }
    })
    it('BA-161: the error pages are the same in every state, and their footer has no line about patients abroad', () => {
      const footerOf = (html: string) => between(html, '<footer', '</footer>')
      for (const [file, status] of [
        ['404.html', 404],
        ['500.html', 500],
      ] as const) {
        const built = readFileSync(join(outDir, 'public', lang === 'fa' ? '' : lang, file), 'utf8')
        const states = ['', 'a', 'b', 'c', '?'].map((off) =>
          renderer.error({ status, switches: switches(lang, off) }, lang),
        )
        for (const html of states) expect(html).toBe(built)
        const footer = footerOf(built)
        expect(footer).not.toContain('foot__out')
        expect(footer).not.toContain(paths.abroad(lang))
        expect(footer).toContain(config.office.address[lang])
        expect(footer).toContain('href="tel:')
      }
      // The check can fail: another page of the same language has the line.
      const form = { token: 'x', values: {}, errors: [], problem: null }
      expect(footerOf(renderer.requestForm({ kind: 'abroad', form }, lang))).toContain('foot__out')
    })
    it('cr-11-T160: a question answered with 503 keeps the entries and has no send button', () => {
      const html = renderer.requestForm(
        {
          kind: 'abroad',
          form: { token: 'x', values: { note: 'Typed before' }, errors: [], problem: null },
          switches: switches(lang, '?'),
        },
        lang,
      )
      const intl = formatPhoneIntl(config.office.phone, lang)
      keeps(refusal(html, 'abroad', WORDS.abroad[lang], intl), { note: 'Typed before' })
    })
    it('after a cancelled visit the button offers no time while booking is off', () => {
      const off = draw('check-cancelled-booking-off', lang)
      expect(off).toContain(`<a class="btn" href="${paths.booking(lang)}">${dict(lang).book}</a>`)
      expect(draw('check-cancelled', lang)).toContain(dict(lang).forms.check.bookAgain)
    })
  })

for (const lang of CORE)
  describe(`${lang}: "Request a call", the optometrist, sign-in`, () => {
    const t = coreDict(lang)
    const book = `<a class="btn" href="${paths.booking(lang)}">`
    it('call requests off: the message, the number, the hours, "Book a visit" only while booking is on', () => {
      const off = draw('request-off', lang)
      expect(off).toContain(`<h1 id="request-h">${t.forms.request.heading}</h1>`)
      closedBlock(off, lang, CALLS.orBook[lang])
      expect(off).toContain(book)
      for (const id of ['request-off-booking', 'request-unreadable']) {
        const both = draw(id, lang)
        closedBlock(both, lang, CALLS.only[lang])
        expect(both, id).not.toContain('class="btn')
      }
      for (const id of ['request-off', 'request-off-booking', 'request-unreadable']) {
        const html = draw(id, lang)
        expect(html, id).not.toMatch(/<(form|input|button)\b/)
        expect(text(html), id).not.toContain(t.forms.request.lead)
        for (const words of never(lang)) expect(text(html), id).not.toContain(words)
      }
    })
    it('BA-159: a refused request keeps every entry', () => {
      const form = refusal(
        draw('request-refused', lang),
        'request',
        CALLS.refused[lang],
        phone(lang),
      )
      keeps(form, { ...BODIES.request, first: 'مریم', last: 'نمونه' })
    })
    it('while booking and the abroad form are off, the ways under the heading follow', () => {
      const html = draw('request-others-off', lang)
      const ways = between(html, '<p class="ways">', '</p>')
      expect(text(ways)).toBe(CALLS.pointer[lang])
      expect(ways).toContain(`href="${paths.abroad(lang)}"`)
      expect(ways).not.toContain(paths.booking(lang))
      expect(html).toContain('type="submit"')
      expect(text(between(draw('request', lang), '<p class="ways">', '</p>'))).toBe(
        [...t.forms.request.book, ...t.forms.request.abroad].join(' '),
      )
    })
    it('the optometrist with no free time, and the routine page with booking off', () => {
      const none = draw('booking-routine-none-second-off', lang)
      expect(text(none)).toContain(CALLS.optometrist[lang])
      expect(none).not.toContain(paths.request(lang))
      expect(text(draw('booking-routine-none', lang))).toContain(t.cant.optometrist)
      const off = draw('booking-routine-off', lang)
      closedBlock(off, lang, WORDS.off[lang])
      expect(text(off)).not.toContain(CALLS.optometrist[lang])
    })
    it('a child under the age: the request link only while requests are on', () => {
      const page = (off: string) => {
        const vm: BookingPageVM = {
          mode: 'times',
          requestFirstCause: null,
          nextFree: null,
          weeks: [],
          booking: {
            token: 'x',
            values: { age: '4', child: 'yes' },
            errors: [],
            problem: 'under_age',
            nearest: [],
            earlierViewKey: null,
          },
          request: { token: '', values: {}, errors: [], problem: null },
          switches: switches(lang, off),
        }
        return renderToStaticMarkup(
          createElement(BookingPage, {
            ctx: {
              config: testConfig('minimumAge7'),
              lang,
              areas: [],
              articles: [],
              images: new Map(),
            },
            vm,
          }),
        )
      }
      const field = (html: string) =>
        html.slice(html.indexOf('data-age=""'), html.indexOf('name="reason"'))
      expect(field(page(''))).toContain(paths.request(lang))
      expect(field(page('c'))).not.toContain(paths.request(lang))
      expect(field(page('c'))).toContain('href="tel:')
    })
    it('BA-161: the confirmation of a request offers a time only while booking is on', () => {
      expect(draw('request-done', lang)).toContain(`href="${paths.booking(lang)}"`)
      expect(draw('request-done-booking-off', lang)).not.toContain(`href="${paths.booking(lang)}"`)
    })
    it('BA-148: sign-in says that a visit can be booked only while the public booking is on', () => {
      const a = portalDict(lang).account
      const page = (off: string) =>
        renderer.account.signIn({
          lang: lang satisfies CoreLang,
          testNotice: false,
          problem: null,
          user: '',
          switches: switches(lang, off),
        })
      expect(page('')).toContain(a.helpText)
      for (const off of ['b', '?']) {
        const help = between(page(off), '<section class="helpbox"', '</section>')
        expect(text(help)).toContain(`${WORDS.off[lang].slice(0, -1)}: ${phone(lang)}`)
        expect(help).not.toContain(a.helpText)
        expect(help).not.toContain(`href="${paths.booking(lang)}"`)
      }
    })
  })
