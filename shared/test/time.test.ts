import { describe, expect, it } from 'vitest'
import { paths } from '../src/routes.js'
import {
  fromSlotValue,
  instantOf,
  isTehranDate,
  tehranDate,
  toSlotValue,
  weekdayOf,
} from '../src/time.js'
import { FIXED_NOW } from '../src/fixtures/index.js'

describe('Tehran time', () => {
  it('maps instants to Tehran slots and days at UTC+3:30', () => {
    expect(toSlotValue('2026-12-14T12:45:00Z')).toBe('2026-12-14T16:15')
    expect(fromSlotValue('2026-12-14T16:15')).toBe('2026-12-14T12:45:00Z')
    expect(tehranDate('2026-12-13T20:30:00Z')).toBe('2026-12-14')
    expect(instantOf('2026-12-14')).toBe('2026-12-13T20:30:00Z')
    expect(weekdayOf(tehranDate(FIXED_NOW))).toBe('sat')
  })
  it('refuses dates that do not exist', () => {
    expect(fromSlotValue('2026-02-30T16:00')).toBeNull()
    expect(fromSlotValue('2026-12-14T24:00')).toBeNull()
    expect(isTehranDate('2026-13-01')).toBe(false)
    expect(isTehranDate('2028-02-29')).toBe(true)
  })
})

describe('routes', () => {
  it('builds Persian paths without a prefix and English under /en', () => {
    expect(paths.home('fa')).toBe('/')
    expect(paths.home('en')).toBe('/en/')
    expect(paths.topic('en', 'strabismus', 'children')).toBe('/en/strabismus/children/')
    expect(paths.staff.newBooking('2026-12-14', '16:15')).toBe(
      '/staff/bookings/new/2026-12-14/1615/',
    )
  })
})
