import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadConfig, readBuiltConfig, writeBuiltConfig } from '../src/config.js'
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
      c.doctor.fellowship_line,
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
      c.links.instagram,
      c.links.hospital,
      c.licence.box,
    ]) {
      expect(unset).toBeNull()
    }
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
