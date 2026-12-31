// (cr-11-T126, cr-11-T127) The working days (schedule.fa.html#days, #my-days, #my-days-opto, #close,
// #open-day and #states): the month that holds Saturday 12 December 2026 (21 Azar 1405), the notices
// of a closing, an opening and a reopening, and every refusal of the two forms.
import {
  instantOf,
  jalaliOf,
  portalPaths,
  weekdayOf,
  type ClosureRowVM,
  type CoreLang,
  type DaySpanVM,
  type MonthVM,
  type StaffCloseVM,
  type StaffDaysVM,
  type StaffOpenVM,
  type StaffRef,
  type TehranDate,
  type WorkDayVM,
} from '@clinic/shared/core'
import { portalChrome } from './portal.js'
import type { PortalStaffState } from './staff.js'

const TODAY = '2026-12-12'
const add = (d: TehranDate, n: number): TehranDate =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const at = (d: TehranDate, hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number)
  return new Date(Date.parse(instantOf(d)) + (h * 60 + m) * 60_000).toISOString()
}
const span = (d: TehranDate, from: string, to: string): DaySpanVM => ({
  from: at(d, from),
  to: at(d, to),
})
const monthKey = (lang: CoreLang, d: TehranDate) =>
  lang === 'fa' ? `${String(jalaliOf(d).year)}-${String(jalaliOf(d).month)}` : d.slice(0, 7)
/** The days of the page's month that holds `d`. */
function monthOf(lang: CoreLang, d: TehranDate): TehranDate[] {
  let first = d
  while (monthKey(lang, add(first, -1)) === monthKey(lang, d)) first = add(first, -1)
  const days: TehranDate[] = []
  for (let x = first; monthKey(lang, x) === monthKey(lang, d); x = add(x, 1)) days.push(x)
  return days
}
function monthsOf(lang: CoreLang, shown: TehranDate): MonthVM[] {
  const months: MonthVM[] = []
  let first = monthOf(lang, TODAY)[0] ?? TODAY
  for (let i = 0; i < 13; i += 1) {
    const days = monthOf(lang, first)
    months.push({ first, current: days.includes(shown) })
    first = add(days.at(-1) ?? first, 1)
  }
  return months
}

const FORM = { token: '', values: {}, errors: [], problem: null }

