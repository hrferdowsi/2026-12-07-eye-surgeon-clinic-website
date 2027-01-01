// (cr-8-T35) The Messages section, one thread and the counts on the record's section names
// (S55, DS-73, DS-74, DS-76; R75, R76; BA-69; openapi 1.16.0 StaffRecordVM.counts); (cr-11-T47)
// as a messaging app (DS-117, DS-118; BA-109, R102; staff.*.html#messages, #thread), from the
// gallery states, in Persian and English.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { messagesDict } from '../src/i18n/messages.js'
import { notesDict } from '../src/i18n/notes.js'
import { patientDict } from '../src/i18n/patient.js'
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
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;|\u00a0/g, ' ')
    .replace(/&#x27;/g, "'")
/** The rows of the list, each as its link. */
const rows = (html: string) => html.match(/<a class="conv[\s\S]*?<\/a>/g) ?? []
const bubbles = (html: string) => html.match(/<li class="bubble[\s\S]*?<\/li>/g) ?? []

describe('cr-11-T47, DS-117, BA-109: the list of conversations', () => {
  it('colleagues and patients in one list, latest first, each named with its kind and its last message', () => {
    for (const lang of LANGS) {
      const w = messagesDict(lang)
      const m = main(page(lang, 'staff-messages'))
      expect(m).toContain(`<h1>${notesDict(lang).inbox.title}</h1>`)
      const all = rows(m)
      expect(all).toHaveLength(6)
      const at = all.map((r) => /dateTime="([^"]+)"/i.exec(r)?.[1] ?? '')
      expect(at).toEqual([...at].sort().reverse())
      expect(all.map((r) => text(r).includes(`${w.patient} ·`))).toEqual([
        true,
        true,
        false,
        false,
        false,
        true,
      ])
      expect(text(all[2] ?? '')).toContain(`${w.colleague} ·`)
      expect(all[0]).toContain(`href="${portalPaths.staff.patientThread(lang, 11)}#last"`)
      expect(all[2]).toContain(`href="${portalPaths.staff.thread(lang, 21)}#last"`)
      expect(page(lang, 'staff-messages')).toMatch(
        new RegExp(`href="${portalPaths.staff.messages(lang)}" aria-current="page"`),
      )
    }
  })
  it('DS-117: an unread one says so in words, not only by its dot; a withdrawn last message has no text', () => {
    for (const lang of LANGS) {
      const all = rows(main(page(lang, 'staff-messages')))
      const unread = `<span class="vh">${messagesDict(lang).unread}</span>`
      expect(all.map((r) => r.includes(unread))).toEqual([true, true, true, false, false, false])
      expect(text(all[4] ?? '')).toContain(notesDict(lang).withdrawn)
      expect(text(all[3] ?? '')).toContain(notesDict(lang).messages.all)
    }
  })
  it('BA-109: the filter names the list it shows, with a count of the unread of each kind', () => {
    for (const lang of LANGS) {
      const w = messagesDict(lang)
      for (const [id, chosen] of [
        ['staff-messages', w.all],
        ['staff-messages-patients', w.patients],
        ['staff-messages-colleagues', w.colleagues],
      ] as const) {
        const nav = /<nav class="msgs__filter"[\s\S]*?<\/nav>/.exec(page(lang, id))?.[0] ?? ''
        expect(nav).toContain(`aria-label="${w.filter}"`)
        expect(nav.match(/aria-current/g)).toHaveLength(1)
        expect(nav).toContain(`aria-current="true">${chosen}`)
        expect(nav).toContain(`${w.patients}${count(lang, 2)}`)
        expect(nav).toContain(`${w.colleagues}${count(lang, 1)}`)
        expect(nav).toContain(`href="${portalPaths.staff.messageList(lang, 'patients')}"`)
      }
      expect(main(page(lang, 'staff-messages-colleagues'))).toContain(
        `<a href="${portalPaths.staff.messageList(lang, 'colleagues')}before/1765184400-50/">`,
      )
    }
  })
  it('S55: empty: one sentence in the list’s place, no count in the filter', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'staff-messages-empty'))
      expect(m).toContain(`<p class="soft">${messagesDict(lang).none}</p>`)
      expect(m).not.toContain('class="count"')
      expect(rows(m)).toHaveLength(0)
    }
  })
  it('cr-11-T91: a new message is a link to its own page, not a form in the list', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'staff-messages'))
      expect(m).toContain(`href="${portalPaths.staff.newMessage(lang)}"`)
      expect(m).not.toContain('<form')
    }
  })
  it('1.27.7: the time today, "yesterday", else the day; without the server’s day, the day', () => {
    const times = (lang: CoreLang, id: string) =>
      rows(main(page(lang, id))).map((r) => /<time[^>]*>([^<]*)/.exec(r)?.[1])
    const yesterday = messagesDict('fa').yesterday
    expect(times('fa', 'staff-messages').slice(0, 4)).toEqual([
      '۰۸:۱۵',
      yesterday,
      yesterday,
      '۱۷ آذر',
    ])
    expect(times('en', 'staff-messages').slice(0, 4)).toEqual([
      '08:15',
      'Yesterday',
      'Yesterday',
      '8 December',
    ])
    expect(times('en', 'staff-messages-before').slice(0, 2)).toEqual(['10 December', '9 December'])
  })
  it('1.27.7: whom a colleagues’ conversation is about, and an account in the other language', () => {
    const kinds = (lang: CoreLang, id: string) =>
      rows(main(page(lang, id))).map((r) =>
        text(/<span class="conv__kind">[\s\S]*?<\/span>/.exec(r)?.[0] ?? '').trim(),
      )
    expect(kinds('fa', 'staff-messages')[2]).toMatch(/^همکار · دربارهٔ .+ ·$/)
    expect(kinds('en', 'staff-messages')[2]).toMatch(/^Colleague · about .+ ·$/)
    expect(kinds('fa', 'staff-messages')[5]).toBe('بیمار · انگلیسی ·')
    // English is this page's own language: nothing to say
    expect(kinds('en', 'staff-messages')[5]).toBe('Patient ·')
    expect(kinds('en', 'staff-messages-before')[2]).toBe('Colleague ·')
  })
})

