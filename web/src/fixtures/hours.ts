// (cr-8-T19; cr-11-T145) The doctors' table and the page of a doctor's weekly hours
// (staff.*.html#hours, schedule.*.html#my-hours and #states): a doctor's own page, the same page
// for an assistant, a stored time and length outside the choices, and each refusal.
import {
  portalPaths,
  type CoreLang,
  type StaffDoctorsVM,
  type StaffHoursVM,
  type StaffRef,
} from '@clinic/shared/core'
import { dayStates } from './days.js'
import { portalChrome } from './portal.js'
import type { PortalStaffState } from './staff.js'

export function hoursStates(lang: CoreLang, dr1: StaffRef, opt: StaffRef): PortalStaffState[] {
  const form = { token: '', values: {}, errors: [], problem: null }
  const chrome = (who: 'admin' | 'assistant' | 'optometrist', path = portalPaths.staff.doctors) =>
    portalChrome(lang, who, {}, path)
  const two: StaffRef = {
    id: 2,
    name: lang === 'fa' ? 'دکتر نمونه' : 'Dr Sample',
    role: 'doctor',
    title: 'doctor',
  }
  const hours: StaffHoursVM['hours'] = [
    { day: 'sun', opens: '10:00', closes: '13:00' },
    { day: 'tue', opens: '16:30', closes: '19:00' },
  ]
  const doctors = (extra: Partial<StaffDoctorsVM> = {}): StaffDoctorsVM => ({
    chrome: chrome('assistant'),
    doctors: [
      {
        doctor: dr1,
        active: true,
        configured: true,
        hours: (['sat', 'mon', 'wed'] as const).map((day) => ({
          day,
          opens: '16:00',
          closes: '19:30',
        })),
        slotMinutes: 15,
      },
      { doctor: two, active: true, configured: true, hours, slotMinutes: 20 },
      { doctor: opt, active: true, configured: false, hours: [], slotMinutes: 20 },
    ],
    form,
    ...extra,
  })
  const page = (extra: Partial<StaffHoursVM> = {}): StaffHoursVM => ({
    chrome: chrome('assistant', (l) => portalPaths.staff.hours(l, two.id)),
    doctor: two,
    own: false,
    hours,
    slotMinutes: 20,
    form,
    ...extra,
  })
  const own = {
    chrome: chrome('optometrist', (l) => portalPaths.staff.hours(l, opt.id)),
    doctor: opt,
    own: true,
  }
  const state = (
    id: string,
    label: string,
    extra: Partial<StaffHoursVM> = {},
  ): PortalStaffState => ({
    id,
    label,
    render: (r) => r.staff.hours(page(extra)),
  })
  /** What the form sends of Sunday and Tuesday, with `over` on top. */
  const sent = (over: Record<string, string>) => ({
    sun: 'on',
    sun_opens: '10:00',
    sun_closes: '13:00',
    tue: 'on',
    tue_opens: '16:30',
    tue_closes: '19:00',
    slot_minutes: '20',
    ...over,
  })
  return [
    {
      id: 'doctors',
      label: 'S43, BA-157: the doctors’ hours, each other doctor’s row leading to its page',
      render: (r) => r.staffPortal.doctors(doctors()),
    },
    {
      id: 'doctors-own',
      label: 'R68a: a doctor reads the table and opens their own hours only',
      render: (r) =>
        r.staffPortal.doctors(doctors({ chrome: chrome('optometrist'), ownId: opt.id })),
    },
    {
      id: 'doctors-saved',
      label: 'bug cr-11-sit2-accessibility-1: an assistant saved a doctor’s weekly hours',
      render: (r) =>
        r.staffPortal.doctors(
          doctors({
            chrome: { ...chrome('assistant'), notice: 'hours_saved' as const },
            ...{ saved: opt },
          }),
        ),
    },
    {
      id: 'doctors-saved-one',
      label: 'bug cr-11-sit3-functional-3: the same with one other doctor, not named by the server',
      render: (r) => {
        const vm = doctors({ chrome: { ...chrome('admin'), notice: 'hours_saved' as const } })
        return r.staffPortal.doctors({
          ...vm,
          doctors: vm.doctors.filter((d) => d.doctor.id !== two.id),
        })
      },
    },
    {
      id: 'doctors-saved-many',
      label: 'bug cr-11-sit3-functional-3: the same with several, not named by the server',
      render: (r) =>
        r.staffPortal.doctors(
          doctors({ chrome: { ...chrome('admin'), notice: 'hours_saved' as const } }),
        ),
    },
    state('hours', 'BA-157: an assistant opens a doctor’s weekly hours'),
    state('hours-own', 'DS-170: a doctor’s own weekly hours', own),
    state('hours-first', 'BA-157: no hours yet', { hours: [], slotMinutes: 20 }),
    state('hours-odd', 'BA-157: a stored time and length outside the choices', {
      hours: [{ day: 'mon', opens: '16:10', closes: '18:46' }],
      slotMinutes: 12,
    }),
    state('hours-none', 'BA-157: sent with no day chosen (422)', {
      form: {
        ...form,
        values: { slot_minutes: '30' },
        errors: [{ field: 'days', code: 'required' }],
      },
    }),
    state('hours-refused', 'BA-157: an end before its start, and a time missing (422)', {
      form: {
        ...form,
        values: sent({ sun_opens: '13:00', sun_closes: '10:00', tue_closes: '' }),
        errors: [
          { field: 'tue_closes', code: 'required' },
          { field: 'sun_closes', code: 'order' },
        ],
      },
    }),
    state('hours-length', 'R68: a length the server refuses (422)', {
      ...own,
      form: {
        ...form,
        values: sent({ slot_minutes: '7' }),
        errors: [{ field: 'slot_minutes', code: 'invalid' }],
      },
    }),
    // (cr-11-T126, cr-11-T127) the working days and their two forms
    ...dayStates(lang, dr1, opt),
  ]
}
