// (cr-11-T55; DS-111 as amended by B-7, R103, BA-104, BA-130, MK-66) The page that deletes a
// patient's information, the erase request on the admin's list, the locked records, and the words
// of the history's `asked_by=` and `place=`.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared/core'
import { PATIENT_NUMBERS, PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { eraseDict } from '../src/i18n/admin-erase.js'
import { admin2Dict } from '../src/i18n/admin-2.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-erase-'))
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
  const r = createRenderer(outDir)
  for (const lang of LANGS)
    for (const s of portalStaffStates(testConfig('sample'), lang))
      if (/^admin-(erase|sealed|requests|audit)/.test(s.id) || s.id.includes('record'))
        pages.set(`${lang}/${s.id}`, s.render(r))
})

const main = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return /<main[\s\S]*<\/main>/.exec(html)?.[0] ?? ''
}
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
const box = (html: string, id: string) =>
  text(new RegExp(`<section[^>]*aria-labelledby="${id}"[\\s\\S]*?</section>`).exec(html)?.[0] ?? '')
const forms = (html: string) => html.match(/<form[\s\S]*?<\/form>/g) ?? []

describe('cr-11-T55, DS-111: deleting a patient’s information', () => {
  it('MK-66: the heading, the two lists, the tick, the field, the buttons and the last line', () => {
    const said: Record<CoreLang, string[]> = {
      fa: [
        'پاک می‌شود',
        'قفل می‌شود و فقط مدیر آن را باز می‌کند',
        'هویت درخواست‌کننده را بررسی کرده‌ام.',
        'برای تأیید، شمارهٔ پرونده را بنویسید.',
        'این کار برگشت ندارد.',
        'پاک کردن برای همیشه',
        'انصراف',
      ],
      en: [
        'Will be deleted',
        'Will be locked; only the admin can open it',
        'I have checked who is asking.',
        'To confirm, enter the patient number.',
        'This cannot be undone.',
        'Delete for good',
        'Cancel',
      ],
    }
    for (const lang of LANGS) {
      const m = main(lang, 'admin-erase')
      for (const words of said[lang]) expect(text(m), words).toContain(words)
      expect(text(/<h1>[\s\S]*?<\/h1>/.exec(m)?.[0] ?? '')).toMatch(
        lang === 'fa' ? /^پاک کردن اطلاعات .+؟$/ : /^Delete the information of .+\?$/,
      )
      expect(m.match(/btn--danger/g)).toHaveLength(1)
      // no name of a patient in the tab, and the page is not one to index
      expect(pages.get(`${lang}/admin-erase`)).toContain(`<title>${eraseDict(lang).title}`)
    }
  })
  it('B-7: a login that keeps another record loses its link and stays; the last line says no more', () => {
    for (const lang of LANGS) {
      const w = eraseDict(lang)
      const m = main(lang, 'admin-erase')
      expect(box(m, 'er-g')).toContain(w.link.after)
      expect(box(m, 'er-g')).not.toContain(w.login.after)
      expect(box(m, 'er-k')).toContain(w.opens.one.after)
      expect(text(m)).toContain(`${w.undo} ${w.tell}`)
      expect(text(m)).not.toContain(w.tellGone)
      // the drawn lines, a thing once: insurer and its number are one insurance
      expect(box(m, 'er-g').split(w.fields.insurer ?? 'none')).toHaveLength(2)
      expect(box(m, 'er-k')).toContain(lang === 'fa' ? '۳ ویزیت گذشته' : '3 past visits')
      expect(box(m, 'er-k')).toContain(w.always)
    }
  })
  it('B-7: a login with this record alone goes with its sessions, and the page says how it answers then', () => {
    for (const lang of LANGS) {
      const w = eraseDict(lang)
      const all = main(lang, 'admin-erase-all')
      expect(box(all, 'er-g')).toContain(w.login.after)
      expect(box(all, 'er-s')).not.toContain(w.loginStays + ' ')
      expect(text(all)).toContain(w.tellGone)
      expect(text(all)).not.toContain(w.locked)
      expect(text(all)).not.toContain(w.medicalStays)
      // two logins, one of each kind
      const two = main(lang, 'admin-erase-logins')
      expect(box(two, 'er-g')).toContain(w.login.after)
      expect(box(two, 'er-g')).toContain(w.link.after)
      expect(box(two, 'er-k')).toContain(w.loginOther)
      expect(box(two, 'er-k')).not.toContain('mother@example.com')
    }
  })
  it('R103: the form sends the way, the tick, the number, the request and the ticked rows', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'admin-erase')
      const f = forms(m)[0] ?? ''
      expect(f).toContain(`action="${portalPaths.admin.erase(lang, 11)}#done"`)
      expect(f).toContain('name="request" value="51"')
      // the patient's own request on the site: the way is known
      expect(f).toMatch(/<input type="radio"[^>]*checked=""[^>]*value="portal"/)
      expect(f).toMatch(/<input type="checkbox"[^>]*name="checked"[^>]*value="yes"/)
      expect(f).not.toMatch(/<input type="checkbox"[^>]*checked=""/)
      // an assistant's request: how the patient asked is not guessed
      const office = forms(main(lang, 'admin-erase-logins'))[0] ?? ''
      expect(office).not.toMatch(/<input type="radio"[^>]*checked=""/)
      expect(office).toContain('name="also" value="booking:81"')
      expect(forms(main(lang, 'admin-erase-all'))[0]).not.toContain('name="request"')
    }
  })
  it('a refusal says each problem beside its control and keeps the ticked rows', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'admin-erase-refused')
      for (const field of ['asked_by', 'checked', 'patient_no']) {
        expect(m).toContain(`href="#er-${field}"`)
        expect(m).toContain(` id="er-${field}"`)
        expect(m).toContain(` id="er-${field}-e"`)
      }
      expect(m).toContain('value="1234567"')
      expect(m).toMatch(/<input type="checkbox"[^>]*checked=""[^>]*value="request:12"/)
      expect(m).not.toMatch(/<input type="checkbox"[^>]*checked=""[^>]*value="booking:81"/)
    }
  })
  it('409: deleted meanwhile: one sentence with the number, nothing to press, no empty name', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'admin-erase-already')
      expect(m).not.toContain('<form')
      expect(m).toContain('role="alert"')
      expect(text(m)).toContain(eraseDict(lang).title)
      expect(text(m)).not.toMatch(/ (؟|\?)/)
    }
  })
})

