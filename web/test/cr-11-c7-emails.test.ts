// (cr-11-T68, cr-11-T70; R104, R105, DS-129, DS-130, BA-114, BA-115) The record's two emails, and the
// email typed on the new-record form beside the similar records. The words are MK-70's.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-emails-'))
const LANGS: CoreLang[] = ['fa', 'en']
const pages = new Map<string, string>()
beforeAll(async () => {
  const outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    states: false,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
  const renderer = createRenderer(outDir)
  for (const lang of LANGS)
    for (const s of portalStaffStates(testConfig('sample'), lang))
      if (/^(record-|link)/.test(s.id)) pages.set(`${lang}/${s.id}`, s.render(renderer))
}, 300_000)

const main = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html.slice(html.indexOf('<main'), html.indexOf('</main>'))
}
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
/** The rows of the details list whose term names an email. */
const rows = (html: string) =>
  [...html.matchAll(/<dt>([^<]*)<\/dt><dd[^>]*>(.*?)<\/dd>/gs)]
    .filter((m) => /ایمیل|email/i.test(m[1] ?? ''))
    .map((m) => ({ term: m[1], html: m[2] ?? '', text: text(m[2] ?? '') }))

const W = {
  fa: {
    one: 'ایمیل',
    two: ['ایمیل پرونده', 'ایمیل حساب'],
    unset: 'ثبت نشده',
    both: 'استفاده از این برای هر دو',
    differ:
      'دو ایمیل متفاوت ثبت شده است. از بیمار بپرسید کدام را به کار می‌برد و همان را انتخاب کنید. تا آن وقت، ورود با ایمیل حساب یا شمارهٔ پرونده است.',
    changed: 'این ایمیل در این فاصله تغییر کرده است. صفحه را تازه کنید و دوباره بررسی کنید.',
    inUse: 'حساب دیگری این ایمیل را دارد؛ برای همین نمی‌توان آن را برای این حساب ثبت کرد.',
    has: 'این ایمیل از قبل در این پرونده ثبت شده است.',
    none: 'ایمیل: ثبت نشده',
    mail: 'ایمیل:',
    add: 'باز کردن پرونده و افزودن ایمیل',
  },
  en: {
    one: 'Email',
    two: ['Record email', 'Account email'],
    unset: 'Not recorded',
    both: 'Use this for both',
    differ:
      'Two different emails are recorded. Ask the patient which one they use, then choose it. Until then, they sign in with the account email or their patient number.',
    changed:
      'This email has changed since you opened the page. Refresh the page and check it again.',
    inUse: 'Another account already uses this email, so it cannot be used for this account.',
    has: 'This record already has this email.',
    none: 'Email: not recorded',
    mail: 'Email:',
    add: 'Open the record and add the email',
  },
} as const
const [RECORD, ACCOUNT] = ['maryam.record@example.com', 'maryam.account@example.com']

describe.each(LANGS)('cr-11-T68, DS-129: the record’s emails (%s)', (lang) => {
  const w = W[lang]
  it('two that differ: two rows, each with its button tied to its address, the note at the account', () => {
    const [record, account, ...more] = rows(main(lang, 'record-emails-settle'))
    expect(more).toEqual([])
    expect([record?.term, account?.term]).toEqual(w.two)
    expect(record?.text).toBe(`${RECORD} ${w.both}`)
    expect(account?.text).toBe(`${ACCOUNT} ${w.both} ${w.differ}`)
    for (const [row, address] of [
      [record, RECORD],
      [account, ACCOUNT],
    ] as const) {
      const id = /aria-describedby="([^"]+)"/.exec(row?.html ?? '')?.[1] ?? 'none'
      expect(row?.html).toContain(`<bdi dir="ltr" id="${id}">${address}</bdi>`)
      expect(row?.html).toContain(
        `action="${portalPaths.staff.recordEmail(lang, 11)}#done" method="post"`,
      )
      expect(row?.html).toContain('<input type="hidden" name="op" value="both"/>')
      expect(row?.html).toContain(`<input type="hidden" name="email" value="${address}"/>`)
      expect(row?.html).toContain('name="csrf"')
    }
  })
  it('one of the two: both rows, the button on the one with an address, and no note', () => {
    const [record, account] = rows(main(lang, 'record-details-account-email'))
    expect(record?.text).toBe(w.unset)
    expect(account?.text).toBe(`${ACCOUNT} ${w.both}`)
  })
  it('the same in both, or neither: one row and no button', () => {
    const same = rows(main(lang, 'record-emails-same'))
    expect(same.map((r) => [r.term, r.text])).toEqual([[w.one, RECORD]])
    const none = rows(main(lang, 'record-details-postal'))
    expect(none.map((r) => [r.term, r.text])).toEqual([[w.one, w.unset]])
  })
  it('another account’s address stands without a button and with the reason', () => {
    const [record, account] = rows(main(lang, 'record-emails-taken'))
    expect(record?.text).toBe(`${RECORD} ${w.inUse}`)
    expect(record?.html).not.toContain('<button')
    expect(account?.text).toContain(w.both)
  })
  it('a doctor sees the two lines and no button', () => {
    const two = rows(main(lang, 'record-details-two-emails'))
    expect(two.map((r) => r.text)).toEqual([RECORD, ACCOUNT])
  })
  it('each refusal stands once, at the email, with its own words; the correction form stays closed', () => {
    for (const [id, words] of [
      ['record-emails-refused-email-changed', w.changed],
      ['record-emails-refused-email-in-use', w.inUse],
      ['record-emails-refused-has-email', w.has],
    ] as const) {
      const html = main(lang, id)
      expect(text(html).split(words), id).toHaveLength(2)
      const at = rows(html).find((r) => r.text.includes(words))
      expect(at?.html, id).toMatch(/<p class="error kv__note" role="alert"/)
      expect(html, id).toMatch(/<details class="more rec-edit">/)
    }
  })
})

