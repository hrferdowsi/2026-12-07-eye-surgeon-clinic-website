// Bug cr-11-T31-regression-1 (R20b, BA-95, DS-104): a patient's number is read with its country
// code, left to right, on every page of the gallery, public, portal and staff, in every language.
// The office's own number is not a patient's: Persian public pages keep its national form.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ALL_LANGS, CORE_LANGS } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates, staffStates } from '../src/fixtures/staff.js'
import { galleryStates } from '../src/fixtures/states.js'
import { formatPatientPhone, formatPhone } from '../src/format.js'
import { THEATRE } from '../src/images/manifest.js'
import { isCoreLang } from '../src/i18n/langs.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const config = testConfig('sample')
const OWN = [config.office.phone, config.dushanbe.phone]
const pages = new Map<string, string>()

beforeAll(async () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-phones-'))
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
  for (const lang of ALL_LANGS)
    for (const s of galleryStates(config))
      if (s.coreOnly !== true || isCoreLang(lang))
        pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
  for (const s of staffStates(config)) pages.set(`fa/staff/${s.id}`, s.render(renderer))
  for (const lang of CORE_LANGS) {
    for (const s of portalStates()) pages.set(`${lang}/portal/${s.id}`, s.render(renderer, lang))
    for (const s of portalStaffStates(config, lang))
      pages.set(`${lang}/portal/${s.id}`, s.render(renderer))
  }
}, 300_000)

/** A mobile number in its national form, in groups, in any digits: what no page may show, but for
 *  the example under a phone field (0912 000 1234). */
const NATIONAL = /(?:09|۰۹)[\d۰-۹]{2}[ \u00a0][\d۰-۹]{3}[ \u00a0](?!1234|۱۲۳۴)[\d۰-۹]{4}/
const words = (html: string) =>
  html
    .replace(/<(style|script|template)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<\/?(?:bdi|wbr|b|span)\b[^>]*>/g, '')
    .replace(/<[^>]+>/g, '|')

describe('bug cr-11-T31-regression-1: patients’ numbers', () => {
  it('BA-95: no page shows a mobile number in its national form', () => {
    const wrong = [...pages].flatMap(([id, html]) => {
      const found = NATIONAL.exec(words(html))
      return found === null ? [] : [`${id}: ${found[0]}`]
    })
    expect(wrong).toEqual([])
  })

  it('BA-95: every call link to a patient shows the number with its code, left to right', () => {
    let seen = 0
    for (const [id, html] of pages)
      for (const [, e164 = '', inside = ''] of html.matchAll(
        /<a\b[^>]*href="tel:(\+\d+)"[^>]*>([\s\S]*?)<\/a>/g,
      )) {
        if (OWN.includes(e164)) continue
        seen += 1
        expect(inside, id).toContain('<bdi dir="ltr"')
        expect(inside.replace(/<[^>]+>/g, ''), id).toContain(formatPatientPhone(e164))
      }
    expect(seen).toBeGreaterThan(20)
  })

  it('R20b: the form is the same in every language, and the office keeps its own', () => {
    expect(formatPatientPhone('+989120000011')).toBe('+98 912 000 0011')
    expect(formatPatientPhone('+982188000009')).toBe('+98 21 8800 0009')
    expect(formatPatientPhone('+96890000011')).toBe('+96890000011')
    expect(formatPhone('+982122845812', 'fa')).toBe('۰۲۱ ۲۲۸۴ ۵۸۱۲')
  })
})
