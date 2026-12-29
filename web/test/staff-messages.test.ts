// (cr-8-T35) The Messages section, one thread and the counts on the record's section names
// (S55, DS-73, DS-74, DS-76; R75, R76; BA-69; openapi 1.16.0 StaffRecordVM.counts; staff.fa.html
// #messages), from the gallery states, in Persian and English.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { notesDict } from '../src/i18n/notes.js'
import { portalDict } from '../src/i18n/portal.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-msgs-'))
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
  const config = testConfig('sample')
  for (const lang of LANGS)
    for (const s of portalStaffStates(config, lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
}, 300_000)

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const digit = (lang: CoreLang, n: number) =>
  new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en').format(n)
const count = (lang: CoreLang, n: number) =>
  `<span class="count">${digit(lang, n)}<span class="vh"> ${portalDict(lang).countHidden}</span></span>`
const section = (html: string, id: string) =>
  new RegExp(`<section class="stack" aria-labelledby="${id}">[\\s\\S]*?</section>`).exec(
    html,
  )?.[0] ?? ''

describe('cr-8-T35, S55, DS-76: the Messages section', () => {
  it('two lists, each with a count that matches its unread items, the header’s hidden word on each', () => {
    for (const lang of LANGS) {
      const w = notesDict(lang)
      const m = main(page(lang, 'staff-messages'))
      expect(m).toContain(`<h1>${w.inbox.title}</h1>`)
      const pt = section(m, 'm-pt')
      expect(pt).toContain(`<h2 id="m-pt">${w.inbox.patients}${count(lang, 2)}</h2>`)
      expect(pt.match(/<li class="entry"/g)?.length).toBe(2)
      const st = section(m, 'm-st')
      expect(st).toContain(`<h2 id="m-st">${w.inbox.colleagues}${count(lang, 1)}</h2>`)
      expect(st.match(/tag tag--new/g)?.length).toBe(1)
    }
  })
  it('a reply links to the patient’s conversation; a message to its thread and its record, or says it has no patient', () => {
    for (const lang of LANGS) {
      const w = notesDict(lang)
      const m = main(page(lang, 'staff-messages'))
      expect(m).toMatch(/href="(\/en)?\/staff\/patients\/\d+\/talk\/"/)
      expect(m).toContain(`href="${portalPaths.staff.thread(lang, 21)}"`)
      expect(m).toMatch(/href="(\/en)?\/staff\/patients\/\d+\/messages\/"/)
      expect(m).toContain(w.inbox.noPatient)
      // The section is marked as the open one in the header.
      expect(page(lang, 'staff-messages')).toMatch(
        new RegExp(`href="${portalPaths.staff.messages(lang)}" aria-current="page"`),
      )
    }
  })
  it('empty: the words under each heading, no count', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'staff-messages-empty'))
      expect(m.split(notesDict(lang).inbox.none).length - 1).toBe(2)
      expect(m).not.toContain('class="count"')
    }
  })
  it('a new message about no patient: its box has the who-sees line, joined by aria-describedby; refused, the form is open with its summary', () => {
    for (const lang of LANGS) {
      const w = notesDict(lang)
      const ok = main(page(lang, 'staff-messages'))
      expect(ok).toMatch(/<details class="more">/)
      expect(ok).toContain(`<p class="sees" id="nm-sees">`)
      expect(ok).toMatch(/<textarea[^>]*aria-describedby="nm-sees nm-c"/)
      expect(ok).not.toContain('name="patient"')
      const bad = main(page(lang, 'staff-messages-refused'))
      expect(bad).toMatch(/<details class="more" open="">/)
      expect(bad).toContain('data-focus="summary"')
      expect(bad).toContain('href="#nm-to"')
      expect(bad).toContain(w.to.required)
    }
  })
})

describe('cr-8-T35, BA-69: one thread', () => {
  it('its messages with author, addressee, time, marks and controls only as allowed; the reply goes to the thread', () => {
    for (const lang of LANGS) {
      const w = notesDict(lang)
      const m = main(page(lang, 'staff-thread'))
      expect(m).toContain(`<h1 tabindex="-1">${w.inbox.thread}</h1>`)
      expect(m.match(/<li class="entry/g)?.length).toBe(2)
      expect(m).toContain(`action="${portalPaths.staff.message(lang, 321, 'edit')}"`)
      expect(m).not.toContain(`action="${portalPaths.staff.message(lang, 322, 'edit')}"`)
      expect(m).toContain('<input type="hidden" name="thread" value="21"/>')
      expect(m).not.toContain('name="patient"')
      expect(m).toContain(w.inbox.threadSees)
      expect(m).toMatch(/<textarea[^>]*aria-describedby="th-sees th-c"/)
      expect(m).toContain(`href="${portalPaths.staff.messages(lang)}"`)
    }
  })
  it('refused: the summary takes focus and the error is beside the box', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'staff-thread-refused'))
      expect(m).toContain('data-focus="summary"')
      expect(m).toMatch(/aria-describedby="th-sees th-c th-text-e"/)
    }
  })
})

describe('DS-76, change request record-section-counts (1.16.0): counts on the record’s section names', () => {
  it('a count with the hidden word where the server sends one above 0; none for 0 or absent', () => {
    for (const lang of LANGS) {
      const nav = /<nav class="tabs tabs--wrap tabs--sub tabs--rec"[\s\S]*?<\/nav>/.exec(
        page(lang, 'record-messages-counts'),
      )?.[0]
      expect(nav).toBeDefined()
      expect(nav?.match(/class="count"/g)?.length).toBe(2)
      expect(nav).toContain(count(lang, 1))
      expect(nav).toContain(count(lang, 2))
      const plain = /<nav class="tabs tabs--wrap tabs--sub tabs--rec"[\s\S]*?<\/nav>/.exec(
        page(lang, 'record-messages'),
      )?.[0]
      expect(plain).not.toContain('class="count"')
    }
  })
})
