// (cr-11-T2, cr-11-T76) The cr-11 keys of config/site.yaml (contracts/content-and-config.md).
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseConfig } from '../src/config.js'
import { withYears, yearsInMedicine } from '../src/core.js'
import { readMapDrawing, readYaml, releaseProblems, toConfirmMarkdown } from '../src/release.js'
import { PRODUCT_ROOT, SAMPLE_CONFIG_PATH, testConfig } from '../src/fixtures/index.js'

interface Entry {
  value: unknown
  [key: string]: unknown
}
/** The configuration with one entry's value replaced. */
function withValue(key: string, value: unknown): unknown {
  const tree = structuredClone(readYaml(SAMPLE_CONFIG_PATH))
  let node = tree as Record<string, unknown>
  for (const part of key.split('.')) node = node[part] as Record<string, unknown>
  ;(node as Entry).value = value
  return tree
}
const parse = (key: string, value: unknown) => () => parseConfig(withValue(key, value), 'x')
const config = testConfig('sample')

describe('cr-11 configuration keys (T2)', () => {
  it('holds the values of the contract', () => {
    expect(config.phone.countries).toEqual([
      ...['IR', 'IQ', 'AF', 'TJ', 'TR', 'AE', 'SA', 'KW', 'QA', 'BH', 'OM'],
    ])
    expect(config.calendar.google_link).toBe(true)
    expect(config.portal.medical_records_may_be_deleted).toBe(false)
    expect(config.booking.staff_months_ahead).toBe(12)
    expect(config.booking.days_ahead).toBe(45)
    expect(config.first_language.elsewhere).toBe('browser')
    expect(config.first_language.countries.ar).toHaveLength(22)
    // The user may turn the mark off (deploy/CLOUDFLARE.md): either value is right.
    expect(typeof config.identity.mark).toBe('boolean')
  })

  it('R20b: a removed country, or one without a calling code, fails and names both keys', () => {
    expect(parse('phone.countries', ['IR', 'IL'])).toThrow(
      /phone\.countries.*abroad\.removed_countries/,
    )
    expect(parse('phone.countries', ['IR', 'AQ'])).toThrow(/phone\.countries.*calling-code table/)
    expect(parse('phone.keeps_leading_zero', ['AQ'])).toThrow(/phone\.keeps_leading_zero/)
  })

  it('R1a: a country in two lists, or no ISO code, fails and names both lists', () => {
    const lists = { fa: ['IR', 'AF'], tg: ['TJ'], ar: ['IQ', 'AF'] }
    expect(parse('first_language.countries', lists)).toThrow(
      /AF is in first_language\.countries\.fa and first_language\.countries\.ar/,
    )
    expect(parse('first_language.countries', { ...lists, ar: ['XX'] })).toThrow(/XX is not/)
  })

  it('Q21: staff reach 1 to 12 months ahead', () => {
    expect(parse('booking.staff_months_ahead', 13)).toThrow(/staff_months_ahead/)
    expect(parse('booking.staff_months_ahead', 0)).toThrow(/staff_months_ahead/)
  })

  it('cr-11-56: identity.mark is the only key about the mark or an icon', () => {
    for (const old of ['eye_mark', 'tab_icon']) {
      const tree = structuredClone(readYaml(SAMPLE_CONFIG_PATH)) as { identity: object }
      Object.assign(tree.identity, { [old]: { value: true, class: 2, source: 'x' } })
      expect(() => parseConfig(tree, 'x'), old).toThrow(new RegExp(old))
    }
  })
})

describe("the doctor's account (T76, R11, BA-153)", () => {
  const text = (v: string) => ({ fa: v, en: v, ar: v, tg: v })

  it('BA-153: more than 45 years in 2026, 50 from 2030; 35 for a start in 1990', () => {
    expect(yearsInMedicine(config, 2026)).toBe(45)
    expect(yearsInMedicine(config, 2029)).toBe(45)
    expect(yearsInMedicine(config, 2030)).toBe(50)
    const later = parseConfig(withValue('doctor.medicine_since', 1990), 'x')
    expect(yearsInMedicine(later, 2026)).toBe(35)
  })

  it('BA-153: Persian digits in Persian, and no other word in braces is left', () => {
    for (const lang of ['fa', 'en', 'ar', 'tg'] as const) {
      const lead = withYears(config.doctor.account.lead?.[lang] ?? '', config, lang, 2026)
      expect(lead).toContain(lang === 'fa' ? '۴۵' : '45')
      expect(lead).not.toMatch(/[{}]|1979|۱۳۵۸|1358/)
    }
  })

  it('a lead without {years}, or a text with another word in braces, fails', () => {
    expect(parse('doctor.account.lead', text('no figure'))).toThrow(/doctor\.account\.lead/)
    expect(parse('doctor.account.lead', text('{years} {since}'))).toThrow(/doctor\.account\.lead/)
    expect(parse('doctor.account.view', text('{years}'))).toThrow(/doctor\.account\.view/)
    expect(parse('doctor.account.travel', text('{since}'))).toThrow(/doctor\.account\.travel/)
    expect(parse('doctor.account.view', null)).not.toThrow()
  })

  it('R5: the release check names each new fact, and TO-CONFIRM.md says with which item', () => {
    const tree = readYaml(SAMPLE_CONFIG_PATH)
    const problems = releaseProblems(
      tree,
      readMapDrawing(join(PRODUCT_ROOT, 'config', 'map-drawing.yaml')),
    )
    const list = toConfirmMarkdown(tree).split('\n')
    const rowOf = (key: string) => list.find((l) => l.startsWith(`| \`${key}\` |`)) ?? ''
    for (const [key, item] of [
      ['doctor.account.lead', '109'],
      ['doctor.account.isfahan', '125'],
      ['doctor.account.tehran', '108'],
      ['doctor.account.travel', '110'],
      ['doctor.account.view', '126'],
      ['doctor.hospital_now', '113'],
      ['doctor.personal_note', '114'],
      ['identity.mark', '116'],
      ['portal.medical_records_may_be_deleted', '105'],
    ] as const) {
      expect(problems).toContain(`${key}: class 2 value not confirmed`)
      expect(rowOf(key), key).toContain(item)
    }
    expect(rowOf('identity.mark')).toContain('business-plan.md section 9 item 14')
    expect(problems.join('\n')).not.toMatch(/medicine_since|first_language\.elsewhere/)
  })
})
