// (cr-8 cycle 16) The web bugs of SIT round 10, cr-8-T43 (the raise form of a request to the
// admin) and the change requests admin-action-op and field-names-booking-edit, each with the
// test that would have caught it, in Persian and English: test/bugs/<id>.md names the criterion.
// What the script does with them is tested in a browser in e2e/cr-8-c16-bugs.spec.ts.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { adminDict } from '../src/i18n/admin.js'
import { admin2Dict } from '../src/i18n/admin-2.js'
import { homeDict } from '../src/i18n/home.js'
import { patientDict } from '../src/i18n/patient.js'
import { staffDict } from '../src/i18n/staff.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-c16-'))
const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const pages = new Map<string, string>()
const config = testConfig('sample')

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
  for (const lang of LANGS) {
    for (const s of portalStates()) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
    for (const s of portalStaffStates(config, lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
  }
}, 300_000)

const page = (lang: L, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  const body = html.slice(html.indexOf('<body')).replace(/<template\b[\s\S]*?<\/template>/g, '')
  return body.slice(body.indexOf('<main'), body.indexOf('</main>'))
}
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
/** One row of the users table, by its login id. */
const row = (html: string, id: number) =>
  new RegExp(`<tr data-row="${String(id)}">[\\s\\S]*?</tr>`).exec(html)?.[0] ?? ''
const formAt = (html: string, action: string) =>
  new RegExp(`<form[^>]*action="${action}"[^>]*>[\\s\\S]*?</form>`).exec(html)?.[0] ?? ''
/** The opening tags of the forms posting to an address ending in `end` (attributes in any order). */
const formTags = (html: string, end: string) =>
  (html.match(/<form\b[^>]*>/g) ?? []).filter((t) => new RegExp(`action="[^"]*${end}"`).test(t))

describe('bugs cr-8-sit10-mobile-3, cr-8-c15-regression-1 (R54, R58; admin.fa.html#users): the users row actions', () => {
  it('"Details" (cr-11-T54) opens the act page with that login, on open non-admin rows only', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'admin-users')
      const { open } = homeDict(lang).acting
      for (const id of [3, 5, 41])
        expect(row(m, id)).toContain(
          `href="${portalPaths.admin.act(lang)}${String(id)}/" aria-describedby="u-${String(id)}">${open}</a>`,
        )
      // the admin's own row, and the closed account
      expect(row(m, 1)).not.toContain(open)
      expect(row(m, 6)).not.toContain(open)
    }
  })
  it('"New password" is a disclosure with the tick, sent with from=users, on every open row but the own', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'admin-users')
      const w = adminDict(lang).users
      for (const id of [3, 5, 41]) {
        const r = row(m, id)
        expect(r).toMatch(new RegExp(`<details class="more issue"><summary[^>]*>${w.password}`))
        const f = formAt(r, portalPaths.staff.loginPassword(lang, id))
        expect(f).toContain('method="post"')
        expect(f).toContain('<input type="hidden" name="from" value="users"/>')
        expect(f).toContain(
          `<input type="checkbox" id="pw-${String(id)}-checked" required="" name="checked" value="yes"/>`,
        )
      }
      // a staff login's tick names the account's owner, a patient's the patient or guardian
      expect(row(m, 5)).toContain(w.staffTick)
      expect(row(m, 41)).toContain(staffDict(lang).rec.issueTick)
      expect(row(m, 1)).not.toContain(w.password)
      expect(row(m, 6)).not.toContain(w.password)
    }
  })
  it('a refused "New password" (422) opens only that row, with its summary and the error beside the tick', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'admin-users-password-refused')
      expect(row(m, 5)).toContain('<details class="more issue" open="">')
      expect(row(m, 5)).toContain('href="#pw-5-checked"')
      expect(row(m, 5)).toContain('aria-describedby="pw-5-checked-e"')
      for (const id of [3, 41]) expect(row(m, id)).not.toContain('open=""')
      expect(m.match(/data-focus="summary"/g)?.length).toBe(1)
    }
  })
  it('(cr-11-T38) "Act as this user" on a row opens that login’s profile, with the reason', () => {
    for (const lang of LANGS) {
      const to = `${portalPaths.admin.act(lang)}41/`
      expect(row(page(lang, 'admin-users'), 41)).toContain(`href="${to}"`)
      expect(formAt(page(lang, 'admin-profile'), `${to}#home-h`)).toContain('name="reason"')
    }
  })
})

