// (cr-11, cycle 11) The visit of a deleted record in the day list (change request
// c10-backend-developer-sealed-row; openapi 1.27.11, Q11 c), from the gallery, for an assistant and
// a doctor, in both languages and both drawings.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const LANGS: CoreLang[] = ['fa', 'en']
const dir = mkdtempSync(join(tmpdir(), 'web-c11-staff-'))
const pages = new Map<string, string>()

beforeAll(async () => {
  const outDir = join(dir, 'out')
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(join(dir, 'config'), 'sample'),
    outDir,
    states: false,
    contentDir: fixtureContent(join(dir, 'content')),
    images: () => [THEATRE],
  })
  const renderer = createRenderer(outDir)
  for (const lang of LANGS)
    for (const s of portalStaffStates(testConfig('sample'), lang))
      if (s.id.endsWith('-visits-closed')) pages.set(`${lang}/${s.id}`, s.render(renderer))
})
afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
})

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

describe.each(LANGS)('Q11 c: the visit of a deleted record (%s)', (lang) => {
  const v = (lang === 'fa' ? staffFa : staffEn).visit
  describe.each(['portal-staff', 'portal-doctor'])('%s', (who) => {
    const rows = () =>
      [
        ...(pages.get(`${lang}/${who}-visits-closed`) ?? '').matchAll(
          /<li class="visit"[^>]*>([\s\S]*?)<\/li>/g,
        ),
      ].map((m) => m[1] ?? '')

    it('has no name, mark, menu, button, link or anything to open', () => {
      expect(rows()).toHaveLength(7)
      for (const row of rows().slice(1, 6)) {
        expect(row).not.toMatch(/<(?:a|button|form|details|summary|input|select)\b/)
        expect(row).not.toMatch(/v__(?:name|marks|act|tel|more)|name-wrap/)
        expect(row).not.toContain(v.notLinked)
        expect(row).not.toContain('<bdi></bdi>')
        // The one tag of each drawing is the state.
        expect(row.match(/class="tag\b/g)).toHaveLength(2)
      }
    })
    it('says its time, doctor, state, fee and payment in both drawings', () => {
      const [, seen = '', arrived = ''] = rows()
      const drawings = seen.split('class="v v--narrow')
      expect(drawings).toHaveLength(2)
      for (const drawing of drawings) {
        const said = text(`<${drawing}`)
        for (const word of [
          lang === 'fa' ? '۱۶:۱۵' : '16:15',
          v.status.seen,
          v.payment.paid,
          v.fee.adjust,
          v.fee.percent(lang === 'fa' ? '۳۰' : '30'),
        ])
          expect(said).toContain(word)
        expect(drawing).toContain('class="v__with"')
      }
      expect(text(arrived)).toContain(v.payment.unpaid)
    })
    it('the visits beside it keep their name and what opens them', () => {
      for (const row of [rows()[0] ?? '', rows()[6] ?? '']) {
        expect(row).toContain('name-wrap')
        expect(row).toContain('<summary')
      }
    })
  })
})
