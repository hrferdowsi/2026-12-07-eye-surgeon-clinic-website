// The bugs of sit round 3 on the pages where a visit meets a record, from the gallery, in both
// languages. (cr-11-sit3-accessibility-2-1; WCAG 2.4.4, 2.4.6) Buttons that say the same on every
// record are described by their record, by ids that stand on the page once.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-c10-bugs-'))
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
      pages.set(`${lang}/${s.id}`, s.render(renderer))
})

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replaceAll('&#x27;', "'")
    .replace(/\s+/g, ' ')
    .trim()

describe.each(LANGS)('sit round 3 (%s)', (lang) => {
  const t = lang === 'fa' ? staffFa : staffEn
  const v = t.visit
  const main = (id: string) =>
    /<main\b[\s\S]*<\/main>/.exec(pages.get(`${lang}/${id}`) ?? '')?.[0] ?? ''
  /** Every button and link with one of these labels, with the text of what describes it. */
  const described = (html: string, labels: string[]) =>
    [...html.matchAll(/<(button|a)\b([^>]*)>([\s\S]*?)<\/\1>/g)]
      .filter((m) => labels.includes(text(m[3] ?? '')))
      .map((m) =>
        (/aria-describedby="([^"]+)"/.exec(m[2] ?? '')?.[1] ?? '')
          .split(' ')
          .map((id) => {
            const at = [
              ...html.matchAll(
                new RegExp(`<(\\w+)\\b[^>]*\\bid="${id}"[^>]*>([\\s\\S]*?)</\\1>`, 'g'),
              ),
            ]
            expect(at, `${id} once`).toHaveLength(1)
            return text(at[0]?.[2] ?? '')
          })
          .join(' '),
      )

  it('accessibility-2-1: on the visits list the link button and "Open the record" say whose, in both drawings', () => {
    const html = main('portal-staff-visits-match')
    const rows = [...html.matchAll(/<li class="visit"[^>]*>([\s\S]*?)<\/li>/g)].map(
      (m) => m[1] ?? '',
    )
    const labels = [v.match.link, v.openVisitRecord]
    // The second visit has three records, one of them archived: two buttons and three links.
    for (const drawing of (rows[1] ?? '').split('class="v v--narrow')) {
      const all = described(drawing, labels)
      expect(all).toHaveLength(5)
      // Two controls of one record share a name; no two records do.
      expect(new Set(all.map((x) => x.slice(0, x.search(/[0-9۰-۹]{7}/) + 7))).size).toBe(3)
      const time = /class="v__time"[^>]*>([^<]*)/.exec(drawing)?.[1] ?? 'no time'
      const sends = described(drawing, [v.match.link])
      expect(sends).toHaveLength(2)
      for (const x of sends) expect(x).toContain(time)
      expect(drawing.split('role="group" aria-labelledby="')).toHaveLength(4)
    }
    expect(described(html, [...labels, v.match.other]).filter((x) => x === '')).toEqual([])
  })
  it('accessibility-2-1: "link to another record" and "remove the link" say whose, and of which visit', () => {
    const all = described(main('portal-staff-visits'), [v.wrong.another, v.wrong.remove])
    expect(all.length).toBeGreaterThan(0)
    for (const x of all) expect(x).toMatch(/[0-9۰-۹]{7} .*[0-9۰-۹]{1,2}:[0-9۰-۹]{2}/)
  })
  it.each(['link', 'link-before-day', 'link-results', 'link-again', 'link-again-results'])(
    'accessibility-2-1: %s: each choice is described by its record and the visit',
    (id) => {
      const html = main(id)
      const lists = [...html.matchAll(/<ol class="rows">([\s\S]*?)<\/ol>/g)].map((m) => m[1] ?? '')
      const when = text(/id="ci-when">([\s\S]*?)<\/span>/.exec(html)?.[1] ?? '')
      expect(when).not.toBe('')
      for (const list of lists)
        for (const row of list.split('<li ').slice(1)) {
          const number = /[0-9۰-۹]{7}/.exec(text(row))?.[0] ?? 'no number'
          const buttons = /<button[\s\S]*?<\/button>/.exec(row)?.[0]
          const own = `${row}<span id="ci-when">${when}</span>`
          for (const x of described(own, [v.openRecord])) expect(x).toContain(number)
          if (buttons === undefined) continue
          const [x = ''] = described(own, [v.thisOne, v.thisOneLink, v.match.link])
          expect(x).toContain(number)
          expect(x).toContain(when)
        }
    },
  )
  it('accessibility-2-3: a new record opens on its heading; sent back, on its error summary', () => {
    for (const id of ['record-new', 'record-new-desk', 'record-new-started']) {
      const html = main(id)
      expect(html, id).toContain(`<h1 tabindex="-1" data-focus="heading">${t.record.heading}</h1>`)
      expect(html.split('data-focus="'), id).toHaveLength(2)
    }
    const refused = main('record-new-errors')
    expect(refused).toContain(`<h1 tabindex="-1">${t.record.heading}</h1>`)
    expect(refused.split('data-focus="')).toHaveLength(2)
    expect(refused).toContain('data-focus="summary"')
  })
  const rows = (id: string) =>
    [...main(id).matchAll(/<li class="row[\s\S]*?<\/li>/g)].map((m) => m[0])
  it('functional-2-02, R70a: a record that has only the typed number says that name and phone differ', () => {
    const [, other = ''] = rows('link-conflict')
    expect(text(other)).toContain(`${v.match.same} ${v.match.what.number}. ${v.match.conflict}`)
    // It may still be linked: the name on the booking can be a parent's.
    expect(other).toContain(v.thisOne)
    for (const id of ['link', 'link-again']) expect(main(id)).not.toContain(v.match.conflict)
  })
  it('functional-2-01, BA-143, Q23: an archived record is marked and has no button to link it', () => {
    const [archived = '', other = ''] = rows('link-conflict')
    expect(archived).toContain(`>${t.patients.archived}</span>`)
    expect(archived).not.toContain('<form')
    expect(archived).toContain(v.openRecord)
    // The first record that can be linked has the filled button.
    expect(other).toMatch(/<button class="btn btn--s"/)
    expect(other).not.toContain(t.patients.archived)
  })
  it('cr-11-T146, 1.27.10: the record linked now says what agrees, when the server sends it', () => {
    const [now = '', other = ''] = rows('link-again')
    expect(text(now)).toContain(`${v.match.same} ${v.match.what.phone}${t.sep}${v.match.what.name}`)
    expect(text(other)).toContain(`${v.match.same} ${v.match.what.phone}`)
  })
  it.each(['record-similar', 'record-similar-desk'])(
    'accessibility-2-1: %s: "open the record" and "add the email" say whose',
    (id) => {
      const r = t.record
      const all = described(main(id), [r.open, r.openAndAdd, r.linkAndAdd, r.checkInAndAdd])
      expect(all.length).toBeGreaterThan(1)
      for (const x of all) expect(x).toMatch(/[0-9۰-۹]{7}/)
    },
  )
})
