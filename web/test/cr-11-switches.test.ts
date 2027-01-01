// (cr-11-T128; R26b, BA-149, BA-106, MK-88, DS-186 to DS-189; the my_days card of cr-11-T126) The list of
// online services, its question and its reminder, from the gallery states, in Persian and English.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  NOTHING_OFF,
  portalPaths,
  readSwitches,
  SWITCH_ROWS,
  type CoreLang,
  type FormBody,
} from '@clinic/shared'
import { PRODUCT_ROOT, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { questionVM, switchesStates, switchesVM, ticks } from '../src/fixtures/switches.js'
import { coreDict, dict } from '../src/i18n/index.js'
import { switchesDict } from '../src/i18n/switches.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-switches-'))
const LANGS: CoreLang[] = ['fa', 'en']
const pages = new Map<string, string>()
let r: ReturnType<typeof createRenderer>

beforeAll(async () => {
  const outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    states: false,
    contentDir: fixtureContent(join(tmp(), 'content')),
  })
  r = createRenderer(outDir)
  for (const lang of LANGS)
    for (const s of switchesStates(lang)) pages.set(`${lang}/${s.id}`, s.render(r))
}, 300_000)

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const text = (html: string) =>
  main(html)
    .replace(/<svg.*?<\/svg>/gs, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
const forms = (html: string) =>
  [...main(html).matchAll(/<form\b([^>]*)>(.*?)<\/form>/gs)].map((m) => ({
    attrs: m[1] ?? '',
    fields: [...(m[2] ?? '').matchAll(/<(?:input|button)\b[^>]*\bname="([^"]*)"/g)].map(
      (f) => f[1],
    ),
    html: m[2] ?? '',
  }))