export function dayStates(lang: CoreLang, dr1: StaffRef, opt: StaffRef): PortalStaffState[] {
  type Who = 'assistant' | 'drFerdousi' | 'optometrist'
  const chrome = (who: Who, notice: StaffDaysVM['chrome']['notice'] = null) => ({
    ...portalChrome(lang, who, {}, portalPaths.staff.days),
    notice,
  })
  const blank = (date: TehranDate): WorkDayVM => ({
    date,
    state: 'none',
    closedBy: null,
    hours: [],
    closedHours: [],
    visits: 0,
    mustChange: 0,
    past: date < TODAY,
  })
  const whole = (d: TehranDate): DaySpanVM => ({ from: instantOf(d), to: instantOf(add(d, 1)) })
  /** The office's month: the days as drawn, by their date. */
  const office: Record<TehranDate, Partial<WorkDayVM>> = {
    '2026-12-12': { visits: 6 },
    '2026-12-14': {
      state: 'part_closed',
      closedBy: 'office',
      closedHours: [span('2026-12-14', '17:00', '18:00')],
      visits: 5,
    },
    '2026-12-16': {
      state: 'closed',
      closedBy: 'office',
      closedHours: [whole('2026-12-16')],
      visits: 2,
      mustChange: 2,
    },
    '2026-12-17': {
      state: 'opened',
      hours: [span('2026-12-17', '10:00', '12:00')],
      visits: 2,
    },
    '2026-12-19': { visits: 4 },
    '2026-12-21': { visits: 1 },
  }
  const days = (
    shown: TehranDate,
    working: readonly string[],
    over: Record<TehranDate, Partial<WorkDayVM>>,
  ): WorkDayVM[] =>
    monthOf(lang, shown).map((d) => ({
      ...blank(d),
      ...(working.includes(weekdayOf(d))
        ? { state: 'open' as const, hours: [span(d, '16:00', '19:30')] }
        : {}),
      ...over[d],
    }))
  const day = (id: number, date: TehranDate, mustChange = 0, works = true) => ({
    id,
    date,
    works,
    mustChange,
  })
  const closures: ClosureRowVM[] = [
    {
      days: [day(1, '2026-12-14')],
      doctor: null,
      from: '2026-12-14',
      to: '2026-12-14',
      hours: span('2026-12-14', '17:00', '18:00'),
      note: lang === 'fa' ? 'جلسهٔ بیمارستان' : 'Hospital meeting',
      canReopen: true,
    },
    {
      days: [day(2, '2026-12-16', 2)],
      doctor: null,
      from: '2026-12-16',
      to: '2026-12-16',
      hours: null,
      note: '',
      canReopen: true,
    },
    {
      days: [day(3, '2026-12-19')],
      doctor: opt,
      from: '2026-12-19',
      to: '2026-12-19',
      hours: null,
      note: '',
      canReopen: true,
    },
    {
      days: [
        day(4, '2026-12-26'),
        day(5, '2026-12-27', 0, false),
        day(6, '2026-12-28', 1),
        day(7, '2026-12-29', 0, false),
        day(8, '2026-12-30', 1),
      ],
      doctor: dr1,
      from: '2026-12-26',
      to: '2026-12-30',
      hours: null,
      note: lang === 'fa' ? 'سفر' : 'Travel',
      canReopen: true,
    },
  ]
  const months = monthsOf(lang, TODAY)
  const page = (extra: Partial<StaffDaysVM> = {}): StaffDaysVM => ({
    chrome: chrome('assistant'),
    who: 'office',
    doctors: [dr1, opt],
    canChange: true,
    chosen: TODAY,
    days: days(TODAY, ['sat', 'mon', 'wed'], office),
    months,
    previous: add(months[0]?.first ?? TODAY, -1),
    next: months[1]?.first ?? null,
    closures,
    openings: [
      {
        id: 1,
        doctor: dr1,
        date: '2026-12-17',
        hours: span('2026-12-17', '10:00', '12:00'),
        note: '',
        canDelete: true,
      },
    ],
    weekly: null,
    stillClosed: null,
    form: FORM,
    ...extra,
  })
  const drHours = (['sat', 'mon', 'wed'] as const).map((d) => ({
    day: d,
    opens: '16:00',
    closes: '19:30',
  }))
  /** A doctor's own page: the office's closures stand without a button. */
  const own = (who: 'drFerdousi' | 'optometrist', extra: Partial<StaffDaysVM> = {}) => {
    const me = who === 'drFerdousi' ? dr1 : opt
    return page({
      chrome: chrome(who),
      who: me.id,
      closures: closures
        .filter((c) => c.doctor === null || c.doctor.id === me.id)
        .map((c) => ({ ...c, canReopen: c.doctor !== null })),
      openings: [],
      weekly:
        who === 'drFerdousi'
          ? { doctor: dr1, hours: drHours, slotMinutes: 15, canEdit: false }
          : {
              doctor: opt,
              hours: [
                { day: 'sun', opens: '10:00', closes: '13:00' },
                { day: 'tue', opens: '16:30', closes: '19:00' },
              ],
              slotMinutes: 20,
              canEdit: true,
            },
      ...(who === 'optometrist'
        ? {
            days: days(TODAY, ['sun', 'tue'], {
              '2026-12-13': { visits: 3 },
              '2026-12-15': {
                state: 'part_closed',
                closedBy: 'doctor',
                closedHours: [span('2026-12-15', '16:30', '17:30')],
                visits: 2,
              },
              '2026-12-16': {
                state: 'closed',
                closedBy: 'office',
                closedHours: [whole('2026-12-16')],
              },
              '2026-12-19': {
                state: 'closed',
                closedBy: 'doctor',
                closedHours: [whole('2026-12-19')],
              },
              '2026-12-20': { visits: 1 },
            }),
          }
        : {}),
      ...extra,
    })
  }
  const state = (id: string, label: string, vm: StaffDaysVM): PortalStaffState => ({
    id,
    label,
    render: (r) => r.staff.days(vm),
  })
  const reopened = (mustChange: number, stillClosed: StaffDaysVM['stillClosed'] = null) =>
    page({
      // still closed for the whole office is said on a doctor's calendar
      ...(stillClosed?.doctor === null ? { who: 1, openings: [] } : {}),
      chrome: chrome('assistant', 'day_reopened'),
      chosen: '2026-12-16',
      stillClosed,
      days: days(TODAY, ['sat', 'mon', 'wed'], {
        ...office,
        '2026-12-16':
          mustChange === 0 && stillClosed?.doctor !== null
            ? { visits: 2 }
            : { ...office['2026-12-16'], mustChange },
      }),
      closures: closures.filter((c) => c.days[0]?.id !== 2),
    })
  const later = monthsOf(lang, TODAY)[8]?.first ?? TODAY
  const lastMonth = monthsOf(lang, TODAY).at(-1)?.first ?? TODAY

  const visit = (id: number, hhmm: string, fa: [string, string], en: [string, string]) => ({
    id,
    startsAt: at('2026-12-16', hhmm),
    name: { first: fa[0], last: fa[1], firstEn: en[0], lastEn: en[1] },
    phone: { e164: '+989120000000', cc: '98' },
    doctor: dr1,
  })
  const visits: StaffCloseVM['visits'] = [
    visit(1, '16:30', ['مریم', 'نمونه'], ['Maryam', 'Sample']),
    visit(2, '17:00', ['حسین', 'نمونه'], ['Hossein', 'Sample']),
  ]
  const closeForm = (extra: Partial<StaffCloseVM> = {}): StaffCloseVM => ({
    chrome: chrome('assistant'),
    doctors: [dr1, opt],
    own: null,
    visits: [],
    closures: [],
    today: TODAY,
    form: { ...FORM, values: { date: '2026-12-16', doctor: '', span: 'day' } },
    ...extra,
  })
  const openForm = (extra: Partial<StaffOpenVM> = {}): StaffOpenVM => ({
    chrome: chrome('assistant'),
    doctors: [dr1, opt],
    own: null,
    today: TODAY,
    form: { ...FORM, values: { date: '2026-12-17', doctors: ['1'], from: '16:00', to: '19:30' } },
    ...extra,
  })
  /** A form as the server sent it before contract 1.27.8. */
  const beforeToday = <T extends { today?: TehranDate }>(vm: T): T => {
    const old = { ...vm }
    delete old.today
    return old
  }
  const close = (id: string, label: string, vm: StaffCloseVM): PortalStaffState => ({
    id,
    label,
    render: (r) => r.staff.closeDay(vm),
  })
  const open = (id: string, label: string, vm: StaffOpenVM): PortalStaffState => ({
    id,
    label,
    render: (r) => r.staff.openDay(vm),
  })
  const last = page({
    chosen: lastMonth,
    days: days(lastMonth, ['sat', 'mon', 'wed'], {}),
    months: monthsOf(lang, lastMonth),
    next: null,
    closures: [],
    openings: [],
  })
  const dayValues = { date: '2026-12-16', to_date: '2026-12-16', doctor: '' }
  const openValues = { date: '2026-12-19', doctors: ['1'], from: '10:00', to: '12:00' }
  return [
    state('days', 'DS-168: the working days of the whole office', page()),
    state(
      'days-last',
      'bug cr-11-T141-regression-2, contract 1.27.10: the last month that can be reached',
      { ...last, today: TODAY },
    ),
    state('days-last-no-today', 'contract 1.27.10: the same, no `today` from the server', last),
    state(
      'days-closed',
      'DS-168: a day was closed; the chosen day is a closed one',
      page({ chrome: chrome('assistant', 'day_closed'), chosen: '2026-12-16' }),
    ),
    state(
      'days-closed-run',
      'DS-168: a run of days was closed for one doctor',
      page({
        chrome: chrome('assistant', 'day_closed'),
        chosen: '2026-12-26',
        who: 1,
        weekly: { doctor: dr1, hours: drHours, slotMinutes: 15, canEdit: false },
        days: days('2026-12-26', ['sat', 'mon', 'wed'], {
          '2026-12-26': { state: 'closed', closedBy: 'doctor' },
          '2026-12-28': { state: 'closed', closedBy: 'doctor', visits: 1, mustChange: 1 },
          '2026-12-30': { state: 'closed', closedBy: 'doctor', visits: 1, mustChange: 1 },
        }),
        months: monthsOf(lang, '2026-12-26'),
        openings: [],
      }),
    ),
    state(
      'days-opened',
      'DS-169: a day was opened outside the weekly hours',
      page({ chrome: chrome('assistant', 'day_opened'), chosen: '2026-12-17' }),
    ),
    state('days-reopened', 'BA-145: one closed day is open again', reopened(0)),
    state('days-reopened-still', 'BA-146: two visits still need a new time', reopened(2)),
    state('days-reopened-still-one', 'BA-146: one visit still needs a new time', reopened(1)),
    state(
      'days-reopened-office',
      'BA-146: no visit to change, still closed for the whole office',
      reopened(0, { doctor: null, hours: null }),
    ),
    state(
      'days-reopened-hours',
      'BA-146: no visit to change, still closed for one doctor for some hours',
      reopened(0, { doctor: dr1, hours: span('2026-12-16', '16:00', '17:30') }),
    ),
    state(
      'days-removed',
      'R33a: an opened day was taken back',
      page({ chrome: chrome('assistant', 'opening_removed'), chosen: '2026-12-17', openings: [] }),
    ),
    state(
      'days-has-visits',
      'DS-169 (409): an opened day with a visit on it cannot be taken back',
      page({ chosen: '2026-12-17', form: { ...FORM, problem: 'has_visits' } }),
    ),
    state(
      'days-date-wrong',
      'Q21 (422): the date to go to is no date',
      page({
        form: {
          ...FORM,
          values: { date: '1405/13/40' },
          errors: [{ field: 'date', code: 'invalid' }],
        },
      }),
    ),
    state(
      'days-optometrist',
      'BA-157: an assistant looks at the optometrist’s days, each with its own hours',
      page({
        who: opt.id,
        weekly: own('optometrist').weekly,
        days: own('optometrist').days,
        openings: [],
      }),
    ),
    state(
      'days-later',
      'R33a: a month ahead with nothing on it',
      page({
        chosen: later,
        days: days(later, ['sat', 'mon', 'wed'], {}),
        months: monthsOf(lang, later),
        closures: [],
        openings: [],
      }),
    ),
    state('days-own', 'DS-170: Dr Ferdousi’s own days; the hours are text', own('drFerdousi')),
    state(
      'days-own-optometrist',
      'DS-170, BA-157: the optometrist’s own days, with the control for the hours',
      own('optometrist', { chrome: chrome('optometrist', 'hours_saved') }),
    ),
    state(
      'days-other',
      'BA-147: a doctor looks at another doctor’s days; no control',
      own('optometrist', { chrome: chrome('drFerdousi'), canChange: false, closures: [] }),
    ),
    close(
      'close-day',
      'DS-169: closing a day with two visits; the question has no answer yet',
      closeForm({ visits, closures: closures.slice(1, 2) }),
    ),
    close('close-day-free', 'R33a: closing a day with no visit', closeForm()),
    close(
      'close-day-own',
      'R68a: a doctor closes a day of their own',
      closeForm({
        chrome: chrome('optometrist'),
        doctors: [],
        own: opt,
        form: { ...FORM, values: { date: '2026-12-15', doctor: String(opt.id), span: 'day' } },
      }),
    ),
    close(
      'close-day-unanswered',
      'DS-169 (422): the question has no answer',
      closeForm({
        visits,
        form: {
          ...FORM,
          values: { ...dayValues, span: 'day' },
          errors: [{ field: 'stand', code: 'choose' }],
        },
      }),
    ),
    close(
      'close-day-run',
      'DS-169 (422): a run of days with visits, no answer',
      closeForm({
        visits,
        closures: closures.slice(3),
        form: {
          ...FORM,
          values: { ...dayValues, to_date: '2026-12-30', span: 'day', doctor: '1' },
          errors: [{ field: 'stand', code: 'choose' }],
        },
      }),
    ),
    close(
      'close-day-added',
      'Q22 (422): a visit was booked meanwhile; the answer is asked again, the rest is kept',
      closeForm({
        visits: [...visits, visit(3, '18:15', ['سارا', 'نمونه'], ['Sara', 'Sample'])],
        form: {
          ...FORM,
          values: {
            ...dayValues,
            span: 'hours',
            from: '16:00',
            to: '19:00',
            note: lang === 'fa' ? 'جلسه' : 'Meeting',
            stand: '',
          },
          errors: [{ field: 'stand', code: 'choose' }],
        },
      }),
    ),
    close(
      'close-day-later',
      'R33a: a day seven months ahead; the lists still start today',
      closeForm({ form: { ...FORM, values: { date: '2027-07-17', doctor: '', span: 'day' } } }),
    ),
    close(
      'close-day-no-today',
      'contract 1.27.8: no `today` from the server; the lists start on the form’s day',
      beforeToday(closeForm({ visits })),
    ),
    close(
      'close-day-hours',
      'Q21 (422): some hours, the end before the start',
      closeForm({
        form: {
          ...FORM,
          values: { ...dayValues, span: 'hours', from: '18:00', to: '17:00' },
          errors: [{ field: 'to', code: 'order' }],
        },
      }),
    ),
    close(
      'close-day-hours-run',
      'Q21 (422): some hours of several days; hours missing; a long note',
      closeForm({
        form: {
          ...FORM,
          values: {
            ...dayValues,
            to_date: '2026-12-18',
            span: 'hours',
            from: '',
            to: '',
            note: 'x'.repeat(121),
          },
          errors: [
            { field: 'to_date', code: 'invalid' },
            { field: 'from', code: 'required' },
            { field: 'to', code: 'required' },
            { field: 'note', code: 'too_long' },
          ],
        },
      }),
    ),
    close(
      'close-day-date',
      'Q21 (422): a day that cannot be closed, and an end before it',
      closeForm({
        form: {
          ...FORM,
          values: { date: '1405/13/40', to_date: '2026-12-10', span: 'day', doctor: '' },
          errors: [
            { field: 'date', code: 'invalid' },
            { field: 'to_date', code: 'order' },
          ],
        },
      }),
    ),
    open('open-day', 'DS-169: opening a day for one doctor', openForm()),
    open(
      'open-day-no-today',
      'contract 1.27.8: no `today` from the server; the list starts on the form’s day',
      beforeToday(openForm()),
    ),
    open(
      'open-day-own',
      'R68a: a doctor opens a day of their own',
      openForm({ chrome: chrome('optometrist'), doctors: [], own: opt }),
    ),
    open(
      'open-day-works',
      'DS-169 (422): the doctor already works that day',
      openForm({
        form: {
          ...FORM,
          values: openValues,
          errors: [{ field: 'date', code: 'works_that_day' }],
        },
      }),
    ),
    open(
      'open-day-nobody',
      'Q21 (422): no doctor chosen, a time missing, shorter than a visit',
      openForm({
        form: {
          ...FORM,
          values: { ...openValues, doctors: [], from: '', to: '10:05' },
          errors: [
            { field: 'doctors', code: 'required' },
            { field: 'from', code: 'required' },
            { field: 'to', code: 'invalid' },
          ],
        },
      }),
    ),
    ...(['office_closed', 'closed', 'has_visits'] as const).map((problem) =>
      open(
        `open-day-${problem.replace('_', '-')}`,
        `DS-169 (409): ${problem}`,
        openForm({ form: { ...FORM, values: openValues, problem } }),
      ),
    ),
    open(
      'open-day-own-office-closed',
      'BA-145 (409): the office is closed, to the doctor whose day it is',
      openForm({
        chrome: chrome('drFerdousi'),
        own: dr1,
        form: { ...FORM, values: openValues, problem: 'office_closed' },
      }),
    ),
  ]
}