describe('bugs cr-8-sit10-accessibility-1, -mobile-4, -regression-1 (P12; 1.18.0): users ops on the users page', () => {
  it('no "Close account" on the admin’s own row', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'admin-users')
      expect(row(m, 1)).not.toContain(portalPaths.admin.user(lang, 1, 'disable'))
      expect(row(m, 5)).toContain(portalPaths.admin.user(lang, 5, 'disable'))
      // the close and reopen forms are sent by forms.js, which keeps the place on the page
      expect(formAt(row(m, 5), portalPaths.admin.user(lang, 5, 'disable'))).toContain(
        'data-staff-action=""',
      )
    }
  })
  it('the 409 self and last_admin are said once, as an alert that takes focus', () => {
    for (const lang of LANGS) {
      const w = adminDict(lang).users
      for (const [id, k] of [
        ['admin-users-self', 'self'],
        ['admin-users-last-admin', 'last_admin'],
      ] as const) {
        const m = page(lang, id)
        expect(m).toMatch(
          new RegExp(
            `<div class="notice notice--danger" role="alert" tabindex="-1" data-focus="summary" autofocus="">[\\s\\S]*?${w.problems[k]}`,
          ),
        )
      }
    }
  })
  it('back on the users page, the one-shot "Saved." is a status notice', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'admin-users-saved')
      expect(m).toMatch(/role="status"/)
      expect(row(m, 5)).toContain(portalPaths.admin.user(lang, 5, 'enable'))
    }
  })
})

describe('bug cr-8-sit10-functional-4 (R84): sign-in emails keep their digits', () => {
  it('page digits for a patient number, never in an email', () => {
    const m = page('fa', 'admin-users')
    expect(m).toContain('<bdi dir="ltr">optometrist2@example.com</bdi>')
    expect(m).not.toContain('optometrist۲')
    expect(row(m, 41)).toMatch(/<bdi class="code" dir="ltr">[۰-۹]{7}<\/bdi>/)
  })
})

describe('cr-8-T43 (R81, BA-74; staff.fa.html#ask-admin, #my-reqs): raising a request to the admin', () => {
  it('an assistant asks from the record’s details: delete (or archive) with a reason, merge with the other number', () => {
    for (const lang of LANGS) {
      const r = admin2Dict(lang).raise
      const m = page(lang, 'record-details')
      const action = portalPaths.staff.adminRequests(lang)
      const del = /<details class="more raise">[\s\S]*?<\/details>/.exec(m)?.[0] ?? ''
      expect(del).toContain(r.askDelete)
      // (cr-9-T4, bug cr-8-accessibility-p2-1) the answer lands on its notice: #done
      expect(del).toContain(`action="${action}#done"`)
      expect(del).toMatch(/<input type="hidden" name="patient" value="\d+"\/>/)
      expect(del).toContain('<input type="radio" name="kind" checked="" value="archive"/>')
      expect(del).toContain('<input type="radio" name="kind" value="delete"/>')
      expect(del).toContain('name="reason"')
      const merge = m.slice(m.indexOf(r.askMerge))
      expect(merge).toContain('<input type="hidden" name="kind" value="merge"/>')
      expect(merge).toContain('name="other_patient"')
      // a doctor and the admin have no such form on the record
      expect(page(lang, 'record-details-doctor')).not.toContain(r.askDelete)
      expect(page(lang, 'record-details-admin')).not.toContain(r.askDelete)
    }
  })
  it('"New request" on My requests is the general kind, for an assistant and a doctor', () => {
    for (const lang of LANGS) {
      const r = admin2Dict(lang).raise
      for (const id of ['own-requests', 'own-requests-doctor']) {
        const m = page(lang, id)
        expect(m).toContain(r.newRequest)
        expect(m).toContain('<input type="hidden" name="kind" value="general"/>')
        expect(m).not.toContain('name="patient"')
        expect(m).not.toContain('name="kind" value="delete"')
      }
      expect(page(lang, 'admin-requests')).not.toContain(r.newRequest)
    }
  })
  it('a refused raise (422) is drawn open on the requests page with the summary, errors and what was typed', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'own-requests-raise-refused')
      expect(m).toContain('<details class="more raise" open="">')
      expect(m).toContain('data-focus="summary"')
      for (const f of ['other_patient', 'reason']) expect(m).toContain(`href="#rq-new-${f}"`)
      expect(m).toMatch(/id="rq-new-other_patient"[^>]*value="10482"/)
      expect(m).toContain('<input type="hidden" name="kind" value="merge"/>')
      expect(m).toContain('<input type="hidden" name="patient" value="42"/>')
      expect(m).toContain(admin2Dict(lang).raise.errors.other_patient?.invalid ?? 'missing')
    }
  })
})