describe.each(LANGS)('cr-11-T128, the list (%s)', (lang) => {
  const w = switchesDict(lang)

  it('DS-186: a tick for each language of each row, and no other', () => {
    const [list] = forms(page(lang, 'services')).filter((f) => f.attrs.includes('class="svc"'))
    const sent = [...(list?.html ?? '').matchAll(/<input type="checkbox"[^>]*>/g)].map((m) => {
      expect(m[0]).toContain('checked')
      return `${/name="([^"]*)"/.exec(m[0])?.[1] ?? ''}=${/value="([^"]*)"/.exec(m[0])?.[1] ?? ''}`
    })
    expect(sent).toEqual(SWITCH_ROWS.flatMap((row) => row.langs.map((l) => `${row.key}=${l}`)))
    expect(list?.attrs).toContain(`action="${portalPaths.staff.switches(lang)}#done"`)
    expect(list?.html).toContain('name="csrf"')
    expect(list?.html).toContain('name="was"')
    // Enter in a tick presses the form's first submit: it saves the ticks and nothing else.
    const submits = [...(list?.html ?? '').matchAll(/<button\b[^>]*>/g)].map((m) => m[0])
    expect(submits.filter((b) => !b.includes('form="'))).toHaveLength(1)
  })

  it('DS-187: what the forms of the page send is what the server reads', () => {
    const html = page(lang, 'services-saved')
    const all = forms(html)
    expect(all.filter((f) => f.fields.includes('all'))).toHaveLength(2)
    const rows = all.filter((f) => f.fields.includes('row'))
    expect(rows).toHaveLength(SWITCH_ROWS.length)
    for (const f of all) expect(f.fields).toContain('csrf')
    // Every row button names a form of the page, and the row it says.
    for (const m of main(html).matchAll(/<button\b[^>]*form="([^"]+)"[^>]*name="set"/g))
      expect(main(html)).toContain(`<form id="${m[1] ?? ''}"`)
    const off = { ...NOTHING_OFF, 'booking.public': ['ar' as const] }
    expect(readSwitches(NOTHING_OFF, ticks(NOTHING_OFF, off)).kind).toBe('ask')
    expect(readSwitches(NOTHING_OFF, { row: 'booking.public', set: 'off' }).kind).toBe('ask')
  })

  it('offers only what there is to do, for a row and for all', () => {
    const on = main(page(lang, 'services'))
    expect(on).not.toContain('value="on"')
    expect(on).not.toContain(w.every.hint)
    const off = main(page(lang, 'services-off'))
    expect(off).not.toMatch(/value="off"/)
    expect(off).toContain('aria-describedby="svc-on"')
  })

  it('DS-189: one message after a save, a line for each row, and one sentence when all went off', () => {
    const saved = main(page(lang, 'services-saved'))
    expect(saved.match(/notice--ok/g)).toHaveLength(1)
    expect(text(page(lang, 'services-saved'))).toContain(
      lang === 'fa'
        ? 'خاموش شد: نوبت‌گیری آنلاین در سایت به عربی و تاجیکی.'
        : 'Turned off: the form for patients from abroad on the public site in Arabic and Tajik.',
    )
    expect(text(page(lang, 'services-off'))).toContain(w.saved.allOff)
    expect(main(page(lang, 'services-failed'))).toMatch(/notice--danger[^>]*role="alert"/)
    expect(text(page(lang, 'services-unchanged'))).toContain(w.unchanged)
  })

  it('BA-149: the history says which, where, languages, who and when, with an admin acting', () => {
    const said = text(page(lang, 'services-saved'))
    for (const part of lang === 'fa'
      ? [
          'درخواست تماس در سایت در همهٔ زبان‌ها را روشن کرد',
          'مدیر نمونه به جای منشی نمونه',
          '۱۴۰۵',
          'عربی خاموش؛ تاجیکی روشن',
        ]
      : [
          'Turned on call requests on the public site in all languages',
          'Sample Admin as Sample Assistant',
          '2026',
          'Online booking on the public site: Arabic off; Tajik on',
        ])
      expect(said).toContain(part)
  })

  it('a doctor reads the same rows and can change nothing', () => {
    const html = page(lang, 'services-doctor')
    expect(forms(html)).toEqual([])
    expect(main(html)).not.toMatch(/<(input|button)\b/)
    expect(text(html)).toContain(w.doctorOnly)
    expect(text(html)).not.toContain(w.intro[1])
    expect(html.match(/class="svc__row"/g)).toHaveLength(SWITCH_ROWS.length)
  })
})

describe.each(LANGS)('cr-11-T128, the question (%s)', (lang) => {
  const w = switchesDict(lang)

  it('DS-188: posts the change the server wrote and nothing else', () => {
    for (const id of ['some', 'all', 'one', 'mixed']) {
      const [form, ...more] = forms(page(lang, `services-ask-${id}`))
      expect(more).toEqual([])
      expect(form?.fields).toEqual(['csrf', 'change'])
    }
  })

  it('MK-88: shows the sentences patients read, in every language that goes off', () => {
    const said = text(page(lang, 'services-ask-all'))
    for (const l of ['fa', 'en', 'ar', 'tg'] as const) {
      expect(said).toContain(dict(l).bookingOff.text)
      expect(said).toContain(dict(l).abroadOff.text)
    }
    // With booking off in the same save, the call sentence does not send anyone to book.
    expect(said).toContain(coreDict('en').forms.request.off.callOnly)
    expect(said).not.toContain(coreDict('en').forms.request.off.orBook)
    expect(text(page(lang, 'services-ask-one'))).toContain(coreDict('en').forms.request.off.orBook)
    // Each stands in its own language, for a screen reader.
    expect(page(lang, 'services-ask-all')).toMatch(/<div lang="ar" dir="rtl">/)
    expect(page(lang, 'services-ask-all')).toMatch(/<div lang="tg" dir="ltr">/)
  })

  it('names one row in the question, lists several, and says what comes on with it', () => {
    expect(text(page(lang, 'services-ask-one'))).toContain(
      lang === 'fa'
        ? 'درخواست تماس در سایت به انگلیسی خاموش شود؟'
        : 'Turn off call requests on the public site in English?',
    )
    expect(text(page(lang, 'services-ask-some'))).toContain(w.ask.many)
    expect(text(page(lang, 'services-ask-all'))).toContain(w.ask.all)
    expect(text(page(lang, 'services-ask-mixed'))).toContain(w.ask.alsoOn)
    expect(text(page(lang, 'services-ask-some'))).not.toContain(w.ask.alsoOn)
  })

  it('says "stays on elsewhere" only while something does', () => {
    expect(text(page(lang, 'services-ask-one'))).toContain(w.ask.elsewhere)
    expect(text(page(lang, 'services-ask-all'))).not.toContain(w.ask.elsewhere)
    const call: FormBody = { row: 'call.public', set: 'off' }
    const html = r.staffPortal.switchConfirm(questionVM(lang, NOTHING_OFF, call))
    expect(text(html)).not.toContain(w.ask.elsewhere)
    expect(text(html)).toContain(w.ask.requests)
    expect(text(html)).not.toContain(w.ask.booking)
  })
})

