// The requests to the admin after round 4 on sit: an assistant asks for a patient's information to
// be deleted (cr-11-sit4-functional-01, cr-11-T61-regression-2), the refused plain delete says why
// (-functional-02), each request's heading is its own (-accessibility-2), and the history has no
// code word for a reason (cr-11-T61-regression-1).
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  portalPaths,
  type CoreLang,
  type FormValues,
  type StaffRecordVM,
} from '@clinic/shared/core'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { admin2Dict } from '../src/i18n/admin-2.js'
import { THEATRE } from '../src/images/manifest.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const LANGS: CoreLang[] = ['fa', 'en']
const root = mkdtempSync(join(tmpdir(), 'web-fd3-requests-'))
let renderer: WebRenderer

beforeAll(async () => {
  const outDir = join(root, 'out')
  const config = join(root, 'config')
  mkdirSync(config)
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(config, 'sample'),
    outDir,
    states: false,
    contentDir: fixtureContent(join(root, 'content')),
    images: () => [THEATRE],
  })
  renderer = createRenderer(outDir)
})
afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

const page = (lang: CoreLang, id: string, r: WebRenderer = renderer) => {
  const state = portalStaffStates(testConfig('sample'), lang).find((s) => s.id === id)
  if (state === undefined) throw new Error(`no state ${id}`)
  return /<main[\s\S]*<\/main>/.exec(state.render(r))?.[0] ?? ''
}
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
/** The disclosures of the requests to the admin on a page. */
const raises = (html: string) => html.match(/<details class="more raise"[\s\S]*?<\/details>/g) ?? []

/** The record of the admin with a refused delete, as the server answers it. */
const refused = (lang: CoreLang, values: FormValues) =>
  page(lang, 'record-details-admin-request-refused', {
    ...renderer,
    staffPortal: {
      ...renderer.staffPortal,
      record: (vm: StaffRecordVM) => {
        if (vm.body.section !== 'details') throw new Error('not the details')
        const form = { ...vm.body.form, values }
        return renderer.staffPortal.record({ ...vm, body: { ...vm.body, form } })
      },
    },
  })

describe('cr-11-sit4-functional-01, cr-11-T61-regression-2 (BA-104, BA-74, R103)', () => {
  it('an assistant asks from the record for the patient’s information to be deleted: a request of its own', () => {
    for (const lang of LANGS) {
      const r = admin2Dict(lang).raise
      const forms = raises(page(lang, 'record-details'))
      expect(forms).toHaveLength(3)
      const mine = forms.filter((f) => f.includes('name="erase"'))
      expect(mine).toHaveLength(1)
      const f = mine[0] ?? ''
      expect(f).toContain(`<summary class="btn btn--line btn--s">${r.askErase}</summary>`)
      expect(f).toContain('<input type="hidden" name="erase" value="on"/>')
      expect(f).toContain('<input type="hidden" name="kind" value="delete"/>')
      // the mark counts with `delete` only, so no other kind can be chosen beside it
      expect(f).not.toContain('value="archive"')
      expect(f).toMatch(/<input type="hidden" name="patient" value="\d+"\/>/)
      expect(f).toContain('name="reason"')
      expect(text(f)).toContain(r.eraseAbout)
      // the plain delete says that it is another thing, and names the way
      const plain = forms.find((x) => x.includes('value="archive"')) ?? ''
      expect(text(plain)).toContain(r.askErase)
      for (const id of ['record-details-doctor', 'record-details-admin'])
        expect(page(lang, id)).not.toContain('name="erase"')
    }
  })
  it('refused, it comes back as the same request, open and still marked', () => {
    for (const lang of LANGS) {
      const r = admin2Dict(lang).raise
      const [f = '', ...others] = raises(page(lang, 'own-requests-erase-refused'))
      expect(others).toEqual([])
      expect(f).toContain('open=""')
      expect(f).toContain(r.askErase)
      expect(f).toContain('<input type="hidden" name="erase" value="on"/>')
      expect(f).toContain('<input type="hidden" name="kind" value="delete"/>')
      expect(f).toContain('href="#rq-new-reason"')
      // a plain delete that is refused does not become one
      expect(page(lang, 'own-requests-delete-refused')).not.toContain('name="erase"')
    }
  })
  it('the history names it in words', () => {
    for (const lang of LANGS) {
      const m = text(page(lang, 'admin-audit'))
      expect(m).toContain(`(${admin2Dict(lang).requests.erase})`)
      expect(m).not.toMatch(/\berase\b/)
    }
  })
})

