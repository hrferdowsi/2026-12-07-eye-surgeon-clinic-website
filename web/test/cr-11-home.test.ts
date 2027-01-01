// (cr-11-T38; R98, R99, R58; BA-106, BA-113, BA-111, DS-113, DS-120, DS-121; bug
// cr-11-T34-regression-1) The homes of cards, the profile page, and the admin finding a user,
// reading the profile and starting with a reason: from the gallery states, in Persian and English.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang, type UserRowVM } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalChrome, portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { adminDict } from '../src/i18n/admin.js'
import { homeDict } from '../src/i18n/home.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-home-'))
const LANGS: CoreLang[] = ['fa', 'en']
const pages = new Map<string, string>()
let renderer: ReturnType<typeof createRenderer>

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
  renderer = createRenderer(outDir)
  for (const lang of LANGS) {
    for (const s of portalStaffStates(testConfig('sample'), lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
    for (const s of portalStates()) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
  }
}, 300_000)

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const cards = (m: string) => m.match(/<a class="card[\s\S]*?<\/a>/g) ?? []
const names = (m: string) =>
  cards(m).map((c) => (/<b>([\s\S]*?)<\/b>/.exec(c)?.[1] ?? '').replace(/ ?<[\s\S]*$/, ''))
const num = (n: number, lang: CoreLang) =>
  lang === 'fa' ? String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)] ?? d) : String(n)

describe('R98, BA-106, DS-113: the homes of cards', () => {
  it('the admin: the cards in the server’s order, what waits marked and counted, every card one link', () => {
    for (const lang of LANGS) {
      const w = homeDict(lang)
      const html = page(lang, 'admin-home')
      const m = main(html)
      expect(m).toContain(`<h1 id="home-h" tabindex="-1">${w.title}</h1>`)
      expect(names(m)).toEqual([
        w.visits.name,
        w.messages.name,
        w.requests.name,
        w.patients.name,
        w.followUps.name,
        w.hours.name,
        w.users.name,
        w.reports.name,
        w.history.name,
        w.act.name,
      ])
      expect(m.match(/class="card card--act"/g)).toHaveLength(3)
      expect(m).toContain(w.requests.line(num(4, lang)))
      expect(m).toContain(w.followUps.none)
      for (const to of [portalPaths.admin.act, portalPaths.admin.users, portalPaths.staff.doctors])
        expect(m).toContain(`href="${to(lang)}"`)
      // the home is the section the header and the menu mark
      expect(html).toMatch(
        new RegExp(`href="${portalPaths.admin.home(lang)}"[^>]*aria-current="page"`),
      )
    }
  })
  it('nothing waiting: no ochre card and no disc, and the line says so', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'admin-home-empty'))
      expect(m).not.toContain('card--act')
      expect(m).not.toContain('class="count"')
      expect(m).toContain(homeDict(lang).visits.none)
    }
  })
  it('the assistant: one next visit; the doctor: three, a wide card, and the two pages of cr-11-T128 and T126', () => {
    for (const lang of LANGS) {
      const w = homeDict(lang)
      const one = main(page(lang, 'assistant-home'))
      expect(one).toContain(`${w.visits.next} `)
      expect(one).toContain(lang === 'fa' ? 'سارا نمونه' : 'Sara Sample')
      expect(one).toContain(w.patients.line)
      const m = main(page(lang, 'doctor-home'))
      expect(cards(m)).toHaveLength(7)
      for (const to of [portalPaths.staff.switches, portalPaths.staff.days])
        expect(m).toContain(`href="${to(lang)}"`)
      expect(m).toMatch(/<li class="card--wide"><a class="card card--act"/)
      // a name not recorded in English is shown in Persian
      expect(m).toContain('مینا نمونه')
      expect(m).toContain(w.patients.lineDoctor)
      expect(m).toContain(w.myRequests.line(num(1, lang)))
    }
  })
  it('the disc is not read twice: hidden, with the number in the line', () => {
    for (const lang of LANGS)
      for (const id of ['admin-home', 'assistant-home', 'portal-patient-home'])
        for (const c of cards(main(page(lang, id))).filter((x) => x.includes('class="count"')))
          expect(c).toContain('<span class="count" aria-hidden="true">')
  })
})