describe.each(LANGS)('the staff homes (%s)', (lang) => {
  const w = switchesDict(lang)
  const href = portalPaths.staff.switches(lang)

  it('MK-88: the reminder stands on all three homes, above the cards, while something is off', () => {
    for (const who of ['assistant', 'admin', 'doctor']) {
      const html = main(page(lang, `services-home-${who}`))
      expect(html.indexOf('svc-remind')).toBeGreaterThan(html.indexOf('<h1'))
      expect(html.indexOf('svc-remind')).toBeLessThan(html.indexOf('class="cards'))
    }
    expect(text(page(lang, 'services-home-admin'))).toContain(w.reminder.all)
    expect(text(page(lang, 'services-home-assistant'))).toContain(w.reminder.some)
    expect(main(page(lang, 'services-home-on'))).not.toContain('svc-remind')
  })

  it('gives a doctor whom to ask and the others the link', () => {
    const box = (id: string) =>
      /class="notice svc-remind".*?<\/ul>.*?<\/p>/s.exec(page(lang, id))?.[0] ?? ''
    expect(box('services-home-doctor')).toContain(w.reminder.doctor)
    expect(box('services-home-doctor')).not.toContain('<a ')
    expect(box('services-home-assistant')).toContain(`href="${href}"`)
    expect(box('services-home-admin')).toContain(`href="${href}"`)
  })

  it('BA-106: the card says its state in words, and a doctor has "my working days"', () => {
    const home = page(lang, 'services-home-doctor')
    expect(main(home)).toContain(`href="${href}"`)
    expect(main(home)).toContain(`href="${portalPaths.staff.days(lang)}"`)
    expect(text(home)).toContain(w.state.some)
    expect(text(home)).toContain(w.myDays.name)
    expect(text(page(lang, 'services-home-admin'))).toContain(w.state.off)
    expect(text(page(lang, 'services-home-on'))).toContain(w.state.on)
  })
})

it('names from the server are escaped', () => {
  const vm = switchesVM('en', NOTHING_OFF, {
    history: [
      {
        row: 'call.public',
        off: ['en'],
        on: [],
        at: '2026-12-12T10:40:00Z',
        by: {
          login: { id: 1, name: '<b>x</b>', role: 'assistant', title: null },
          actingAdmin: null,
        },
      },
    ],
  })
  expect(r.staffPortal.switches(vm)).toContain('&lt;b&gt;x&lt;/b&gt;')
})

it("standards 13h: only the list and its question carry the list's rules, and no other page needs them", () => {
  for (const [id, html] of pages) {
    const css = /<style>(.*?)<\/style>/s.exec(html)?.[1] ?? ''
    const own = !id.includes('/services-home')
    expect(css.includes('.svc__row'), id).toBe(own)
    expect(/class="[^"]*\b(svc__|svc-every|preview__|tag--is-)/.test(main(html)), id).toBe(own)
    expect(css, id).toContain('.svc-remind')
  }
})