describe('bug cr-8-sit10-functional-3 (WCAG 3.3.1; 1.18.0): a refused staff message edit in its thread', () => {
  it('opens that message’s edit with its error; the reply box stays clean', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'staff-thread-edit-refused')
      expect(m).toContain('href="#th-321-text"')
      expect(m).toMatch(/<textarea[^>]*id="th-321-text"[^>]*aria-invalid="true"/)
      expect(m).not.toMatch(/<textarea[^>]*id="th-text"[^>]*aria-invalid/)
      expect(m.match(/<details class="more" open="">/g)?.length).toBe(1)
    }
  })
})

describe('bug cr-8-sit10-functional-1 (R77, DS-74): a withdrawn question waits for nothing', () => {
  it('no "waiting" mark and no answer box addressed to it', () => {
    for (const lang of LANGS) {
      const r = patientDict(lang).rec
      const m = page(lang, 'portal-patient-record-withdrawn-question')
      expect(m).not.toContain(r.waiting)
      expect(text(m)).toContain(r.write)
      expect(text(m)).toContain(r.sendMessage)
      expect(text(m)).not.toContain(r.sendAnswer)
      // the question that is not withdrawn still waits
      expect(page(lang, 'portal-patient-record')).toContain(r.waiting)
    }
  })
})

describe('bug cr-8-sit10-mobile-1 (DS-85; 1.18.0): "Operated" shows its place and operation', () => {
  it('the history entry names the hospital and the operation', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'record-path-operated')
      const first = /<ol class="entries">[\s\S]*?<\/li>/.exec(m)?.[0] ?? ''
      const place = config.portal.hospitals[1] ?? config.portal.hospitals[0]
      expect(first).toContain(place?.[lang] ?? 'missing')
      expect(first).toContain(
        lang === 'fa' ? 'جراحی افتادگی پلک راست' : 'Right eyelid drooping surgery',
      )
    }
  })
})

describe('bug cr-8-sit10-mobile-7 items 1 and 3 (cr-8-T36; mockup #rec-visits): each visit', () => {
  it('names the doctor and the reason, has a short date over the time, and groups the amount', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'record-visits')
      expect(text(m)).toContain(`${config.doctor.name[lang]} ·`)
      expect(m).toMatch(/<span class="row__time small">[^<]+<br\/>[^<]+<\/span>/)
      const meta = (m.match(/<p class="row__meta">[\s\S]*?<\/p>/g) ?? []).join('')
      expect(meta).toContain(lang === 'fa' ? '۴۵۰٬۰۰۰' : '450,000')
      expect(meta).not.toContain(lang === 'fa' ? '۴۵۰۰۰۰' : '450000')
    }
  })
})

describe('bug cr-8-sit10-accessibility-2 (design-spec "Keyboard order"): the place is kept after a send', () => {
  it('payment, fee, stage, next step and reply are sent by forms.js, each found again after the answer', () => {
    for (const lang of LANGS) {
      const sent = (tags: string[]) =>
        tags.length > 0 && tags.every((t) => t.includes('data-staff-action=""'))
      expect(sent(formTags(page(lang, 'record-visits'), '/payment/'))).toBe(true)
      expect(sent(formTags(page(lang, 'record-visits-doctor'), '/fee/'))).toBe(true)
      const p = page(lang, 'record-path')
      expect(sent(formTags(p, '/path/'))).toBe(true)
      expect(formTags(p, '/path/')[0]).toContain('data-row="stage"')
      expect(p).toContain('data-row="next"')
      const reply = formTags(page(lang, 'staff-thread'), portalPaths.staff.messages(lang))
      expect(sent(reply)).toBe(true)
      expect(reply[0]).toContain('data-row="reply"')
    }
  })
  it('a new message opens its conversation with focus on its heading; without a notice, no focus is moved', () => {
    for (const lang of LANGS) {
      expect(page(lang, 'staff-thread-sent')).toMatch(
        /<h2 id="th-h" tabindex="-1" data-focus="heading">/,
      )
      expect(page(lang, 'staff-thread')).not.toContain('data-focus="heading"')
    }
  })
})

describe('change request admin-action-op (1.18.0): the refused record admin form named by op', () => {
  it('op archive opens the archive form with its errors; op delete the delete form', () => {
    for (const lang of LANGS) {
      const a = page(lang, 'record-details-admin-archive-refused')
      expect(a).toMatch(/id="ad-archive-reason"[^>]*aria-invalid="true"/)
      expect(a).not.toMatch(/id="ad-delete-reason"[^>]*aria-invalid="true"/)
      const d = page(lang, 'record-details-admin-refused')
      expect(d).toMatch(/id="ad-delete-reason"[^>]*aria-invalid="true"/)
      expect(d).not.toMatch(/id="ad-archive-reason"[^>]*aria-invalid="true"/)
    }
  })
})
