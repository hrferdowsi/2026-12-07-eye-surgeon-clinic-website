// (cr-8-T35) The record's writing sections and the versions page from the gallery states, in
// Persian and English: DS-73 (one "who sees this" line above every box, joined with
// aria-describedby), DS-74 (author and time; "Edited"; withdrawn struck through with the word;
// shared marked; controls only as `can` allows), the forms' targets (openapi), a refused form.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { messagesDict } from '../src/i18n/messages.js'
import { notesDict } from '../src/i18n/notes.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-notes-'))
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
      if (s.id.startsWith('record-')) pages.set(`${lang}/${s.id}`, s.render(renderer))
}, 300_000)

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const text = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const entries = (m: string) =>
  [...m.matchAll(/<li class="entry[^"]*">([\s\S]*?)<\/li>/g)].map((x) => x[0])

describe('cr-8-T35, DS-73: one "who sees this" line above every writing box', () => {
  const boxes: [string, string, (w: ReturnType<typeof notesDict>) => string][] = [
    ['record-care', 'cn', (w) => w.care.sees],
    ['record-private', 'pn', (w) => w.private.sees],
    ['record-messages', 'sm', (w) => w.messages.sees],
    ['record-talk', 'tk', (w) => w.talk.sees],
  ]
  it('the line has its id and the box names it in aria-describedby', () => {
    for (const lang of LANGS)
      for (const [id, prefix, sees] of boxes) {
        const m = main(page(lang, id))
        const w = notesDict(lang)
        expect(m).toMatch(
          new RegExp(`<p class="sees" id="${prefix}-sees">[\\s\\S]*?${esc(sees(w))}`),
        )
        expect(m).toMatch(
          new RegExp(`<textarea[^>]*id="${prefix}-text"[^>]*aria-describedby="${prefix}-sees`),
        )
        expect([...m.matchAll(/class="sees"/g)]).toHaveLength(1)
      }
  })
  it('bug cr-11-sit5-functional-3-03, MK-43: each choice of the message form carries its line; the refused form shows the line of the one chosen; sees.js on this section alone', () => {
    for (const lang of LANGS) {
      const words = messagesDict(lang)
      const html = page(lang, 'record-messages')
      const options = [...html.matchAll(/<option value="([^"]*)" data-sees="([^"]*)">([^<]*)</g)]
      expect(options.length).toBeGreaterThan(2)
      for (const [, value, sees, name] of options)
        expect(sees).toBe(
          value === ''
            ? notesDict(lang).messages.sees
            : value === 'all'
              ? words.seesAll
              : words.seesColleague(name ?? ''),
        )
      expect(html).toMatch(/<script[^>]*sees\.[0-9a-f]+\.js/)
      expect(html).not.toMatch(/<script[^>]*combo\./)
      for (const id of ['record-care', 'record-private', 'record-talk'])
        expect(page(lang, id)).not.toMatch(/<script[^>]*sees\./)
      // A message already sent keeps the line that is true for both kinds.
      expect(html).toMatch(/<textarea[^>]*id="sm-\d+-text"[^>]*aria-describedby="sm-sent"/)
    }
  })
  it('each form posts where the contract says', () => {
    for (const lang of LANGS) {
      expect(main(page(lang, 'record-care'))).toContain(
        // (cr-9-T4, bug cr-8-accessibility-p2-1) with #done, the notice's place
        `action="${portalPaths.staff.section(lang, 11, 'care')}#done"`,
      )
      expect(main(page(lang, 'record-private'))).toContain(
        `action="${portalPaths.staff.section(lang, 11, 'private')}#done"`,
      )
      const msgs = main(page(lang, 'record-messages'))
      expect(msgs).toContain(`action="${portalPaths.staff.messages(lang)}#done"`)
      expect(msgs).toContain('name="patient" value="11"')
      const talk = main(page(lang, 'record-talk'))
      expect(talk).toContain(`action="${portalPaths.staff.section(lang, 11, 'talk')}#done"`)
      expect(talk).toContain('name="question" value="yes"')
    }
  })
})

describe('cr-8-T35, DS-74: the entries', () => {
  it('author and time on each; "Edited"; withdrawn struck through with the word; shared marked', () => {
    for (const lang of LANGS) {
      const w = notesDict(lang)
      const list = entries(main(page(lang, 'record-care')))
      expect(list).toHaveLength(5)
      for (const e of list) expect(e).toMatch(/<b><bdi>[^<]+<\/bdi><\/b><span>[^<]+<\/span>/)
      expect(list[0]).toContain(w.sharedTag)
      expect(list[1]).toContain(w.edited)
      expect(list[1]).toContain(`<b><bdi>${w.you}</bdi></b>`)
      expect(list[3]).toContain('entry--gone')
      expect(list[3]).toContain(w.withdrawn)
      expect(list[3]).toContain('<s>')
      expect(list[4]).toContain(
        w.actingFor(lang === 'fa' ? 'مدیر نمونه' : 'Sample Administrator', ''),
      )
    }
  })
  it('controls only as `can` allows: the assistant edits her own; the doctor shares his', () => {
    for (const lang of LANGS) {
      const w = notesDict(lang)
      const a = entries(main(page(lang, 'record-care')))
      expect(text(a[0] ?? '')).not.toContain(w.share)
      expect(text(a[0] ?? '')).not.toContain(w.unshare)
      expect(a[1]).toContain(`action="${portalPaths.staff.note(lang, 302, 'edit')}"`)
      expect(a[1]).toContain(`action="${portalPaths.staff.note(lang, 302, 'withdraw')}"`)
      expect(a[1]).toContain(`href="${portalPaths.staff.noteVersions(lang, 302)}"`)
      for (const e of a.slice(2)) expect(e).not.toContain('<form')
      const d = entries(main(page(lang, 'record-care-doctor')))
      expect(d[0]).toContain(`action="${portalPaths.staff.note(lang, 301, 'unshare')}"`)
      expect(text(d[0] ?? '')).toContain(w.unshare)
      expect(d[1]).not.toContain('<form')
    }
  })
  it('messages: from and to, unread marked, reply opens the thread', () => {
    for (const lang of LANGS) {
      const w = notesDict(lang)
      const list = entries(main(page(lang, 'record-messages')))
      expect(list).toHaveLength(3)
      expect(list[0]).toContain('entry--mine')
      expect(list[1]).toContain(w.messages.unread)
      expect(text(list[2] ?? '')).toContain(w.messages.all)
      expect(list[1]).toContain(`href="${portalPaths.staff.thread(lang, 21)}"`)
    }
  })
  it('talk: a question marked, the patient named as the patient, what the patient sees', () => {
    for (const lang of LANGS) {
      const w = notesDict(lang)
      const m = main(page(lang, 'record-talk'))
      expect(text(m)).toContain(w.talk.answered)
      expect(text(m)).toContain(`(${w.talk.patient})`)
      expect(text(m)).toContain(w.talk.shared)
      expect(text(m)).toContain(w.talk.sharedNote)
      const empty = main(page(lang, 'record-talk-empty'))
      expect(text(empty)).toContain(w.talk.none)
      expect(text(empty)).toContain(w.talk.sharedNone)
    }
  })
})

describe('cr-8-T35, WCAG 3.3.1: a refused form', () => {
  it('the summary takes focus and links to the box; the error is beside it and tied to it', () => {
    for (const lang of LANGS) {
      const w = notesDict(lang)
      const m = main(page(lang, 'record-care-refused'))
      expect(m).toMatch(/class="errsum" role="alert" tabindex="-1" data-focus="summary"/)
      expect(m).toContain('href="#cn-text"')
      expect(m).toMatch(/id="cn-text"[^>]*aria-invalid="true"/)
      expect(m).toContain(`<p class="error" id="cn-text-e">`)
      expect(text(m)).toContain(w.text.required)
      const msg = main(page(lang, 'record-messages-refused'))
      expect(msg).toContain('href="#sm-to"')
      expect(msg).toMatch(/id="sm-to"[^>]*aria-invalid="true"/)
      const gone = main(page(lang, 'record-care-withdrawn'))
      expect(gone).toContain('role="alert"')
      expect(text(gone)).toContain(w.problems.withdrawn)
    }
  })
})

describe('cr-8-T35, R75, BA-68: the versions page', () => {
  it('each version with its number, editor and time, and a link back to the section', () => {
    for (const lang of LANGS) {
      const w = notesDict(lang)
      const m = main(page(lang, 'record-versions'))
      expect(text(m)).toContain(w.versionsPage.kinds.note)
      expect(entries(m)).toHaveLength(2)
      expect(m).toContain(`href="${portalPaths.staff.section(lang, 11, 'care')}"`)
    }
  })
  it('the record shows its sections, the open one marked', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'record-private-empty'))
      expect(m).toContain(
        `href="${portalPaths.staff.section(lang, 11, 'private')}" aria-current="page"`,
      )
      expect(text(m)).toContain(notesDict(lang).private.none)
    }
  })
})
