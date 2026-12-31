// (cr-8-T40 part 2) The requests pages (DS-78, DS-79), the merge (BA-55), the admin's record
// forms (R64, BA-56, contract 1.16.0), the history (R88), the figures (DS-81) and the thanks state
// (DS-86), in Persian and English. The page checks (axe at 360 and 1280 px, no script, reduced
// motion, 200% text at 360 px) run on every one of these states in e2e/cr-8-staff-frame.spec.ts
// and e2e/portal.spec.ts.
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
import { admin2Dict } from '../src/i18n/admin-2.js'
import { portalDict } from '../src/i18n/portal.js'
import { staffDict } from '../src/i18n/staff.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-admin2-'))
const LANGS = ['fa', 'en'] as const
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
  const config = testConfig('sample')
  for (const lang of LANGS) {
    for (const s of portalStaffStates(config, lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
    for (const s of portalStates()) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
  }
}, 300_000)

const full = (lang: 'fa' | 'en', id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const main = (lang: 'fa' | 'en', id: string) => {
  const html = full(lang, id).replace(/<template\b[\s\S]*?<\/template>/g, '')
  return html.slice(html.indexOf('<main'), html.indexOf('</main>'))
}
const text = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')

describe('cr-11: the names in English letters and of the emergency contact', () => {
  it('the merge page shows both values of a differing English name, and the contact written in two names', () => {
    for (const lang of LANGS) {
      const html = text(main(lang, 'admin-merge-compare-names'))
      const words = admin2Dict(lang).change.fields
      expect(html).toContain(`${words.first_en ?? '?'} Sample Sampel`)
      expect(html).toContain(`${words.last_en ?? '?'} Parent Parrent`)
      expect(html).toContain(lang === 'fa' ? 'زهرا نمونه' : 'Zahra Sample')
    }
  })

  it('a change of any of the four names is a named row, with what it was and what is asked', () => {
    for (const lang of LANGS) {
      const d = admin2Dict(lang).change
      const html = text(main(lang, 'change-requests'))
      expect(html).toContain(`${d.fields.last_en ?? '?'} Parrent Parent`)
      for (const f of ['first_en', 'last_en', 'em_first', 'em_last']) {
        expect(html).toContain(d.fields[f] ?? '?')
        expect(html).not.toContain(f)
      }
    }
  })

  it('the patient sees that a change to their English name is waiting', () => {
    expect(text(main('fa', 'portal-patient-details'))).toMatch(/نام به انگلیسی ثبت نشده \S/)
  })
})

describe('no page of cr-8-T40 part 2 is the placeholder any more', () => {
  it('each renders its own heading, not "This section is not built yet"', () => {
    for (const lang of LANGS) {
      const placeholder = portalDict(lang).placeholder
      for (const id of [
        'admin-requests',
        'own-requests',
        'change-requests',
        'admin-merge',
        'admin-audit',
        'admin-figures',
      ]) {
        const m = main(lang, id)
        expect(m, id).toMatch(/<h1[^>]*>/)
        if (typeof placeholder === 'string') expect(text(m), id).not.toContain(placeholder)
      }
    }
  })
})

describe('DS-79: the requests to the admin', () => {
  it('the admin filters by kind, status and who raised it, by POST to the filter address', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'admin-requests')
      expect(m).toContain(`action="${portalPaths.staff.adminRequestsFilter(lang)}"`)
      for (const name of ['kind', 'status', 'raised_by']) expect(m).toContain(`name="${name}"`)
      expect(m).toContain('<option value="patient">')
    }
  })
  it('status in words, the reason and the reply; done and not done for an open request', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang)
      const m = text(main(lang, 'admin-requests'))
      expect(m).toContain(w.requests.kinds.delete)
      expect(m).toContain(lang === 'fa' ? 'باز' : 'Open')
      expect(m).toContain(lang === 'fa' ? 'ثبت شد.' : 'Done.')
      expect(m).toContain(w.requests.done)
      expect(m).toContain(w.requests.declined)
      expect(main(lang, 'admin-requests')).toContain(
        `action="${portalPaths.staff.decide(lang, 31)}#done"`,
      )
      expect(main(lang, 'admin-requests')).toContain(`href="${portalPaths.admin.merge(lang)}"`)
    }
  })
  it('"Not done" without a reply: summary, error beside that request\'s reply only', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'admin-requests-refused')
      expect(m).toContain('<a href="#rq-31-reply">')
      expect(m).toMatch(/id="rq-31-reply"[^>]*aria-invalid="true"/)
      expect(m).not.toMatch(/id="rq-32-reply"[^>]*aria-invalid/)
      expect(m.match(/data-focus="summary"/g)?.length).toBe(1)
    }
  })
  it('409 closed and an empty filter are said in words', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang)
      expect(text(main(lang, 'admin-requests-closed'))).toContain(w.requests.problems.closed)
      expect(text(main(lang, 'admin-requests-filtered-none'))).toContain(w.requests.noMatch)
    }
  })
  it("an assistant sees their own requests with the admin's reply and no decision form", () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang)
      const m = main(lang, 'own-requests')
      expect(text(m)).toContain(w.requests.titleOwn)
      expect(text(m)).toContain(lang === 'fa' ? 'ثبت شد.' : 'Done.')
      expect(m).not.toContain('/decide/')
      expect(full(lang, 'own-requests')).toMatch(
        new RegExp(`href="${portalPaths.staff.adminRequests(lang)}" aria-current="page"`),
      )
      expect(text(main(lang, 'own-requests-empty'))).toContain(w.requests.none)
    }
  })
})

