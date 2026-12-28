// (cr-11-T101) R33a and R68a, openapi.yaml Q21: a typed day, closing and opening days (BA-145), and
// the weekly hours with a tick for each day (BA-157).
import { describe, expect, it } from 'vitest'
import {
  closureForm,
  hoursForm,
  monthsAhead,
  openingForm,
  parseDay,
  paths,
  portalPaths,
} from '../src/core.js'
import type { FieldError, FormResult } from '../src/index.js'

const TODAY = '2026-12-12'
const errorsOf = (r: FormResult<unknown>): FieldError[] => (r.ok ? [] : r.errors)

describe('parseDay (Q21)', () => {
  it('reads one day in either calendar and in any digits', () => {
    for (const typed of ['1405/09/28', '۱۴۰۵/۹/۲۸', '2026-12-19', '2026/12/19', '1405-9-28']) {
      expect(parseDay(typed), typed).toBe('2026-12-19')
    }
  })
  it('refuses a day that does not exist and anything that is not a day', () => {
    for (const typed of [
      '1405/12/31',
      '1405/12/30',
      '2026-02-29',
      '1405/13/1',
      '05/9/28',
      '28/9/1405',
      '1405/9-28',
      '',
    ])
      expect(parseDay(typed), typed).toBeNull()
  })
  it('counts months to the last day of a shorter one', () => {
    expect(monthsAhead('2026-12-12', 12)).toBe('2027-12-12')
    expect(monthsAhead('2026-12-31', 2)).toBe('2027-02-28')
  })
})

describe('closing days (BA-145)', () => {
  const close = (more: Record<string, string>) =>
    closureForm({ date: '2026-12-19', span: 'day', ...more }, TODAY)

  it('one day, a run, some hours of a day, and a day eight months ahead', () => {
    const one = close({})
    expect(one.ok && one.data).toEqual({
      date: '2026-12-19',
      toDate: '2026-12-19',
      hours: null,
      stand: null,
      note: '',
    })
    const run = close({ to_date: '۱۴۰۵/۱۰/۲', stand: 'no' })
    expect(run.ok && run.data).toMatchObject({ toDate: '2026-12-23', stand: false })
    const hours = close({ span: 'hours', from: '17:00', to: '18:00', to_date: '', stand: 'yes' })
    expect(hours.ok && hours.data).toMatchObject({
      hours: { from: '17:00', to: '18:00' },
      stand: true,
    })
    expect(close({ date: '2027-08-12' }).ok).toBe(true)
  })

  it('BA-145: each refusal is on its own field', () => {
    expect(errorsOf(close({ date: '2026-12-11' }))).toEqual([{ field: 'date', code: 'invalid' }])
    expect(errorsOf(close({ date: '2028-01-12' }))).toEqual([{ field: 'date', code: 'invalid' }])
    expect(errorsOf(close({ date: '' }))).toEqual([{ field: 'date', code: 'required' }])
    expect(errorsOf(close({ to_date: '2026-12-18' }))).toEqual([
      { field: 'to_date', code: 'order' },
    ])
    expect(errorsOf(close({ to_date: '2028-01-12' }))).toEqual([
      { field: 'to_date', code: 'invalid' },
    ])
    const hours = { span: 'hours', from: '17:00', to: '18:00' }
    expect(errorsOf(close({ ...hours, to_date: '2026-12-20' }))).toEqual([
      { field: 'to_date', code: 'invalid' },
    ])
    expect(errorsOf(close({ ...hours, to: '17:00', to_date: '' }))).toEqual([
      { field: 'to', code: 'order' },
    ])
  })
})

describe('opening a day (BA-145)', () => {
  const body = { date: '1405/9/26', doctors: ['1', '2', '1'], from: '10:00', to: '12:00' }
  it('one day for one doctor or several, each once', () => {
    const r = openingForm(body, TODAY)
    expect(r.ok && r.data).toEqual({
      date: '2026-12-17',
      doctors: [1, 2],
      hours: { from: '10:00', to: '12:00' },
      note: '',
    })
  })
  it('refuses nobody chosen and an end not after its start', () => {
    expect(errorsOf(openingForm({ ...body, doctors: [], to: '10:00' }, TODAY))).toEqual([
      { field: 'doctors', code: 'required' },
      { field: 'to', code: 'order' },
    ])
  })
})

describe('weekly hours with a tick for each day (BA-157)', () => {
  const two = {
    ticks: 'on',
    slot_minutes: '20',
    sun: 'on',
    sun_opens: '10:00',
    sun_closes: '13:00',
    tue: 'on',
    tue_opens: '16:30',
    tue_closes: '19:00',
  }
  it('BA-157: each day has its own hours', () => {
    const r = hoursForm(two)
    expect(r.ok && r.data).toEqual({
      hours: [
        { day: 'sun', opens: '10:00', closes: '13:00' },
        { day: 'tue', opens: '16:30', closes: '19:00' },
      ],
      slotMinutes: 20,
    })
  })
  it('BA-157: an unticked day is ignored, and its times come back', () => {
    const r = hoursForm({ ...two, tue: '', wed_opens: 'x' })
    expect(r.ok && r.data.hours).toEqual([{ day: 'sun', opens: '10:00', closes: '13:00' }])
    expect(r.values).toMatchObject({ sun: 'on', tue_opens: '16:30', wed_opens: 'x' })
    expect(r.values.tue).toBeUndefined()
  })
  it('BA-157: refused beside the field: no day, one time missing, an end before its start', () => {
    expect(errorsOf(hoursForm({ ticks: 'on', slot_minutes: '20' }))).toEqual([
      { field: 'days', code: 'required' },
    ])
    expect(errorsOf(hoursForm({ ...two, sun_closes: '' }))).toEqual([
      { field: 'sun_closes', code: 'required' },
    ])
    expect(errorsOf(hoursForm({ ...two, tue_closes: '16:00' }))).toEqual([
      { field: 'tue_closes', code: 'order' },
    ])
  })
})

describe('paths of 1.27.2', () => {
  it('builds each address of the contract', () => {
    const { staff, admin, portal } = portalPaths
    expect([
      paths.home('fa'),
      paths.preferences(),
      staff.daysOf('fa', TODAY, 'office'),
      staff.daysGo('en'),
      staff.dayForm('fa', TODAY, 3, 'open'),
      staff.openings('fa'),
      staff.deleteOpening('en', 4),
      staff.reopenDay('fa', 5),
      staff.unlink('en', 6),
      staff.time('fa', 6),
      staff.newBookingMonth('fa', TODAY, 2),
      staff.switches('en'),
      portal.erase('fa'),
      admin.sealedPage('fa', 2),
      admin.actLogin('en', 9),
    ]).toEqual([
      '/fa/',
      '/preferences/',
      '/staff/closures/2026-12-12/office/',
      '/en/staff/closures/go/',
      '/staff/closures/2026-12-12/3/open/',
      '/staff/closures/openings/',
      '/en/staff/closures/openings/4/delete/',
      '/staff/closures/5/reopen/',
      '/en/staff/bookings/6/unlink/',
      '/staff/bookings/6/time/',
      '/staff/bookings/new/month/2026-12-12/2/',
      '/en/staff/switches/',
      '/portal/erase/',
      '/staff/admin/sealed/page/2/',
      '/en/staff/admin/act/9/',
    ])
  })
})
