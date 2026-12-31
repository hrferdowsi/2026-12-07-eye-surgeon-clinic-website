// (cr-11-T58) The history names every changed field in the page's language, never by the code's own
// word; the plain delete says what makes a record medical (R64, BA-56).
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AdminAuditVM, CoreLang } from '@clinic/shared/core'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { admin2Dict } from '../src/i18n/admin-2.js'
import { THEATRE } from '../src/images/manifest.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const root = mkdtempSync(join(tmpdir(), 'web-fd3-t58-'))
let renderer: WebRenderer

beforeAll(async () => {
  const config = join(root, 'config')
  mkdirSync(config)
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(config, 'sample'),
    outDir: join(root, 'out'),
    states: false,
    contentDir: fixtureContent(join(root, 'content')),
    images: () => [THEATRE],
  })
  renderer = createRenderer(join(root, 'out'))
}, 300_000)
afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

/** The history with one line only, about these fields. */
function line(lang: CoreLang, fields: string[]): string {
  const state = portalStaffStates(testConfig('sample'), lang).find((s) => s.id === 'admin-audit')
  if (state === undefined) throw new Error('no state admin-audit')
  const html = state.render({
    ...renderer,
    admin: {
      ...renderer.admin,
      audit: (vm: AdminAuditVM) => {
        const row = vm.rows.find((r) => r.fields.includes('text'))
        if (row === undefined) throw new Error('no line with a field')
        return renderer.admin.audit({ ...vm, rows: [{ ...row, fields }] })
      },
    },
  })
  return (/<main[\s\S]*<\/main>/.exec(html)?.[0] ?? '').replace(/<[^>]+>/g, ' ')
}

const FIELDS = [
  'text heading withdrawn shared status stage next_step verified confirmed_at starts_at doctor',
  'kind amount percent why name phone is_child age note password agree',
].flatMap((x) => x.split(' '))

it('each of the 22 fields has its words in both languages, and the history shows them', () => {
  expect(FIELDS).toHaveLength(22)
  for (const lang of ['fa', 'en'] as const) {
    const { names, fields, sep } = { ...admin2Dict(lang).audit, sep: admin2Dict(lang).sep }
    expect(Object.keys(names).sort()).toEqual([...FIELDS].sort())
    expect(line(lang, FIELDS)).toContain(fields(FIELDS.map((x) => names[x] ?? '?').join(sep)))
  }
  expect(line('fa', FIELDS)).not.toMatch(/\b(text|status|starts_at|is_child|next_step)\b/)
  expect(line('en', ['confirmed_at', 'is_child'])).toContain('confirmation')
})

it('R64, BA-56: the pathway and a check-up are named among what keeps a record', () => {
  const fa = admin2Dict('fa').record
  const en = admin2Dict('en').record
  for (const words of [fa.deleteNote, fa.problems.not_empty])
    expect(words).toContain('پرداخت، مسیر جراحی یا معاینهٔ پس از عمل')
  for (const words of [en.deleteNote, en.problems.not_empty])
    expect(words).toMatch(/payment, (a )?surgical pathway or (a )?check-up/)
})