describe("DS-78: patients' changes of details", () => {
  it('a table of detail, now and requested, in words; approve and decline with the reason', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang)
      const m = main(lang, 'change-requests')
      expect(m).toContain(`<th scope="col">${w.change.now}</th>`)
      expect(m).toContain(`<th scope="col">${w.change.asked}</th>`)
      expect(text(m)).toContain(w.change.notSet)
      expect(text(m)).toContain(w.change.approve)
      expect(text(m)).toContain(w.change.decline)
      expect(m).toMatch(/<button[^>]*value="done"[^>]*name="decision"/)
      expect(m).toMatch(/<button[^>]*value="declined"[^>]*name="decision"/)
      expect(full(lang, 'change-requests')).toMatch(
        new RegExp(`href="${portalPaths.staff.changeRequests(lang)}" aria-current="page"`),
      )
    }
  })
  it('declined without a reason: the error beside the reason; stale and empty in words', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang)
      expect(main(lang, 'change-requests-refused')).toMatch(
        /id="cr-41-reply"[^>]*aria-invalid="true"/,
      )
      expect(text(main(lang, 'change-requests-stale'))).toContain(w.requests.problems.stale)
      expect(text(main(lang, 'change-requests-empty'))).toContain(w.change.none)
    }
  })
})