describe('R99, BA-113, DS-120: my profile', () => {
  it('a member of staff: the facts, "change password", who corrects them, and no other login’s id', () => {
    for (const lang of LANGS) {
      const w = homeDict(lang).profile
      const m = main(page(lang, 'portal-profile-staff'))
      expect(m).toContain(`<h1>${w.title}</h1>`)
      for (const k of [w.role, w.last, w.created]) expect(m).toContain(`<dt>${k}</dt>`)
      // R56, BA-45: the email signs in, so it is the first row and there is no number.
      expect(w.signInEmail).toBe(lang === 'fa' ? 'ایمیل ورود' : 'Sign-in email')
      expect(m).toContain(`<dl class="kv"><dt>${w.signInEmail}</dt>`)
      expect(m).not.toContain(`<dt>${w.number}</dt>`)
      expect(m).not.toContain(`<dt>${w.email}</dt>`)
      expect(m).toContain(`href="${portalPaths.password(lang)}"`)
      expect(m).toContain(w.correctStaff)
    }
  })
  it('a patient: to their details; while the admin acts, no "change password"', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'portal-profile-patient'))
      expect(m).toContain(`href="${portalPaths.portal.details(lang)}"`)
      expect(m).not.toContain(homeDict(lang).profile.correctStaff)
      expect(m).toContain(`<dl class="kv"><dt>${homeDict(lang).profile.number}</dt>`)
      expect(m).toContain(`<dt>${homeDict(lang).profile.email}</dt>`)
      expect(main(page(lang, 'portal-profile-acting'))).not.toContain(portalPaths.password(lang))
    }
  })
})

describe('R58, BA-111, DS-121: finding the user to act as', () => {
  it('one field, the role select and a POST form; nothing starts from this page', () => {
    for (const lang of LANGS) {
      const a = homeDict(lang).acting
      const m = main(page(lang, 'admin-act'))
      expect(m).toMatch(/<form class="filters filters--lookup" role="search"[^>]*method="post"/)
      // MK-71, word for word; the look-up of T88 asks for users and opens their profile
      expect(m).toContain(`<label class="label" for="af-q">${a.q}</label>`)
      expect(m).toContain(a.lead)
      expect(m).toContain(`data-combo="${portalPaths.staff.suggest(lang, 'users')}"`)
      expect(m).toContain(`data-open="${portalPaths.admin.act(lang)}*/"`)
      expect(m.indexOf('id="af-q"')).toBeLessThan(m.indexOf('id="af-role"'))
      expect(m.indexOf('id="af-role"')).toBeLessThan(m.indexOf(`>${a.search}</button>`))
      expect(m.match(/<option value="[a-z]*"/g)).toHaveLength(6)
      expect(m).not.toContain('name="reason"')
      expect(m).not.toContain('class="found"')
    }
  })
  it('the found users: name, role, state when not active, and the way to each profile', () => {
    for (const lang of LANGS) {
      const a = homeDict(lang).acting
      const m = main(page(lang, 'admin-act-found'))
      const rows = m.match(/<li>[\s\S]*?<\/li>/g) ?? []
      expect(rows).toHaveLength(5)
      expect(m).toContain(a.found(num(5, lang), lang === 'fa' ? 'نمونه' : 'sample', false))
      expect(rows[3]).toContain(`href="${portalPaths.admin.act(lang)}41/"`)
      expect(rows[4]).toContain(adminDict(lang).statuses.disabled)
      expect(main(page(lang, 'admin-act-none'))).toContain(
        a.none(lang === 'fa' ? 'رضایی' : 'rezaei'),
      )
    }
  })
  it('cr-11-T54, MK-71: a role alone, found or not, and a single match have sentences of their own', () => {
    const user = (id: number): UserRowVM => ({
      id,
      name: 'Sample Assistant',
      role: 'assistant',
      title: null,
      signIn: 'assistant@example.com',
      email: 'assistant@example.com',
      status: 'active',
      linked: [],
      createdAt: '2026-10-04T08:00:00Z',
      lastSignInAt: null,
    })
    for (const lang of LANGS) {
      const a = homeDict(lang).acting
      const shown = (q: string, users: UserRowVM[]) =>
        main(
          renderer.admin.act({
            chrome: portalChrome(lang, 'admin', {}, portalPaths.admin.act),
            users,
            searched: true,
            form: { token: '', values: { q, role: 'assistant' }, errors: [], problem: null },
          }),
        )
      const two = shown('', [user(3), user(4)])
      expect(two).toContain(`${a.foundRole(num(2, lang), false)}</h2>`)
      expect(two).toContain('<option value="assistant" selected="">')
      expect(shown('', [user(3)])).toContain(`${a.foundRole(num(1, lang), true)}</h2>`)
      expect(shown('', [])).toContain(a.noneRole)
      expect(shown('sample', [user(3)])).toContain(
        lang === 'fa' ? '۱ کاربر برای «sample»</h2>' : '1 user for “sample”</h2>',
      )
    }
  })
  it('an empty search and too many searches are said, and take focus', () => {
    for (const lang of LANGS) {
      const a = homeDict(lang).acting
      const bad = main(page(lang, 'admin-act-refused'))
      expect(bad).toContain('data-focus="summary"')
      expect(bad).toContain(a.errors.q.required)
      const slow = main(page(lang, 'admin-act-limited'))
      expect(slow).toContain('role="status"')
      expect(slow).toContain(a.limited)
    }
  })
})

