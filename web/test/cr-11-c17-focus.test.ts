// Cycle 17: what takes the focus after an answer, with no script (`autofocus`), and the day list's
// `back` on "Link to this record". Bugs cr-11-sit7-accessibility-2, cr-11-sit9-accessibility-2-1,
// -2-2, cr-11-sit10-accessibility-3-4, cr-11-sit10-functional-2.
import type { SignUpVM, StaffRecordVM, StaffConfirmVM } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { changedVm } from './support/changed-vm.js'
import { fixtureContent } from './support/content-fixture.js'

const LANGS = ['fa', 'en'] as const
type CoreLang = (typeof LANGS)[number]
const config = testConfig('sample')
let renderer: WebRenderer

beforeAll(async () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-c17-'))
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
})

const portal = (lang: CoreLang, id: string, r = renderer): string => {
  const state = portalStates().find((s) => s.id === `portal-${id}`)
  if (state === undefined) throw new Error(`no gallery state ${id}`)
  return state.render(r, lang)
}
const staff = (lang: CoreLang, id: string, r = renderer): string => {
  const state = portalStaffStates(config, lang).find((s) => s.id === id)
  if (state === undefined) throw new Error(`no gallery state ${id}`)
  return state.render(r)
}
/** The tags that ask for the focus as the page loads. */
const auto = (html: string) => html.match(/<[a-z][^>]*\sautofocus=""[^>]*>/gi) ?? []
const ALERT: unknown = expect.stringMatching(/notice--danger[^>]*alert/)

describe.each(LANGS)('the focus without the script (%s)', (lang) => {
  it.each([
    ['password-first-mismatch', ['p-again']],
    ['password-first-refused', ['p-new', 'p-agree']],
    ['password-change-errors', ['p-current', 'p-new']],
  ])('%s: a summary takes it, and each line leads to its field', (id, fields) => {
    const html = portal(lang, id)
    expect(auto(html)).toEqual([expect.stringMatching(/class="errsum"[^>]*role="alert"/)])
    const box = /<div class="errsum"[\s\S]*?<\/div>/.exec(html)?.[0] ?? ''
    expect([...box.matchAll(/href="#([^"]+)">([^<]+)</g)].map((m) => m[1])).toEqual(fields)
    for (const f of fields) expect(html).toContain(`id="${f}"`)
  })

  it.each(['password-locked', 'signup-failed'])('%s: the refusal takes it', (id) => {
    expect(auto(portal(lang, id))).toEqual([ALERT])
  })

  it('a sign-up sent twice: the answer takes it', () => {
    const r = changedVm(renderer, 'signUp', (vm: SignUpVM) => ({
      ...vm,
      form: { ...vm.form, problem: 'token_reused' },
    }))
    expect(auto(portal(lang, 'signup', r))).toEqual([expect.stringMatching(/role="status"/)])
  })

  it.each(['otp-signup', 'otp-staff', 'patient-book-time'])('%s: its heading takes it', (id) => {
    expect(auto(portal(lang, id))).toEqual([expect.stringMatching(/^<h1/)])
  })

  it.each(['signup', 'password-first', 'password-change', 'patient-details'])(
    '%s, only opened: nothing takes it',
    (id) => {
      expect(auto(portal(lang, id))).toEqual([])
    },
  )

  it('the deletion asked a second time: the line that says it waits is #done, once on the page', () => {
    const done = (html: string) => html.match(/<[a-z][^>]*\sid="done"[^>]*>/g) ?? []
    const again = portal(lang, 'patient-details-erase-waiting')
    expect(done(again)).toEqual([expect.stringMatching(/role="status".*tabindex="-1"/)])
    expect(auto(again)).toEqual([])
    // The first answer has the frame's notice, which keeps the id.
    const first = portalStates().filter((s) => s.id.startsWith('portal-patient-details-erase'))
    expect(first.length).toBeGreaterThan(2)
    for (const s of first) expect(done(s.render(renderer, lang)).length, s.id).toBeLessThan(2)
  })
})

describe.each(LANGS)('the refusals of the staff pages without a summary (%s)', (lang) => {
  it('a refused press on the emails, in every state', () => {
    const states = portalStaffStates(config, lang).filter((s) =>
      s.id.startsWith('record-emails-refused-'),
    )
    expect(states.length).toBeGreaterThan(2)
    for (const s of states)
      expect(auto(s.render(renderer)), s.id).toEqual([
        expect.stringMatching(/class="error kv__note" role="alert"/),
      ])
  })
  it('a delete refused because the booking is linked', () => {
    const r = changedVm(renderer, 'confirm', (vm: StaffConfirmVM) => ({
      ...vm,
      form: { ...vm.form, problem: 'linked' },
    }))
    expect(auto(staff(lang, 'portal-staff-delete-booking', r))).toEqual([ALERT])
    expect(auto(staff(lang, 'portal-staff-delete-booking'))).toEqual([])
  })
  it.each(['care', 'private'])('an entry of %s that was withdrawn meanwhile', (section) => {
    const r = changedVm(renderer, 'record', (vm: StaffRecordVM) =>
      'form' in vm.body
        ? { ...vm, body: { ...vm.body, form: { ...vm.body.form, problem: 'withdrawn' } } }
        : vm,
    )
    expect(auto(staff(lang, `record-${section}`, r))).toEqual([ALERT])
  })
})

describe('bug cr-11-sit10-functional-2: "Link to this record" names the list it was pressed on', () => {
  it.each(LANGS)('as "Check in" does (%s)', (lang) => {
    let forms = 0
    for (const s of portalStaffStates(config, lang)) {
      const html = s.render(renderer)
      const all = html.match(/<form[^>]*data-staff-action[\s\S]*?<\/form>/g) ?? []
      const back = (f: string) => /name="back" value="([^"]*)"/.exec(f)?.[1]
      const links = all.filter((f) => f.includes('name="only" value="link"'))
      if (links.length === 0) continue
      const checkIn = all.find((f) => f.includes('/check-in/'))
      for (const f of links) {
        forms++
        expect(back(f), s.id).toMatch(/\/staff\/day\/\d{4}-\d\d-\d\d\//)
        if (checkIn !== undefined) expect(back(f), s.id).toBe(back(checkIn))
      }
    }
    expect(forms).toBeGreaterThan(0)
  })
})
