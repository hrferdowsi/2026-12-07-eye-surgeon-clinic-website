// (cr-11-T157; contract 1.27.6) The history lines of the calendar with their days, hours and
// calendar (Q21), and the staff homes with the date and the number in the office.
import { portalPaths, type AuditRowVM, type CoreLang, type StaffRef } from '@clinic/shared/core'
import { ADMIN_CARDS, homeCards } from './home.js'
import { portalChrome } from './portal.js'
import type { PortalStaffState } from './staff.js'

export function historyStates(lang: CoreLang): PortalStaffState[] {
  const boss: StaffRef = {
    id: 9,
    name: lang === 'fa' ? 'مدیر نمونه' : 'Sample Admin',
    role: 'admin',
    title: null,
  }
  const line = (minute: number, action: string, fields: string[] = []): AuditRowVM => ({
    at: `2026-12-12T15:${String(minute)}:00Z`,
    actor: boss,
    actingAdmin: null,
    action,
    patient: null,
    targetLogin: null,
    fields,
  })
  const today = '2026-12-12'
  const cards = homeCards(ADMIN_CARDS, { visits: 8, messages: 3 })
  return [
    {
      id: 'admin-audit-calendar',
      label: 'cr-11-T157, Q21: calendar lines with their days, hours and whose calendar',
      render: (r) =>
        r.admin.audit({
          chrome: portalChrome(lang, 'admin', {}, portalPaths.admin.audit),
          rows: [
            line(50, 'closure_create', ['day=2026-12-19', 'office']),
            line(48, 'closure_create', [
              'from=2026-12-21',
              'to=2026-12-23',
              'hours=17:00-18:00',
              'doctor=1',
            ]),
            line(46, 'closure_reopen', ['day=2026-12-19', 'office']),
            line(44, 'opening_create', [
              'day=2026-12-20',
              'hours=09:00-12:00',
              'doctor=1',
              'doctor=2',
            ]),
            line(42, 'opening_delete', ['day=2026-12-20', 'hours=09:00-12:00', 'doctor=4']),
            line(40, 'hours_set', [
              'hours',
              'slot_minutes',
              'doctor=2',
              'sat=16:00-17:00',
              'tue=16:30-19:00',
              'slot_minutes=15',
            ]),
            // (1.27.8) a moved visit, old then new; one from before the tokens
            line(39, 'booking_move', [
              'starts_at',
              'doctor',
              'day=2026-12-19',
              'hours=16:30-16:45',
              'doctor=1',
              'day=2026-12-21',
              'hours=17:00-17:20',
              'doctor=2',
            ]),
            line(38, 'booking_move', ['doctor']),
            line(37, 'suggest_limit'),
            // (Q20) the lines of the list of online services, as the server splits them
            line(36, 'switches', ['booking.public:ar=0', 'tg=0']),
            line(34, 'switches', ['call.public:fa=1', 'en=1']),
            line(32, 'switches', ['booking.portal:fa=1', 'en=0']),
          ],
          // (1.27.7) the doctors the lines name; one whose calendar is gone stays a number
          doctors: [
            {
              id: 1,
              name: lang === 'fa' ? 'دکتر احمدعلی فردوسی' : 'Dr Ahmadali Ferdousi',
              role: 'doctor',
              title: 'doctor',
            },
            {
              id: 2,
              name: lang === 'fa' ? 'بینایی‌سنج نمونه' : 'Sample Optometrist',
              role: 'doctor',
              title: 'optometrist',
            },
          ],
          page: 1,
          pages: 1,
          filter: {},
        }),
    },
    {
      id: 'admin-home-today',
      label: 'cr-11-T157: the admin home with the date and the number in the office',
      render: (r) =>
        r.admin.home({
          chrome: portalChrome(lang, 'admin', {}, portalPaths.admin.home),
          openRequests: [],
          counts: { admin: 1, doctor: 3, assistant: 2, patient: 214 },
          cards,
          inOffice: 2,
          today,
        }),
    },
    {
      id: 'assistant-home-today',
      label: 'cr-11-T157: the assistant home with the date, nobody in the office yet',
      render: (r) =>
        r.staffPortal.home({
          chrome: portalChrome(lang, 'assistant', {}, portalPaths.staff.home),
          cards: homeCards(['visits', 'patients', 'messages', 'hours'], { visits: 8 }),
          nextVisits: [],
          services: { off: [], allOff: false },
          mustChange: null,
          inOffice: 0,
          today,
        }),
    },
  ]
}
