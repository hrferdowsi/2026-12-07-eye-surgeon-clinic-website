// (cycle 15) The landline's line in the error summaries (bug cr-11-sit7-mobile-5) and what "Show" on
// the admin's requests answers with (bug cr-11-sit8-accessibility-2).
import type { AdminRequestVM, FieldError, FormValues, StaffAdminRequestsVM } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { admin2Dict } from '../src/i18n/admin-2.js'
import { dict } from '../src/i18n/index.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { changedVm } from './support/changed-vm.js'
import { fixtureContent } from './support/content-fixture.js'

const LANGS = ['fa', 'en'] as const
type Lang = (typeof LANGS)[number]
const config = testConfig('sample')
let renderer: WebRenderer

beforeAll(async () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-c15-fe2-'))
  const outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
  renderer = createRenderer(outDir)
})

describe('bug cr-11-sit7-mobile-5: the summary says what the field says', () => {
  const refused = (country: string, cc: string) => (vm: never) => {
    const values: FormValues = {
      landline_country: country,
      landline_cc: cc,
      landline_was: country,
      landline: '30 123456789012',
    }
    const errors: FieldError[] = [{ field: 'landline', code: 'invalid' }]
    const x = vm as { form: object }
    return { ...x, form: { ...x.form, values, errors } }
  }
  const lines = (html: string) => ({
    summary: /class="errsum"[\s\S]*?<a href="#[\w-]*landline">([^<]*)</.exec(html)?.[1],
    field: /id="[\w-]*landline-e">[\s\S]*?<span>([^<]*)</.exec(html)?.[1],
  })
  const page = {
    'record-new': (lang: Lang, change: (vm: never) => unknown) =>
      portalStaffStates(config, lang)
        .find((s) => s.id === 'record-new')
        ?.render(changedVm(renderer, 'newPatient', change)),
    'portal-patient-change': (lang: Lang, change: (vm: never) => unknown) =>
      portalStates()
        .find((s) => s.id === 'portal-patient-change')
        ?.render(changedVm(renderer, 'change', change), lang),
  }
  for (const [id, render] of Object.entries(page))
    it(`on ${id}, for Germany and for Iran`, () => {
      for (const lang of LANGS) {
        const whole = dict(lang).forms.phone.errors.tel?.invalid
        const de = lines(render(lang, refused('DE', '49')) ?? '')
        expect(de).toEqual({ summary: whole, field: whole })
        const ir = lines(render(lang, refused('IR', '98')) ?? '')
        expect(ir.summary).toBeDefined()
        expect(ir.summary).not.toBe(whole)
        expect(ir.field).toBe(ir.summary)
      }
    })
})

describe('bug cr-11-sit8-accessibility-2: the page after "Show"', () => {
  const html = (lang: Lang, change: (vm: StaffAdminRequestsVM) => StaffAdminRequestsVM) =>
    portalStaffStates(config, lang)
      .find((s) => s.id === 'admin-requests')
      ?.render(changedVm(renderer, 'adminRequests', change)) ?? ''
  const focused = (page: string) => {
    const at = /<(\w+)(?=[^>]*\sautofocus="")([^>]*)>([^<]*)/.exec(page)
    return at === null
      ? null
      : { tag: at[1], status: at[2]?.includes('role="status"'), text: at[3] }
  }
  /** As the server sends it: the address of the filter in the other language. */
  const sent = (vm: StaffAdminRequestsVM, items: AdminRequestVM[], status = '') => ({
    ...vm,
    items,
    filter: { ...vm.filter, status },
    chrome: { ...vm.chrome, otherLangPath: '/staff/admin-requests/filter/' },
  })

  it('gives the focus to the line that says how many, also when "All" was chosen three times (cr-11-T177)', () => {
    for (const lang of LANGS) {
      const n = (x: number) => new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en-GB').format(x)
      const { shown } = admin2Dict(lang).requests
      for (const status of ['open', ''])
        for (const many of [1, 3, 49, 50])
          expect(
            focused(
              html(lang, (vm) =>
                sent(
                  vm,
                  Array.from({ length: many }, (_, i) =>
                    vm.items.slice(0, 1).map((r) => ({ ...r, id: i + 1 })),
                  ).flat(),
                  status,
                ),
              ),
            ),
          ).toEqual({ tag: 'p', status: true, text: shown(n(many), many, many === 50) })
    }
  })
  it('gives it to the line that says nothing was found, as a status', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang).requests
      for (const [status, text] of [
        ['open', w.noMatch],
        ['', w.none],
      ] as const)
        expect(focused(html(lang, (vm) => sent(vm, [], status)))).toEqual({
          tag: 'p',
          status: true,
          text,
        })
    }
  })
  it('leaves the list as it opens from the menu alone', () => {
    for (const lang of LANGS) {
      expect(focused(html(lang, (vm) => vm))).toBeNull()
      expect(focused(html(lang, (vm) => ({ ...vm, items: [] })))).toBeNull()
    }
  })
})