describe('cr-11-T55, contract 1.27.8: an erase request has no "done"', () => {
  it('the patient’s and the office’s: the way to the page and "not done" only', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang).requests
      const m = main(lang, 'admin-requests-erase')
      const decide = forms(m).filter((f) => f.includes('name="reply"'))
      expect(decide).toHaveLength(2)
      for (const f of decide) {
        expect(f).not.toContain('value="done"')
        expect(f).toContain('value="declined"')
        expect(f).toContain(`href="${portalPaths.admin.erase(lang, 11)}"`)
        expect(f).not.toContain(w.toRecord)
      }
      expect(text(m)).toContain(w.erase)
      // any other request keeps its button (the test can fail)
      expect(main(lang, 'admin-requests')).toContain('value="done"')
      expect(m).toContain(`href="${portalPaths.admin.sealed(lang)}"`)
    }
  })
})

describe('cr-11-T55, R103, BA-104: the locked records', () => {
  it('the list links each record and its pages', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'admin-sealed')
      expect(m).toContain(`href="${portalPaths.admin.sealedRecord(lang, 11)}"`)
      expect(m).toContain(`href="${portalPaths.admin.sealed(lang)}"`)
      expect(m).toContain(`href="${portalPaths.admin.sealedPage(lang, 3)}"`)
      expect(text(main(lang, 'admin-sealed-empty'))).toContain(eraseDict(lang).sealed.none)
    }
  })
  it('a record is read only: its sections, no form, no control, no detail that was deleted', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'admin-sealed-record')
      expect(m).not.toMatch(/<(form|button|textarea|input)\b/)
      const w = eraseDict(lang).sealed
      for (const heading of [w.notes, w.messages, w.staff, w.pathway])
        expect(text(m)).toContain(heading)
      // two notes, two messages, one of a colleague, two stages, two check-ups
      expect(m.match(/<li class="entry/g)?.length).toBe(9)
      expect(m).not.toMatch(/tel:|mailto:|@|\+98|۹۸/)
      expect(text(m)).toContain(
        lang === 'fa'
          ? PATIENT_NUMBERS.mother.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)] ?? d)
          : PATIENT_NUMBERS.mother,
      )
    }
  })
  it('only while the office may delete medical records: the tick, the number and the button', () => {
    for (const lang of LANGS) {
      const f = forms(main(lang, 'admin-sealed-record-refused'))
      expect(f).toHaveLength(1)
      expect(f[0]).toContain(`action="${portalPaths.admin.sealedRecord(lang, 11)}#done"`)
      for (const field of ['sure', 'patient_no']) {
        expect(f[0]).toContain(`name="${field}"`)
        expect(f[0]).toContain(` id="se-${field}-e"`)
      }
    }
  })
})

describe('contract 1.27.8, BA-130: the history says the values in words', () => {
  it('how the patient asked, and where the look-up was paused', () => {
    for (const lang of LANGS) {
      const a = admin2Dict(lang).audit
      const m = text(main(lang, 'admin-audit'))
      expect(m).toContain(`(${a.askedBy.phone})`)
      expect(m).toContain(`(${a.places.check_in})`)
      expect(m).not.toMatch(/asked_by|place=|check_in/)
    }
  })
})

describe('standards 13h: the record’s stylesheet leaves out the messages’ and the calendar’s rules', () => {
  it('no rule of those two sheets is for a class a record page has', () => {
    const classes = new Set<string>()
    for (const [id, html] of pages)
      if (id.includes('record') && !id.includes('sealed'))
        for (const m of html.replace(/<style[\s\S]*?<\/style>/, '').matchAll(/ class="([^"]*)"/g))
          for (const c of (m[1] ?? '').split(' ')) classes.add(c)
    expect(classes.size).toBeGreaterThan(50)
    const alive: string[] = []
    for (const file of ['portal-days.css', 'portal-messages.css']) {
      const css = readFileSync(new URL(`../src/styles/${file}`, import.meta.url), 'utf8')
      for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{/g))
        // `.a :is(.b, .c)`: `.a` alone decides; what `:has()` asks for counts
        for (const one of (m[1] ?? '')
          .replace(/:(?:is|not|where)\((?:[^()]|\([^()]*\))*\)/g, '')
          .split(',')) {
          const named = [...one.matchAll(/\.([a-z][\w-]*)/g)].map((x) => x[1] ?? '')
          if (one.trim().startsWith('@') || one.trim() === '') continue
          if (named.every((c) => classes.has(c))) alive.push(`${file}: ${one.trim()}`)
        }
    }
    expect(alive).toEqual([])
  })
})
