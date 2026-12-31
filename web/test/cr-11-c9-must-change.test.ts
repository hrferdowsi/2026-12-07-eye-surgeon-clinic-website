// (cr-11-T131; R33b, BA-146, MK-93, off-states.fa.html#move) A visit whose time must change: the
// sentence with the office's number above the details of "check a booking", on the confirmation, on
// paper and on the patient page; the count on the staff homes, leading to the first day concerned.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang, type Lang, type StaffHomeVM } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { galleryStates } from '../src/fixtures/states.js'
import { formatPhone } from '../src/format.js'
import { dict } from '../src/i18n/index.js'
import { THEATRE } from '../src/images/manifest.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-c9-move-'))
const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const CORE: CoreLang[] = ['fa', 'en']
const config = testConfig('sample')
let renderer: WebRenderer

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
}, 300_000)

const mainOf = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const open = (lang: Lang, id: string) => {
  const state = galleryStates(config).find((s) => s.id === id)
  if (state === undefined) throw new Error(id)
  return mainOf(state.render(renderer, lang))
}
const portal = (lang: CoreLang, id: string) => {
  const state = portalStates().find((s) => s.id === `portal-patient-${id}`)
  if (state === undefined) throw new Error(id)
  return mainOf(state.render(renderer, lang))
}
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const WARNING =
  /<p class="notice notice--warn(?: callus| before-ticket)?" role="status">[\s\S]*?<\/p>/

describe('MK-93: the public pages, in four languages', () => {
  it('asks to call and gives the number, above the details', () => {
    for (const lang of LANGS)
      for (const id of ['check-must-change', 'ticket-must-change']) {
        const m = open(lang, id)
        const notice = WARNING.exec(m)?.[0] ?? ''
        expect(text(notice), `${lang} ${id}`).toContain(dict(lang).forms.done.mustChange)
        expect(text(notice)).toContain(formatPhone(config.office.phone, lang))
        expect(notice).toMatch(/href="tel:\+/)
        expect(m.indexOf(notice)).toBeLessThan(m.indexOf('class="ticket'))
      }
  })
  it('does not also say that nothing more is to be done', () => {
    for (const lang of LANGS) {
      const t = dict(lang).forms.done
      expect(text(open(lang, 'ticket-must-change'))).not.toContain(t.nothingMore)
      expect(text(open(lang, 'ticket-must-change'))).toContain(t.toCancel)
      expect(text(open(lang, 'ticket-details'))).toContain(t.nothingMore)
    }
  })
  it('stands on the paper too', () => {
    for (const lang of LANGS) {
      const slip = (id: string) => open(lang, id).split('class="slip ')[1] ?? ''
      expect(text(slip('ticket-must-change'))).toContain(dict(lang).forms.done.mustChange)
      expect(text(slip('ticket-must-change'))).toContain(formatPhone(config.office.phone, lang))
      expect(slip('ticket-details')).not.toContain('slip__must')
    }
  })
  it('is not said of any other visit', () => {
    for (const lang of LANGS)
      for (const id of ['check-result', 'ticket-details', 'check-found-cancelled'])
        expect(text(open(lang, id))).not.toContain(dict(lang).forms.done.mustChange)
  })
})

describe('BA-146: the patient page', () => {
  it('on the home for the next visit, and on the one row it is about', () => {
    for (const lang of CORE) {
      const said = dict(lang).forms.done.mustChange
      expect(text(portal(lang, 'home-must-change'))).toContain(said)
      expect(text(portal(lang, 'home'))).not.toContain(said)
      const rows = portal(lang, 'visits-must-change').split('<li class="row"').slice(1)
      expect(rows.map((r) => text(r).includes(said))).toEqual([true, false])
    }
  })
})

describe('BA-146: the staff homes', () => {
  const home = (lang: CoreLang, mustChange: StaffHomeVM['mustChange']) => {
    const state = portalStaffStates(config, lang).find((s) => s.id === 'assistant-home')
    if (state === undefined) throw new Error('assistant-home')
    const staffPortal = {
      ...renderer.staffPortal,
      home: (vm: StaffHomeVM) => renderer.staffPortal.home({ ...vm, mustChange }),
    }
    return mainOf(state.render({ ...renderer, staffPortal }))
  }
  it('bug cr-11-sit4-mobile-2-1, DS-113: they are the first card, with the first day and what to do; no line above', () => {
    for (const lang of CORE) {
      const fa = lang === 'fa'
      const m = home(lang, { count: 2, first: '2026-12-16' })
      const href = portalPaths.staff.daysOf(lang, '2026-12-16', 'office')
      const first = m.slice(m.indexOf('<ul class="cards">'), m.indexOf('</li>'))
      expect(
        first.startsWith(`<ul class="cards"><li><a class="card card--act" href="${href}">`),
      ).toBe(true)
      expect(first).toContain(`<b>${fa ? '۲ نوبت باید تغییر کند' : '2 visits must change'}</b>`)
      expect(first).toContain(
        `<span class="line">${fa ? 'چهارشنبه ۲۵ آذر · به بیمار تلفن بزنید' : 'Wednesday 16 December · phone the patient'}</span>`,
      )
      // The name says the number: no disc repeats it.
      expect(first).not.toContain('class="count"')
      expect(m.slice(0, m.indexOf('<ul class="cards">'))).not.toMatch(/باید تغییر کند|must change/)
      expect(m.split(`href="${href}"`)).toHaveLength(2)
    }
    expect(home('en', { count: 1, first: '2026-12-16' })).toContain('1 visit must change')
  })
  it('says nothing at none, and to a doctor', () => {
    for (const lang of CORE)
      expect(home(lang, null)).not.toMatch(/باید تغییر کند|must change|\/staff\/closures\/2026/)
  })
})
