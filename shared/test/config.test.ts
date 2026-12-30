import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseConfig } from '../src/config.js'
import { loadConfig, readBuiltConfig, writeBuiltConfig } from '../src/config-files.js'
import { readYaml } from '../src/release.js'
import { configTree, SAMPLE_CONFIG_PATH, writeConfig } from '../src/fixtures/index.js'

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
      c.office.optometrist.line_named,
      c.dushanbe.days,
    ]) {
      expect(unset).toBeNull()
    }
  })

  it('cr-11-41: a file that names a retired photograph slot is refused', () => {
    for (const slot of ['slot_3', 'slot_4']) {
      const tree = configTree('sample') as { photos: { slots: { value: Record<string, unknown> } } }
      tree.photos.slots.value[slot] = 'placeholder'
      expect(() => parseConfig(tree, 'retired')).toThrow(new RegExp(slot))
    }
  })

  it('cr-4: holds the Latin name Ferdousi, the Dushanbe practice and the photo with its consent mark on (cr-5, BA-36)', () => {
    const c = loadConfig(SAMPLE_CONFIG_PATH)
    expect(c.doctor.name.en).toBe('Dr Ahmadali Ferdousi')
    expect(c.doctor.other_spellings).toEqual(['Ahmad Ali Ferdosi'])
    expect(c.site.url).toBe('https://drferdousi.com')
    expect(c.first_language).not.toHaveProperty('persian_if_listed')
    expect(c.menu.show_topics).toBe(true)
    expect(c.dushanbe.phone).toBe('+992446400102')
    expect(c.dushanbe.place?.en).toBe('Ibn Sina International Clinic')
    expect(c.photos.dushanbe).toEqual({
      file: 'content/photos/dushanbe-visit.webp',
      consent_confirmed: true,
    })
    expect(c.office.optometrist.line.en).toContain('optometrist')
  })

  it('cr-11-T151: a site.yaml with abroad.form_on is refused, naming the key', () => {
    const tree = configTree('sample') as { abroad: Record<string, unknown> }
    tree.abroad.form_on = { value: true, class: 1, source: 'x' }
    expect(() => parseConfig(tree, 'retired')).toThrow(/retired: abroad: .*"form_on"/)
  })

  it('cr-4 (BA-31): links.whatsapp is set exactly when abroad.ways holds whatsapp', () => {
    const raw = readYaml(SAMPLE_CONFIG_PATH) as {
      links: { whatsapp: { value: unknown } }
      abroad: { ways: { value: unknown } }
    }
    const linkOnly = structuredClone(raw)
    linkOnly.links.whatsapp.value = 'https://wa.me/989120000011'
    expect(() => parseConfig(linkOnly, 'x')).toThrow(/links\.whatsapp.*abroad\.ways/)
    const wayOnly = structuredClone(raw)
    wayOnly.abroad.ways.value = ['call', 'whatsapp']
    expect(() => parseConfig(wayOnly, 'x')).toThrow(/links\.whatsapp.*abroad\.ways/)
    const both = structuredClone(wayOnly)
    both.links.whatsapp.value = 'https://wa.me/989120000011'
    expect(parseConfig(both, 'x').abroad.ways).toContain('whatsapp')
  })

  it('cr-1: sameAs holds the confirmed Instagram address and never the LinkedIn placeholder', () => {
    const c = loadConfig(SAMPLE_CONFIG_PATH)
    expect(c.links.instagram).not.toBeNull()
    expect(c.sameAs).toEqual([c.links.instagram])
    // cr-9-2: a sample or placeholder link resolves to null, so nothing can render it
    expect(c.links.linkedin).toBeNull()
    expect(c.sameAs.join(' ')).not.toContain('REPLACE-ME')
  })

  it('cr-9-2: a link marked sample, or holding the placeholder, resolves to null', () => {
    const tree = readYaml(SAMPLE_CONFIG_PATH) as { links: Record<string, Record<string, unknown>> }
    Object.assign(tree.links.instagram ?? {}, { sample: true })
    Object.assign(tree.links.hospital ?? {}, { value: 'https://hospital.example/REPLACE-ME' })
    Object.assign(tree.links.linkedin ?? {}, {
      value: 'https://www.linkedin.com/in/someone',
      sample: false,
    })
    const c = parseConfig(tree, 'x')
    expect(c.links.instagram).toBeNull()
    expect(c.links.hospital).toBeNull()
    expect(c.links.linkedin).toBe('https://www.linkedin.com/in/someone')
  })

  it('cr-9-1: the postal code and region are optional; a postal code must be digits', () => {
    const tree = readYaml(SAMPLE_CONFIG_PATH) as {
      office: { postal: { value: Record<string, unknown> } }
    }
    delete tree.office.postal.value.postal_code
    delete tree.office.postal.value.region
    expect(parseConfig(tree, 'x').office.postal.postal_code).toBeUndefined()
    tree.office.postal.value.postal_code = '1948845615'
    tree.office.postal.value.region = {
      fa: 'استان تهران',
      en: 'Tehran Province',
      ar: 'محافظة طهران',
      tg: 'Вилояти Теҳрон',
    }
    const c = parseConfig(tree, 'x')
    expect(c.office.postal.postal_code).toBe('1948845615')
    expect(c.office.postal.region?.en).toBe('Tehran Province')
    tree.office.postal.value.postal_code = '۱۹۴۸۸۴۵۶۱۵'
    expect(() => parseConfig(tree, 'x')).toThrow(/office\.postal/)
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