describe('BA-55: the merge', () => {
  it('cr-11-T92, DS-145: two look-ups with their own label, list and status; no id twice; the page works as a form', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang).merge
      const c = portalDict(lang).combo
      for (const id of ['admin-merge', 'admin-merge-pick', 'admin-merge-pick-unchosen']) {
        const m = main(lang, id)
        expect(text(m)).toContain(w.lead)
        const ids = [...m.matchAll(/ id="([^"]+)"/g)].map((x) => x[1])
        expect(ids).toEqual([...new Set(ids)])
        for (const [k, name] of [
          ['keep', w.keep],
          ['other', w.other],
        ] as const) {
          expect(m).toContain(`<label class="label" for="mg-${k}">${name}</label>`)
          expect(m).toMatch(new RegExp(`<input[^>]*name="${k}_q"|<input[^>]*id="mg-${k}"`))
          expect(m).toContain(`id="mg-${k}-list"`)
          expect(m).toMatch(new RegExp(`<button(?=[^>]*name="find")(?=[^>]*value="${k}")`))
        }
        expect(m.match(/data-place="merge"/g)).toHaveLength(2)
        expect(m.match(/role="status" data-live=""/g)).toHaveLength(2)
        // Enter in a field compares: the first submit button is the form's own
        expect(/<button[^>]*type="submit"[^>]*>/.exec(m)?.[0]).toContain('class="vh"')
        expect(m).toContain(`${w.compare}</button>`)
      }
      // the record chosen in the first field, by its number, is not among the second's
      const pick = main(lang, 'admin-merge-pick')
      expect(pick).toMatch(/<input type="hidden" name="keep" value="2000011"\/>/)
      const second = pick.slice(pick.indexOf('for="mg-other"'))
      expect(second.match(/<input(?=[^>]*type="radio")(?=[^>]*name="other")/g) ?? []).toHaveLength(
        1,
      )
      expect(second).not.toContain('value="2000011"')
      expect(text(main(lang, 'admin-merge-pick-none'))).toContain(
        c.none.patients(lang === 'fa' ? 'رضایی' : 'rezaei'),
      )
      const slow = main(lang, 'admin-merge-pick-limited')
      expect(text(slow)).toContain(staffDict(lang).patients.limited)
      expect(slow).toContain('data-focus')
    }
  })
  it('cr-11-T92, Q16: each field without a person chosen says so, in the summary and under it', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'admin-merge-pick-unchosen')
      expect(m).toContain('data-focus="summary"')
      for (const k of ['keep', 'other']) {
        expect(m).toContain(`href="#mg-${k}"`)
        expect(m).toContain(`id="mg-${k}-e"`)
        expect(m).toMatch(new RegExp(`<input(?=[^>]*id="mg-${k}")(?=[^>]*aria-invalid="true")`))
      }
      const { choose } = portalDict(lang).combo
      expect(m.split(`</svg>${choose}</p>`)).toHaveLength(3)
      // the summary says which field each sentence is about
      const w = admin2Dict(lang).merge
      expect(m).toContain(`>${w.keep}: ${choose}</a>`)
      expect(m).toContain(`>${w.other}: ${choose}</a>`)
    }
  })
  it('choose two records, then the compare screen', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'admin-merge')
      expect(m).toContain(`action="${portalPaths.admin.mergeCompare(lang)}"`)
      expect(m).toContain('name="keep"')
      expect(m).toContain('name="other"')
      expect(text(main(lang, 'admin-merge-same'))).toContain(admin2Dict(lang).merge.problems.same)
    }
  })
  it('the compare screen: one row per differing detail, the counts that move, "cannot be undone", the tick', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang).merge
      const m = main(lang, 'admin-merge-compare')
      expect(m).toContain(`action="${portalPaths.admin.mergeConfirm(lang)}#done"`)
      expect(m.match(/name="pick_/g)?.length).toBe(4)
      expect(text(m)).toContain(w.undo)
      expect(text(m)).toContain(lang === 'fa' ? '۲ پیام' : '2 messages')
      expect(m).toMatch(/<input[^>]*type="checkbox"[^>]*name="sure"/)
      expect(m).toContain('name="keep" value="11"')
      expect(m).toContain('name="other" value="12"')
    }
  })
  it('cr-8-sit11-functional-1: each side shows its own mobile and email, never "Not recorded"', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'admin-merge-contact')
      const notSet = admin2Dict(lang).change.notSet
      const row = (field: string) => {
        const at = m.indexOf(`id="mg-${field}"`)
        expect(at, field).toBeGreaterThan(-1)
        return m.slice(at, m.indexOf('</tr>', at))
      }
      const tel = row('tel')
      expect(text(tel)).toContain('+98 912 000 0011')
      expect(text(tel)).toContain('+98 912 000 0077')
      expect(text(tel)).not.toContain(notSet)
      expect(tel.match(/<bdi dir="ltr"/g)?.length).toBe(2)
      const email = row('email')
      expect(email).toContain('mother@example.com')
      expect(email).toContain('a.very.long.second.address.for.the.same.person@example.com')
      expect(text(email)).not.toContain(notSet)
      // Two different values in every row: the admin can tell the two choices apart.
      for (const field of ['birth', 'tel', 'email', 'address']) {
        const cells = row(field).split('<td').slice(1).map(text)
        expect(cells.length, field).toBe(2)
        expect(cells[0], field).not.toBe(cells[1])
        expect(cells[0]?.trim(), field).not.toBe(notSet)
      }
    }
  })
  it('confirmed without the tick: the summary leads to it, the choice made is kept', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'admin-merge-refused')
      expect(m).toContain('<a href="#mg-sure">')
      expect(m).toContain('id="mg-sure-e"')
      expect(m).toMatch(/<input(?=[^>]*name="pick_last")(?=[^>]*value="other")(?=[^>]*checked="")/)
    }
  })
})

describe("R64, BA-56 (1.16.0): the admin's archive and delete on the record details", () => {
  it('only the admin sees them; archive and delete each with a reason and "I am sure"', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang).record
      const m = main(lang, 'record-details-admin')
      expect(m).toContain(`action="${portalPaths.admin.patient(lang, 11, 'archive')}#done"`)
      expect(m).toContain(`action="${portalPaths.admin.patient(lang, 11, 'delete')}#done"`)
      expect(m.match(/<input[^>]*name="sure"/g)?.length).toBe(2)
      expect(text(m)).toContain(w.undo)
      expect(main(lang, 'record-details')).not.toContain('/staff/admin/patients/')
    }
  })
  it('409 not_empty and already said once, taking focus; a refused delete shows its errors there', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang).record
      expect(text(main(lang, 'record-details-admin-not-empty'))).toContain(w.problems.not_empty)
      expect(text(main(lang, 'record-details-admin-already'))).toContain(w.problems.already)
      const m = main(lang, 'record-details-admin-refused')
      expect(m).toContain('<a href="#ad-delete-reason">')
      expect(m).toContain('<a href="#ad-delete-sure">')
      expect(m).toMatch(/id="ad-delete-reason"[^>]*aria-invalid="true"/)
      expect(m).not.toMatch(/id="ad-archive-reason"[^>]*aria-invalid/)
      // The details form does not take the admin form's errors.
      expect(m.match(/data-focus="summary"/g)?.length).toBe(1)
    }
  })
})

