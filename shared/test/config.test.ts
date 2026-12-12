import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadConfig, parseConfig, readBuiltConfig, writeBuiltConfig } from '../src/config.js'
import { readYaml } from '../src/release.js'
import { SAMPLE_CONFIG_PATH, writeConfig } from '../src/fixtures/index.js'

const dir = mkdtempSync(join(tmpdir(), 'clinic-config-'))

describe('loadConfig', () => {
  it('R5: accepts the sample configuration and leaves every class 3 value null', () => {
    const c = loadConfig(SAMPLE_CONFIG_PATH)
    expect(c.doctor.name.fa).toBe('دکتر احمدعلی فردوسی')
    expect(c.office.phone).toBe('+982122845812')
    expect(c.hours.days).toEqual(['sat', 'mon', 'wed'])
    expect(c.booking.daily_request_ceiling).toBe(40)
    for (const unset of [
      c.site.search_verification,
      c.doctor.council_number,
      c.doctor.publications,
      c.doctor.experience_line,
      c.office.directions,
      c.office.visit_fee,
      c.office.insurers,
      c.office.maintainer,
      c.booking.minimum_age,
      c.booking.age_line,
      c.abroad.reply_language,
      c.abroad.contact_line,
      c.abroad.airport_line,
      c.links.whatsapp,
      c.links.hospital,
      c.licence.box,
    ]) {
      expect(unset).toBeNull()
    }
  })

  it('cr-1: sameAs holds the confirmed Instagram address and never the LinkedIn placeholder', () => {
    const c = loadConfig(SAMPLE_CONFIG_PATH)
    expect(c.links.instagram).not.toBeNull()
    expect(c.sameAs).toEqual([c.links.instagram])
    expect(c.links.linkedin).toContain('REPLACE-ME')
    expect(c.sameAs.join(' ')).not.toContain('REPLACE-ME')
  })

  it('cr-1: sameAs leaves out a link that is unconfirmed or sample', () => {
    const tree = readYaml(SAMPLE_CONFIG_PATH) as { links: Record<string, Record<string, unknown>> }
    const ig = tree.links.instagram
    if (ig) ig.confirmed = false
    expect(parseConfig(tree, 'x').sameAs).toEqual([])
    const li = tree.links.linkedin
    if (li)
      Object.assign(li, {
        value: 'https://www.linkedin.com/in/someone',
        sample: false,
        confirmed: true,
      })
    expect(parseConfig(tree, 'x').sameAs).toEqual(['https://www.linkedin.com/in/someone'])
  })

  it('cr-1: the street of the structured address is part of the shown address, in both languages', () => {
    const c = loadConfig(SAMPLE_CONFIG_PATH)
    for (const lang of ['fa', 'en'] as const) {
      expect(c.office.address[lang]).toContain(c.office.postal.street[lang])
    }
  })

  it('R14a: rejects an office service named like an area', () => {
    const tree = readYaml(SAMPLE_CONFIG_PATH) as {
      office: { services: { value: { id: string }[] } }
    }
    const first = tree.office.services.value[0]
    if (first) first.id = 'orbit'
    expect(() => parseConfig(tree, 'x')).toThrow(/office\.services/)
  })

  it('M7: accepts the filled configuration with every class 3 value set', () => {
    const c = loadConfig(writeConfig(dir, 'filled'))
    expect(c.licence.box?.position).toBe('after_first_screen')
    expect(c.booking.minimum_age).toBe(7)
    expect(c.links.whatsapp).not.toBeNull()
  })

  it('R5: rejects a missing class 1 value, naming the key', () => {
    const text = readFileSync(SAMPLE_CONFIG_PATH, 'utf8').replace(
      /value: ["']\+982122845812["']/,
      'value: null',
    )
    const path = join(dir, 'broken.yaml')
    writeFileSync(path, text)
    expect(() => loadConfig(path)).toThrow(/office\.phone/)
  })

  it('cr-2 (R5, BA-17): every visitor text holds four languages; a missing ar or tg fails', () => {
    const config = loadConfig(SAMPLE_CONFIG_PATH)
    expect(config.doctor.name.tg).toBe('Духтур Аҳмадалӣ Фирдавсӣ')
    expect(config.office.address.tg).toContain('Теҳрон')
    expect(config.office.languages_line).toEqual({
      ar: 'لغة العيادة هي الفارسية.',
      tg: 'Дар кабинет бо забони форсӣ гап мезананд.',
    })
    expect(config.abroad.countries_first).toEqual({
      ar: ['IQ', 'SA', 'KW', 'AE', 'QA', 'BH', 'OM'],
      tg: ['TJ'],
    })
    expect(Object.keys(config.booking.request_promise).sort()).toEqual(['en', 'fa'])
    const base = readFileSync(SAMPLE_CONFIG_PATH, 'utf8')
    for (const [line, key] of [
      ["      ar: 'الدكتور أحمد علي فردوسي'\n", /doctor\.name/],
      ["      tg: 'Кабинет дар рӯзҳои кории худ ҷавоб медиҳад.'\n", /booking\.abroad_answer/],
    ] as const) {
      expect(base).toContain(line)
      const path = join(dir, 'missing-lang.yaml')
      writeFileSync(path, base.replace(line, ''))
      expect(() => loadConfig(path)).toThrow(key)
    }
  })

  it('cr-2-T2 (cr-2-1): the own-site sentence is gone, and a file that still has it fails', () => {
    const base = readFileSync(SAMPLE_CONFIG_PATH, 'utf8')
    expect(base).not.toContain('own_site_line')
    const path = join(dir, 'own-site.yaml')
    writeFileSync(
      path,
      base.replace(
        '  languages_line:\n',
        "  own_site_line:\n    value: { fa: 'x', en: 'x' }\n    class: 2\n    source: x\n  languages_line:\n",
      ),
    )
    expect(() => loadConfig(path)).toThrow(/own_site_line/)
  })

  it('cr-2 (R45): a first country must be one the abroad form offers', () => {
    const path = join(dir, 'first.yaml')
    const base = readFileSync(SAMPLE_CONFIG_PATH, 'utf8')
    writeFileSync(path, base.replace('tg: [TJ]', 'tg: [XX]'))
    expect(() => loadConfig(path)).toThrow(/abroad\.countries_first/)
    writeFileSync(
      path,
      base.replace(
        'removed_countries:\n    value: [IL]',
        'removed_countries:\n    value: [IL, TJ]',
      ),
    )
    expect(() => loadConfig(path)).toThrow(/abroad\.countries_first/)
  })

  it('cr-2 scope constraint: the configuration takes Israel off the abroad form', () => {
    expect(loadConfig(SAMPLE_CONFIG_PATH).abroad.removed_countries).toContain('IL')
  })

  it('rejects an area named like a fixed path and an unknown key', () => {
    const base = readFileSync(SAMPLE_CONFIG_PATH, 'utf8')
    const area = join(dir, 'area.yaml')
    writeFileSync(
      area,
      base.replace('{ id: orbit, drawing: orbit }', '{ id: booking, drawing: orbit }'),
    )
    expect(() => loadConfig(area)).toThrow(/areas\.list\.3\.id/)
    const extra = join(dir, 'extra.yaml')
    writeFileSync(extra, `${base}\nsurprise:\n  value: 1\n  class: 3\n  source: x\n`)
    expect(() => loadConfig(extra)).toThrow(/surprise/)
  })

  it('writes the validated copy that the server reads back', () => {
    const out = join(dir, 'out')
    const written = writeBuiltConfig(SAMPLE_CONFIG_PATH, out)
    expect(readBuiltConfig(out)).toEqual(written)
  })
})