describe('cr-11-T47, DS-118, BA-69: one conversation', () => {
  it('with a colleague: who, about whom, the open row marked, the messages under their day, a menu only as allowed', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'staff-thread'))
      const name = testConfig('sample').doctor.name[lang]
      expect(m).toContain(`<h2 id="th-h" tabindex="-1"><bdi>${name}</bdi></h2>`)
      expect(m).toMatch(/href="(\/en)?\/staff\/patients\/11\/messages\/"/)
      const open = rows(m).filter((r) => r.includes('aria-current="true"'))
      expect(open).toHaveLength(1)
      expect(open[0]).toContain(`${portalPaths.staff.thread(lang, 21)}#last`)
      const b = bubbles(m)
      expect(b).toHaveLength(2)
      expect(b[0]).toContain('bubble--mine')
      expect(b[1]).toContain('id="last"')
      expect(m.match(/<h3 class="dayhead">/g)).toHaveLength(1)
      expect(m.match(/<details class="vmenu/g)).toHaveLength(1)
      expect(m).toContain(`aria-label="${messagesDict(lang).menu}"`)
      expect(m).toContain(`action="${portalPaths.staff.message(lang, 321, 'edit')}"`)
      expect(m).not.toContain(`action="${portalPaths.staff.message(lang, 322, 'edit')}"`)
      expect(m).toContain(
        `<a class="back" href="${portalPaths.staff.messages(lang)}" aria-label="${messagesDict(lang).back}">`,
      )
    }
  })
  it('MK-43, DS-73: the reply goes to the conversation and says who reads it: the colleague, all staff, or the patient', () => {
    for (const lang of LANGS) {
      const w = messagesDict(lang)
      const m = main(page(lang, 'staff-thread'))
      expect(m).toContain('<input type="hidden" name="thread" value="21"/>')
      expect(m).not.toContain('name="patient"')
      expect(m).toMatch(/<textarea[^>]*aria-describedby="th-sees th-c"/)
      const sees = (id: string) =>
        text(/<p class="sees" id="th-sees">[\s\S]*?<\/p>/.exec(page(lang, id))?.[0] ?? '')
      const name = testConfig('sample').doctor.name[lang]
      expect(sees('staff-thread')).toBe(w.seesColleague(name))
      expect(sees('staff-thread-all')).toBe(w.seesAll)
      expect(sees('staff-patient-thread')).toBe(w.seesPatient)
      // the admin reads two others' conversation: both are named
      expect(sees('staff-thread-admin')).toContain(name)
    }
  })
  it('R75, MK-40: a withdrawn message stays, struck through, with the word and no menu', () => {
    for (const lang of LANGS) {
      const [first = ''] = bubbles(main(page(lang, 'staff-thread-withdrawn')))
      expect(first).toContain('bubble--gone')
      expect(first).toContain('<s>')
      expect(first).toContain(notesDict(lang).withdrawn)
      expect(first).not.toContain('<details')
    }
  })
  it('R102: with a patient: the question marked, the office at one side, the safety line and the way back to this page', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'staff-patient-thread'))
      const b = bubbles(m)
      expect(b.map((x) => x.includes('bubble--mine'))).toEqual([true, false, true, true, false])
      expect(b.map((x) => x.includes('bubble--ask'))).toEqual([false, false, true, false, false])
      expect(m).toContain(notesDict(lang).talk.waiting)
      expect(m.match(/<details class="vmenu/g)).toHaveLength(1)
      expect(m).toContain(`action="${portalPaths.staff.talk(lang, 903, 'edit')}"`)
      expect(m).toContain('<input type="hidden" name="from" value="messages"/>')
      expect(m).toContain(`action="${portalPaths.staff.section(lang, 11, 'talk')}"`)
      expect(m).toContain(patientDict(lang).safety)
      expect(m).toMatch(/<p class="safety">[\s\S]*?href="tel:/)
      expect(main(page(lang, 'staff-thread'))).not.toContain('class="safety"')
      expect(main(page(lang, 'staff-patient-thread-earlier'))).toMatch(/talk\/before\/901\//)
    }
  })
  it('the year stands beside a day only when it is not the newest message’s', () => {
    const days = (lang: CoreLang) =>
      (page(lang, 'staff-thread-long').match(/<h3 class="dayhead">[^<]+/g) ?? []).map((x) =>
        x.slice(x.indexOf('>') + 1),
      )
    expect(days('en')[0]).toBe('20 December 2025')
    expect(days('en').at(-1)).toBe('5 December')
    expect(days('fa')[0]).toBe('۲۹ آذر ۱۴۰۴')
    expect(days('fa').at(-1)).toBe('۱۴ آذر')
  })
  it('refused: the summary takes focus and the error is beside the box', () => {
    for (const lang of LANGS)
      for (const id of ['staff-thread-refused', 'staff-patient-thread-refused']) {
        const m = main(page(lang, id))
        expect(m).toContain('data-focus="summary"')
        expect(m).toMatch(/aria-describedby="th-sees th-c th-text-e"/)
      }
  })
  it('without a list from the server the conversation is still whole', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'staff-thread-alone'))
      expect(bubbles(m)).toHaveLength(2)
      expect(m).toContain('id="th-text"')
    }
  })
  it('standards 13h: every messages page is within 28 kB with its styles, compressed', () => {
    for (const [id, html] of pages)
      if (/\/staff-(messages|thread|patient-thread)/.test(id))
        expect(brotliCompressSync(html).length, id).toBeLessThanOrEqual(28_000)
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

describe('cr-11-T91, DS-145: the page of a new message', () => {
  const field = (html: string, name: string) =>
    new RegExp(`<(?:select|input|textarea)[^>]*name="${name}"[^>]*>`).exec(html)?.[0] ?? ''
  it('to whom, about a patient, the text with the who-sees line of T47', () => {
    for (const lang of LANGS) {
      const w = notesDict(lang)
      const m = main(page(lang, 'message-new'))
      expect(m).toContain(`action="${portalPaths.staff.newMessage(lang)}"`)
      expect(m).toContain(`>${w.inbox.new}</h1>`)
      for (const [name, label] of [
        ['to', w.messages.to],
        ['patient_q', messagesDict(lang).aboutPatient],
        ['text', w.messages.label],
      ] as const) {
        const id = / id="([^"]+)"/.exec(field(m, name))?.[1] ?? 'none'
        const words = new RegExp(`<label[^>]*for="${id}"[^>]*>([\\s\\S]*?)</label>`).exec(m)?.[1]
        expect(text(words ?? ''), name).toContain(label)
      }
      expect(field(m, 'text')).toMatch(/aria-describedby="mn-sees mn-c"/)
      expect(text(m)).toContain(text(w.messages.sees))
      // the first submit button is the one that sends: Enter in a field never starts a search
      expect(/<button[^>]*type="submit"[^>]*>/.exec(m)?.[0]).not.toContain('name="find"')
      expect(page(lang, 'message-new')).toMatch(/\/assets\/combo\.[0-9a-f]+\.js/)
    }
  })
  it('bug cr-11-sit2-functional-3-02, MK-43: the who-sees line is that of the kind chosen', () => {
    for (const lang of LANGS) {
      const words = messagesDict(lang)
      const sees = (id: string) =>
        text(/<p class="sees"[\s\S]*?<\/p>/.exec(main(page(lang, id)))?.[0] ?? '')
      expect(sees('message-new')).toBe(notesDict(lang).messages.sees)
      expect(sees('message-new-choose')).toBe(words.seesAll)
      const m = main(page(lang, 'message-new-found'))
      const name = /<option[^>]*data-sees="([^"]*)"[^>]*selected=""/.exec(m)?.[1] ?? 'none'
      expect(sees('message-new-found')).toBe(name)
      // each choice brings its line, for the script
      expect(m.match(/<option [^>]*data-sees="[^"]+"/g)?.length).toBe(m.match(/<option /g)?.length)
    }
  })
  it('bug cr-11-sit2-accessibility-2-4: the earlier versions of a message lead back to the conversation', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'message-versions'))
      expect(text(m)).toContain(messagesDict(lang).toThread)
      expect(text(m)).not.toContain(notesDict(lang).versionsPage.back)
      expect(m).toContain(`href="${portalPaths.staff.thread(lang, 24)}"`)
    }
  })
  it('a refusal keeps the text, the addressee and the chosen patient', () => {
    for (const lang of LANGS) {
      const chosen = main(page(lang, 'message-new-refused'))
      expect(field(chosen, 'patient')).toContain('value="11"')
      expect(field(chosen, 'to')).toContain('aria-invalid="true"')
      expect(field(chosen, 'text')).toContain('aria-invalid="true"')
      const typed = main(page(lang, 'message-new-choose'))
      expect(typed).toMatch(/<option value="all"[^>]* selected="">/)
      expect(/<textarea[^>]*>([^<]*)/.exec(typed)?.[1]?.length).toBeGreaterThan(50)
      expect(field(typed, 'patient_q')).toContain('aria-invalid="true"')
      expect(text(typed)).toContain(portalDict(lang).combo.choose)
    }
  })
  it('1.27.7: an edit and a withdrawal in a patient’s conversation come back to it; a colleague’s say nothing', () => {
    const from = '<input type="hidden" name="from" value="messages"/>'
    const forms = (html: string) =>
      (html.match(/<form[\s\S]*?<\/form>/g) ?? []).filter((f) =>
        /action="[^"]*\/(edit|withdraw)\/"/.test(f),
      )
    for (const lang of LANGS) {
      const patient = forms(main(page(lang, 'staff-patient-thread')))
      expect(patient.length).toBeGreaterThan(1)
      for (const f of patient) expect(f).toContain(from)
      const colleague = forms(main(page(lang, 'staff-thread')))
      expect(colleague.length).toBeGreaterThan(0)
      for (const f of colleague) expect(f).not.toContain(from)
    }
  })
})
