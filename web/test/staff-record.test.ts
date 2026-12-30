// (cr-8-T15b) The record's head, details and linked accounts, from the gallery states in Persian
// and English: DS-63 (the same head on every section), DS-60 (a doctor sees no edit, check, link
// or password control), S48 (the details as facts; the correction form; "Details checked"), S46
// and R54 (the one-time password needs the "I have checked who is asking" tick), R66 (the
// patient's own account on a record with none), and the refused states.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PATIENT_NUMBERS, PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-record-'))
const LANGS: CoreLang[] = ['fa', 'en']
const dict = (lang: CoreLang) => (lang === 'fa' ? staffFa : staffEn)
const pages = new Map<string, string>()
const PID = 11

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
  const config = testConfig('sample')
  for (const lang of LANGS)
    for (const s of portalStaffStates(config, lang))
      if (s.id.startsWith('record-')) pages.set(`${lang}/${s.id}`, s.render(renderer))
}, 300_000)

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const main = (html: string) =>
  html
    .slice(html.indexOf('<main'), html.indexOf('</main>'))
    .replace(/<template\b[\s\S]*?<\/template>/g, '')
const text = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
/** The POST forms in the main region, by action (the patient search is a form too). */
const posts = (html: string) =>
  [...main(html).matchAll(/<form\b[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => tag.includes('method="post"'))
    .map((tag) => /action="([^"]+)"/.exec(tag)?.[1] ?? '')
/** The opening tag of the input named `name` (attributes in any order). */
const input = (html: string, name: string) =>
  [...html.matchAll(/<input\b[^>]*>/g)]
    .map((m) => m[0])
    .find((tag) => tag.includes(`name="${name}"`)) ?? ''
const SECTIONS = ['record-details', 'record-links'] as const

describe('cr-8-T15b, DS-63: the same head on every section', () => {
  it('name, not checked, the pathway stage, the number, the age, the phone, the earlier number and the allergy alert', () => {
    for (const lang of LANGS) {
      const t = dict(lang)
      const n = lang === 'fa' ? '۲۰۰۰۰۱۱' : '2000011'
      for (const id of SECTIONS) {
        const head = main(page(lang, id)).split('<nav')[0] ?? ''
        expect(head).toMatch(/<h1>[\s\S]*مریم[\s\S]*<\/h1>/)
        const words = text(head)
        expect(words).toContain(t.patients.unverified)
        expect(words).toContain(`${t.patients.stage}: ${t.patients.stages.surgery_booked}`)
        expect(words).toContain(`${t.rec.number} ${n}`)
        expect(words).toContain(t.rec.age(lang === 'fa' ? '۳۸' : '38'))
        expect(words).toContain('+98 912 000 0011')
        expect(words).toContain(t.rec.merged)
        expect(head).toContain('notice notice--danger')
        expect(words).toContain(t.rec.allergy)
      }
    }
  })
  it('no patient name or number in the page title', () => {
    for (const lang of LANGS)
      for (const id of SECTIONS) {
        const title = /<title>([^<]*)<\/title>/.exec(page(lang, id))?.[1] ?? ''
        expect(title.startsWith(dict(lang).rec.title)).toBe(true)
        expect(title).not.toContain('مریم')
        expect(title).not.toContain(PATIENT_NUMBERS.mother)
      }
  })
  it('the sections as tabs, the open one marked as the current page', () => {
    for (const lang of LANGS) {
      const t = dict(lang).rec
      const nav = /<nav class="tabs tabs--wrap tabs--sub tabs--rec"[\s\S]*?<\/nav>/.exec(
        page(lang, 'record-links'),
      )?.[0]
      expect(nav).toContain(`aria-label="${t.sectionsLabel}"`)
      expect(nav).toContain(
        `<a href="${portalPaths.staff.section(lang, PID, 'details')}">${t.sections.details}</a>`,
      )
      expect(nav).toContain(
        `<a href="${portalPaths.staff.section(lang, PID, 'links')}" aria-current="page">${t.sections.links}</a>`,
      )
    }
  })
})

describe('cr-8-T15b, S48: the details', () => {
  it('a list of facts, "Not recorded" where empty, the date in the page’s calendar', () => {
    for (const lang of LANGS) {
      const t = dict(lang)
      const m = main(page(lang, 'record-details'))
      expect(m).toContain('<dl class="kv">')
      const words = text(m)
      expect(words).toContain(t.record.father)
      expect(words).toContain(lang === 'fa' ? 'محمود' : 'Mahmoud')
      expect(words).toContain(lang === 'fa' ? '۱۳۶۷' : '1988')
      expect(m).toContain(`<dd class="soft unset">${t.rec.notSet}</dd>`)
    }
  })
  it('an assistant: "Correct the details" (a POST of the record fields, filled in) and "Details checked"', () => {
    for (const lang of LANGS) {
      const t = dict(lang)
      const html = page(lang, 'record-details')
      expect(posts(html)).toEqual(
        expect.arrayContaining([
          portalPaths.staff.section(lang, PID, 'details'),
          portalPaths.staff.verify(lang, PID),
        ]),
      )
      const m = main(html)
      expect(m).toContain(`<summary class="btn btn--line btn--s">${t.rec.edit}</summary>`)
      expect(input(m, 'first')).toContain('value="مریم"')
      expect(input(m, 'birth_year')).toContain(lang === 'fa' ? 'value="1367"' : 'value="1988"')
      expect(m).toContain('name="csrf"')
      expect(text(m)).toContain(t.rec.verify)
    }
  })
  it('refused: the form is open, with its summary and the errors beside the fields', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'record-details-invalid'))
      expect(m).toContain('<details class="more rec-edit" open="">')
      expect(m).toContain('class="errsum" role="alert"')
      expect(input(m, 'first')).toContain('aria-invalid="true"')
      expect(m).toContain('id="d-nid-e"')
    }
  })
  it('DS-60: a doctor has the facts and no edit, check, link or password control', () => {
    for (const lang of LANGS) {
      const t = dict(lang).rec
      for (const id of ['record-details-doctor', 'record-links-doctor']) {
        const html = page(lang, id)
        expect(
          posts(html).filter((a) => a.includes('/patients/') || a.includes('/logins/')),
        ).toEqual([])
        const words = text(main(html))
        for (const w of [t.edit, t.verify, t.issue, t.unlink, t.linkAnother, t.ownLogin])
          expect(words).not.toContain(w)
      }
      expect(text(main(page(lang, 'record-details-doctor')))).toContain(dict(lang).record.father)
    }
  })
})