describe.each(LANGS)(
  'cr-11-T70, DS-130, BA-115: the similar records and the typed email (%s)',
  (lang) => {
    const w = W[lang]
    const items = (id: string) =>
      [...main(lang, id).matchAll(/<li\b[^>]*>(.*?)<\/li>/gs)].map((m) => m[1] ?? '')
    it('the line above names the email after the phone, and each record its own or that it has none', () => {
      const html = main(lang, 'record-similar')
      const line = text(/<p class="creating">.*?<\/p>/s.exec(html)?.[0] ?? '')
      expect(line).toMatch(/\+98 912 000 0011 · maryam\.sample@example\.com$/)
      const [without = '', other = ''] = items('record-similar').map(text)
      expect(without).toContain(w.none)
      expect(other).toContain(`${w.mail} sample.other@example.com`)
    })
    it('only the record without one has the second button, outlined, after the plain way in', () => {
      const [without = '', other = ''] = items('record-similar')
      expect(without).toContain(`action="${portalPaths.staff.recordEmail(lang, 11)}"`)
      expect(without).toContain('<input type="hidden" name="op" value="add"/>')
      expect(without).toContain(
        '<input type="hidden" name="email" value="maryam.sample@example.com"/>',
      )
      expect(without).toMatch(
        new RegExp(`<button class="btn btn--line btn--s"[^>]*>${w.add}</button>`),
      )
      const plain = without.indexOf(`href="${portalPaths.staff.patient(lang, 11)}"`)
      expect(plain).toBeGreaterThan(without.indexOf('row__meta'))
      expect(plain).toBeLessThan(without.indexOf(w.add))
      expect(other).toContain(`href="${portalPaths.staff.patient(lang, 16)}"`)
      expect(other).not.toContain(w.add)
    })
    it('from check-in it links the booking with the email; an archived record has no button', () => {
      const [open = '', archived = ''] = items('record-similar-desk')
      expect(open).toMatch(/action="[^"]*\/staff\/bookings\/\d+\/link\/"/)
      expect(open).toContain('<input type="hidden" name="patient" value="11"/>')
      expect(open).toContain(
        '<input type="hidden" name="email" value="maryam.sample@example.com"/>',
      )
      expect(open).not.toContain('name="op"')
      // (cr-11-T129, 1.27.8) The button says what the press does: check in on the day, else link.
      const v = (lang === 'fa' ? staffFa : staffEn).record
      expect(text(open)).toContain(v.checkInAndAdd)
      expect(text(open)).not.toContain(w.add)
      const [before = ''] = items('record-similar-desk-before')
      expect(text(before)).toContain(v.linkAndAdd)
      expect(text(before)).not.toContain(v.checkInAndAdd)
      expect(text(archived)).toContain(w.none)
      expect(archived).not.toContain('<form')
    })
    it('the link page says each record’s email', () => {
      const [first = '', second = ''] = items('link').map(text)
      expect(first).toContain(`${w.mail} ${RECORD}`)
      expect(second).toContain(w.none)
    })
  },
)