describe('cr-11-sit4-functional-02 (WCAG 3.3.1, 3.3.3; contract 1.27.9)', () => {
  it('a plain delete while the patient’s request is open: why, and the way to the page that does it', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang).record
      const m = refused(lang, { op: 'delete', reason: 'x y', sure: 'yes', request: '' })
      const box = /<details[^>]*id="ad-delete"[\s\S]*?<\/details>/.exec(m)?.[0] ?? ''
      expect(text(box)).toContain(w.eraseAsked)
      expect(text(m)).not.toContain(w.requestInvalid)
      const line = /<p class="error" id="ad-delete-request"[\s\S]*?<\/p>/.exec(box)?.[0] ?? ''
      expect(line).toMatch(
        new RegExp(`href="${portalPaths.admin.erase(lang, 2)}"`.replace('/2/', '/\\d+/')),
      )
      expect(box).toContain('href="#ad-delete-request"')
    }
  })
  it('a delete or an archive that did cite a request keeps its sentence', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang).record
      for (const op of ['delete', 'archive']) {
        const m = text(refused(lang, { op, reason: 'x y', sure: 'yes', request: '7' }))
        expect(m).toContain(w.requestInvalid)
        expect(m).not.toContain(w.eraseAsked)
      }
    }
  })
})

describe('cr-11-sit4-accessibility-2 (BA-107; WCAG 2.4.6)', () => {
  it('every request’s heading is its own and names the patient', () => {
    for (const lang of LANGS)
      for (const id of ['admin-requests', 'admin-requests-erase', 'own-requests']) {
        const headings = [
          ...page(lang, id).matchAll(/<h2 class="vh" id="rq-\d+-h">([\s\S]*?)<\/h2>/g),
        ].map((m) => text(m[1] ?? ''))
        expect(headings.length).toBeGreaterThan(1)
        expect(new Set(headings).size, `${lang} ${id}`).toBe(headings.length)
        if (lang === 'fa') for (const h of headings) expect(h).not.toContain(',')
      }
    const names = page('en', 'admin-requests-erase').match(/<h2 class="vh"[\s\S]*?<\/h2>/g) ?? []
    expect(names).toHaveLength(2)
    for (const h of names) expect(h).toMatch(/<bdi>[^<]+ [^<]+<\/bdi>/)
  })
})

describe('cr-11-T61-regression-1 (Languages; R88)', () => {
  it('the start of an act says its reason once, without the code word', () => {
    for (const lang of LANGS) {
      const m = text(page(lang, 'admin-audit'))
      expect(m).not.toContain('(reason)')
      expect(m).toContain(lang === 'fa' ? 'دلیل: دکتر می‌گوید' : 'Reason: The doctor says')
      expect(m).not.toMatch(/\(\)/)
    }
  })
  it('a line whose reason is not there has the word', () => {
    for (const lang of LANGS) {
      const m = text(
        page(lang, 'admin-audit', {
          ...renderer,
          admin: {
            ...renderer.admin,
            audit: (vm) =>
              renderer.admin.audit({ ...vm, rows: vm.rows.map((r) => ({ ...r, reason: null })) }),
          },
        }),
      )
      expect(m).toContain(lang === 'fa' ? '(دلیل)' : '(Reason)')
    }
  })
})
