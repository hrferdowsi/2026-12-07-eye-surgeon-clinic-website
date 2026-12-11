import { testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { clock, digits, formatPhone, hoursLine, mapLink } from '../src/format.js'

const config = testConfig('sample')

describe('display formatting', () => {
  it('R2: Persian pages write digits in Persian, English pages in Latin', () => {
    expect(digits('16 to 19', 'fa')).toBe('۱۶ to ۱۹')
    expect(digits('16', 'en')).toBe('16')
  })

  it('R4: the office numbers read as written on the mockups', () => {
    expect(formatPhone('+982122845812', 'fa')).toBe('۰۲۱ ۲۲۸۴ ۵۸۱۲')
    expect(formatPhone('+982122845812', 'en')).toBe('+98 21 2284 5812')
    expect(formatPhone('+989120000011', 'fa')).toBe('۰۹۱۲ ۰۰۰ ۰۰۱۱')
    expect(formatPhone('+989120000011', 'en')).toBe('+98 912 000 0011')
    expect(formatPhone('+96890000011', 'en')).toBe('+96890000011')
  })

  it('R4: a time on the hour drops its minutes in Persian; a half hour keeps them', () => {
    expect(clock('16:00', 'fa')).toBe('۱۶')
    expect(clock('19:30', 'fa')).toBe('۱۹:۳۰')
    expect(clock('19:30', 'en')).toBe('19:30')
  })

  it('R4: the hours line names the office days and hours from the configuration', () => {
    const { opens, closes } = config.hours
    expect(hoursLine(config, 'fa')).toBe(
      `شنبه، دوشنبه و چهارشنبه، ${clock(opens, 'fa')} تا ${clock(closes, 'fa')}`,
    )
    expect(hoursLine(config, 'en')).toBe(
      `Saturday, Monday and Wednesday, ${opens} to ${closes}, Tehran time`,
    )
  })

  it('R14: map links carry the configured coordinates', () => {
    expect(mapLink(config.office.map_links.neshan, config)).toBe(
      'https://neshan.org/maps/@35.763422,51.444962,17.0z',
    )
  })
})
