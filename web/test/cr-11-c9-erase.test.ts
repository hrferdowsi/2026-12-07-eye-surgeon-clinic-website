// (cr-11-T55, the patient's half; R103, DS-111; openapi 1.27.8 and 1.27.9) "Ask the office to delete
// my information" in "my details", from its gallery states: the question in place, what is sent, and
// the page while the request waits, after it was declined and while the admin acts as the patient.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang, type PortalDetailsVM } from '@clinic/shared'
import { PRODUCT_ROOT, PORTAL_NAMES, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { patientDict } from '../src/i18n/patient.js'
import { THEATRE } from '../src/images/manifest.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-c9-erase-'))
const LANGS: CoreLang[] = ['fa', 'en']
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

/** The section of a state; `change` edits what the server sent. */
function section(
  lang: CoreLang,
  id: string,
  change: (vm: PortalDetailsVM) => PortalDetailsVM = (vm) => vm,
): string {
  const state = portalStates().find((s) => s.id === `portal-patient-${id}`)
  if (state === undefined) throw new Error(id)
  const portal = {
    ...renderer.portal,
    details: (vm: PortalDetailsVM) => renderer.portal.details(change(vm)),
  }
  const html = state.render({ ...renderer, portal }, lang)
  return /<section class="erase[\s\S]*?<\/section>/.exec(html)?.[0] ?? ''
}
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('R103, DS-111: asking the office to delete the information', () => {
  it('a quiet button that opens its question; nothing is sent by the button itself', () => {
    for (const lang of LANGS) {
      const s = section(lang, 'details')
      const w = patientDict(lang).erase
      expect(s).toMatch(/<details class="more"><summary class="btn btn--quiet btn--s">/)
      expect(text(s)).toContain(w.ask)
      expect(text(s)).toContain(w.phones)
      const { first, last } = PORTAL_NAMES.mother
      expect(text(s)).toContain(w.question(`${first} ${last}`))
      // The only red button of the portal is the admin's.
      expect(s).not.toContain('btn--danger')
    }
  })
  it('sends the yes and the record it was drawn for', () => {
    for (const lang of LANGS) {
      const form = /<form[\s\S]*<\/form>/.exec(section(lang, 'details'))?.[0] ?? ''
      expect(form).toContain(`action="${portalPaths.portal.erase(lang)}#done"`)
      expect(form).toContain('name="sure" value="yes"')
      expect(form).toContain('name="record" value="11"')
      expect(form).toContain('name="csrf"')
    }
  })
  it('while it waits: said, and nothing to send', () => {
    for (const lang of LANGS) {
      const s = section(lang, 'details-erase-waiting')
      expect(text(s)).toContain(patientDict(lang).erase.waiting)
      expect(s).not.toContain('<form')
    }
  })
  it('declined: the reason and the day, and it can be sent again', () => {
    for (const lang of LANGS) {
      const s = section(lang, 'details-erase-declined')
      expect(text(s)).toContain(
        lang === 'fa' ? 'تلفنی گفتید که درخواست از شما نبوده است.' : 'You told us on the phone',
      )
      expect(s).toContain('<form')
    }
  })
  it('while the admin acts as the patient there is nothing to press (Q10)', () => {
    const acting = (vm: PortalDetailsVM): PortalDetailsVM => ({
      ...vm,
      chrome: {
        ...vm.chrome,
        acting: { admin: 'Admin', as: 'Patient', role: 'patient', minutesLeft: 20 },
      },
    })
    for (const lang of LANGS) {
      expect(section(lang, 'details', acting)).toBe('')
      expect(section(lang, 'details-erase-declined', acting)).not.toContain('<form')
    }
  })
  it('without an open record there is no section', () => {
    for (const lang of LANGS)
      expect(section(lang, 'details', (vm) => ({ ...vm, open: null }))).toBe('')
  })
})
