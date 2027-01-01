// (bug cr-11-sit8-functional-3-07; MK-35, MK-93) English counts of a day's times: "open" on staff
// pages and in the portal, "free" on the public booking page, which stays as it was.
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { galleryStates } from '../src/fixtures/states.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { fixtureContent } from './support/content-fixture.js'

let renderer: WebRenderer
const config = testConfig('sample')

beforeAll(async () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-open-'))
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

const counts = (html: string, word: string) =>
  [...html.matchAll(new RegExp(`<small>[\\d۰-۹]+ ${word}</small>`, 'g'))].length

describe('bug cr-11-sit8-functional-3-07: the count of a day’s times', () => {
  it('MK-35: no staff page and no page of the portal counts "free" times in English', () => {
    const drawn = [
      ...portalStaffStates(config, 'en').map((s) => ({ id: s.id, html: s.render(renderer) })),
      ...portalStates().map((s) => ({ id: s.id, html: s.render(renderer, 'en') })),
    ]
    for (const { id, html } of drawn) expect(counts(html, 'free'), id).toBe(0)
    const open = drawn.filter(({ html }) => counts(html, 'open') > 0).map(({ id }) => id)
    for (const id of ['portal-staff-booking-month', 'move', 'portal-patient-book-time'])
      expect(open).toContain(id)
    // Both places of the patient page: the day's heading and the list of weeks.
    const time = drawn.find(({ id }) => id === 'portal-patient-book-time')?.html ?? ''
    expect(time).toMatch(/<legend>[^<]*<small>\d+ open<\/small>/)
    expect(time).toMatch(/<a href="#week-1-h"><b>[^<]*<\/b> <small>\d+ open<\/small>/)
  })
  it('the public page and the Persian pages keep their words', () => {
    const booking = galleryStates(config).find((s) => s.id === 'booking')
    const en = booking?.render(renderer, 'en') ?? ''
    expect(counts(en, 'free')).toBeGreaterThan(20)
    expect(counts(en, 'open')).toBe(0)
    const time = portalStates().find((s) => s.id === 'portal-patient-book-time')
    const fa = time?.render(renderer, 'fa') ?? ''
    expect(counts(fa, 'نوبت خالی')).toBeGreaterThan(0)
    expect(counts(fa, 'خالی')).toBeGreaterThan(0)
  })
})