describe('cr-8-T15b, S46, R54: the linked accounts', () => {
  it('each account: who it is, what it signs in with, its state; a one-time password and unlink', () => {
    for (const lang of LANGS) {
      const t = dict(lang).rec
      const html = page(lang, 'record-links')
      const words = text(main(html))
      expect(words).toContain(t.self)
      expect(words).toContain(dict(lang).record.rels.mother)
      expect(words).toContain('parent.sample@example.com')
      expect(words).toContain(t.status.must_change)
      expect(posts(html)).toEqual(
        expect.arrayContaining([
          portalPaths.staff.loginPassword(lang, 41),
          portalPaths.staff.loginPassword(lang, 42),
          portalPaths.staff.section(lang, PID, 'links'),
        ]),
      )
      expect(main(html)).toContain('name="op" value="remove"')
      expect(main(html)).toContain('name="op" value="add"')
      // R66: a record with a self account is not offered another.
      expect(words).not.toContain(t.ownLogin)
    }
  })
  it('the password form says what the new password does, and the tick is required, sent as checked=yes', () => {
    for (const lang of LANGS) {
      const t = dict(lang).rec
      const form =
        /<form class="form issue__form"[^>]*\/logins\/41\/password\/"[\s\S]*?<\/form>/.exec(
          main(page(lang, 'record-links')),
        )?.[0] ?? ''
      expect(text(form)).toContain(t.issueNote)
      expect(text(form)).toContain(t.issueTick)
      const tick = input(form, 'checked')
      for (const a of ['type="checkbox"', 'value="yes"', 'required=""']) expect(tick).toContain(a)
      expect(form).toContain('name="csrf"')
      expect(form).toContain('name="form_token"')
    }
  })
  it('without the tick: the form is open with its error tied to the box', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'record-links-tick'))
      expect(m).toContain('<details class="more issue" open="">')
      const tick = input(m, 'checked')
      expect(tick).toContain('aria-invalid="true"')
      expect(tick).toContain('aria-describedby="issue-41-checked-e"')
      expect(text(m)).toContain(dict(lang).rec.issueError)
    }
  })
  it('change request issue-password-which-login: with form.values.login only that account’s form opens', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'record-links-tick-one'))
      expect([...m.matchAll(/<details class="more issue" open="">/g)]).toHaveLength(1)
      expect(m).toContain('aria-describedby="issue-42-checked-e"')
      expect(m).not.toContain('aria-describedby="issue-41-checked-e"')
      // in the summary and beside the box (bug cr-8-sit7-accessibility-3), once each
      expect(text(m).split(dict(lang).rec.issueError)).toHaveLength(3)
    }
  })
  it('an account already linked: the problem as an alert; the link form open with what was typed', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'record-links-problem'))
      expect(m).toContain('role="alert"')
      expect(text(m)).toContain(dict(lang).rec.problems.already_linked)
      const typed = [...m.matchAll(/<input\b[^>]*>/g)].find((x) => x[0].includes('id="l-login"'))
      expect(typed?.[0]).toContain('value="parent.sample@example.com"')
      expect(m).toMatch(/<details class="more" open="">\s*<summary[^>]*>/)
    }
  })
  it('R66: with no account, "Make an account for the patient"', () => {
    for (const lang of LANGS) {
      const t = dict(lang).rec
      const m = main(page(lang, 'record-links-none'))
      expect(text(m)).toContain(t.noLinks)
      expect(text(m)).toContain(t.ownLogin)
      expect(m).toContain('name="op" value="own_login"')
    }
  })
})