describe('R58, BA-48, BA-111, bug cr-11-T34-regression-1: the profile, the reason, the start', () => {
  it('the whole profile, and a form that starts acting as this login', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'admin-profile'))
      expect(m).toContain('Maryam')
      expect(m).toContain('مریم')
      expect(m).toMatch(
        new RegExp(`<form class="write"[^>]*action="${portalPaths.admin.act(lang)}41/#home-h"`),
      )
      expect(m).toMatch(/<textarea[^>]*name="reason"[^>]*aria-describedby="as-reason-h"/)
      const w = homeDict(lang).profile
      expect(m).toContain(`<dt>${w.number}</dt>`)
      expect(m).toContain(`<dt>${w.email}</dt>`)
      expect(m).not.toContain(`<dt>${w.signInEmail}</dt>`)
      const bad = main(page(lang, 'admin-profile-refused'))
      expect(bad).toContain('data-focus="summary"')
      expect(bad).toContain('href="#as-reason"')
      expect(bad).toContain('>abc</textarea>')
    }
  })
  it('an admin or a closed account: the reason there is no form, and no form', () => {
    for (const lang of LANGS) {
      const p = adminDict(lang).act.problems
      for (const [id, words] of [
        ['admin-profile-admin', p.admin],
        ['admin-profile-closed', p.disabled],
      ] as const) {
        const m = main(page(lang, id))
        expect(m).toContain(words)
        expect(m).not.toContain('name="reason"')
      }
      // R56, DS-121: a member of staff has the email that signs in, once, and no number.
      const w = homeDict(lang).profile
      const admin = main(page(lang, 'admin-profile-admin'))
      expect(admin).toContain(`<dt>${w.signInEmail}</dt>`)
      expect(admin).not.toContain(`<dt>${w.number}</dt>`)
      expect(admin).not.toContain(`<dt>${w.email}</dt>`)
      expect(p.disabled).toBe(lang === 'fa' ? 'این حساب بسته است.' : 'This account is closed.')
    }
  })
})