describe('R88: the history', () => {
  it('a filter by POST, the table with both names while acting and the reason, a pager by POST', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang).audit
      const m = main(lang, 'admin-audit')
      expect(m).toContain(`action="${portalPaths.admin.audit(lang)}"`)
      expect(text(m)).toContain(w.actions.act_start ?? 'x')
      expect(text(m)).toContain(w.actions.note_edit ?? 'x')
      expect(m).toContain('name="page" value="2"')
      expect(m).not.toContain('act_start<')
      expect(text(m)).toContain(lang === 'fa' ? 'دلیل:' : 'Reason:')
    }
  })
  it('Q20: a change of the online services is a sentence, with every language of the row at once', () => {
    const cells = (lang: 'fa' | 'en') =>
      [...main(lang, 'admin-audit-calendar').matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) =>
        text(m[1]?.split('<td>')[3] ?? '').trim(),
      )
    expect(cells('en').slice(-3)).toEqual([
      'Turned off online booking on the public site in Arabic and Tajik',
      'Turned on call requests on the public site in all languages',
      'Online booking on the patient page: English off; Persian on',
    ])
    expect(cells('fa').slice(-3)).toEqual([
      'نوبت‌گیری آنلاین در سایت به عربی و تاجیکی را خاموش کرد',
      'درخواست تماس در سایت در همهٔ زبان‌ها را روشن کرد',
      'نوبت‌گیری آنلاین در صفحهٔ بیمار: انگلیسی خاموش؛ فارسی روشن',
    ])
  })
  it('1.27.7: a calendar line names the doctor the page names, not a number', () => {
    expect(text(main('en', 'admin-audit-calendar'))).toContain('Sample Optometrist')
    expect(text(main('en', 'admin-audit-calendar'))).not.toContain(
      admin2Dict('en').audit.doctorNo('2'),
    )
    expect(text(main('fa', 'admin-audit-calendar'))).toContain('بینایی‌سنج نمونه')
  })
  it('a refused filter refills and names the errors (AdminAuditVM.errors); empty in words', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang).audit
      const m = main(lang, 'admin-audit-refused')
      expect(m).toMatch(/id="hf-login"[^>]*value="nobody@example.com"/)
      expect(m).toContain('<a href="#hf-login">')
      expect(m).toContain('<a href="#hf-from">')
      expect(text(main(lang, 'admin-audit-empty'))).toContain(w.none)
    }
  })
})

describe('DS-81 (R85, R97; 1.17.0 figures-form): the figures', () => {
  it('every figure in a table with a caption; nothing only as a picture', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'admin-figures')
      const tables = m.match(/<table/g)?.length ?? 0
      expect(tables).toBeGreaterThanOrEqual(6)
      expect(m.match(/<caption/g)?.length).toBe(tables)
      expect(m).not.toMatch(/<svg[^>]*role="img"|<canvas|<img/)
    }
  })
  it('a refused period: the form refilled from filter, the error beside "to"', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'admin-figures-refused')
      expect(m).toMatch(/id="ff-to_month"[^>]*value="11"/)
      expect(m).toMatch(/id="ff-from_month"[^>]*value="12"/)
      expect(m).toContain('<a href="#ff-to">')
      expect(m).toContain('id="ff-to-e"')
      expect(m).toMatch(/<option value="1" selected="">/)
      expect(text(main(lang, 'admin-figures-empty'))).toContain(admin2Dict(lang).figures.empty)
    }
  })
})

describe('DS-86: the thanks after the question after a visit', () => {
  it('the thanks notice as a status, and the question card gone', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'portal-patient-home-thanks')
      expect(m).toMatch(/role="status"/)
      expect(text(m)).toContain(lang === 'fa' ? 'ممنون' : 'Thank you')
      expect(m).not.toContain('name="answer"')
    }
  })
})