describe('cr-11-T49 (cr-11-25, R104, BA-93, DS-127): details that read right', () => {
  /** What stands under a term of the list; null without the term. */
  const fact = (html: string, term: string) => {
    const at = html.indexOf(`<dt>${term}</dt>`)
    return at === -1
      ? null
      : text(html.slice(at + term.length + 9, html.indexOf('</dd>', at))).trim()
  }
  it('the email of the record or of its own account; "not recorded" only without both', () => {
    for (const lang of LANGS) {
      const { rec, record } = dict(lang)
      const own = main(page(lang, 'record-details-account-email'))
      // (cr-11-T68, DS-129) With one of the two, both rows stand.
      expect(fact(own, rec.recordEmail)).toBe(rec.notSet)
      expect(fact(own, rec.accountEmail)).toContain('maryam.account@example.com')
      const two = main(page(lang, 'record-details-two-emails'))
      expect(fact(two, rec.recordEmail)).toBe('maryam.record@example.com')
      expect(fact(two, rec.accountEmail)).toBe('maryam.account@example.com')
      expect(fact(two, record.email)).toBeNull()
      // Only a parent's account: theirs stands among the linked accounts.
      const none = main(page(lang, 'record-details-postal'))
      expect(fact(none, record.email)).toBe(rec.notSet)
      expect(none).not.toContain('parent.sample@example.com')
      expect(main(page(lang, 'record-links'))).toContain('parent.sample@example.com')
    }
  })
  it('a postal code has its own term, and the address says it is not recorded', () => {
    for (const lang of LANGS) {
      const { rec, record } = dict(lang)
      const m = main(page(lang, 'record-details-postal'))
      expect(fact(m, record.address)).toBe(rec.notSet)
      expect(fact(m, record.postal)).toBe(lang === 'fa' ? '۱۲۳۴۵۶۷۸۹۰' : '1234567890')
    }
  })
  it('the agreement and "check the name" are shown; the English spelling too', () => {
    for (const lang of LANGS) {
      const { rec, row } = dict(lang)
      const m = main(page(lang, 'record-details'))
      expect(fact(m, rec.agreement)).toContain(lang === 'fa' ? '۱۴۰۵' : '2026')
      expect(fact(m, rec.nameEn)).toBe('Maryam Nemounehzadeh')
      expect(text(m)).not.toContain(row.nameCheck)
      const check = main(page(lang, 'record-details-account-email'))
      expect(fact(check, rec.agreement)).toBe(rec.notSet)
      expect(fact(check, rec.name)).toContain(row.nameCheck)
    }
  })
  it('BA-107: every action on a linked account is drawn as a button', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'record-links'))
      const acts = [...m.matchAll(/<div class="entry__act">[\s\S]*?<\/li>/g)].map((x) => x[0])
      expect(acts).toHaveLength(2)
      for (const a of acts) expect(a).toMatch(/<summary class="btn btn--quiet btn--s">/)
    }
  })
})
