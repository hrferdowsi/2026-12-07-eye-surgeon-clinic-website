// (cr-11-T128) The list of online services and the staff homes with its reminder, for the galleries and
// the tests: the states of schedule.*.html (#services and its question pages) and portal.*.html. The
// question and what a save changed come from the shared code the server uses (`readSwitches`).
import {
  NOTHING_OFF,
  portalPaths,
  readSwitches,
  SWITCH_ROWS,
  writeWas,
  type AuthorVM,
  type CoreLang,
  type FormBody,
  type HomeCardKey,
  type Lang,
  type StaffSwitchConfirmVM,
  type StaffSwitchesVM,
  type SwitchesOff,
  type SwitchRowVM,
} from '@clinic/shared/core'
import { ADMIN_CARDS, homeCards } from './home.js'
import { portalChrome } from './portal.js'
import type { PortalStaffState } from './staff.js'

type Role = 'assistant' | 'admin' | 'drFerdousi'

const SOME: SwitchesOff = {
  ...NOTHING_OFF,
  'booking.public': ['ar', 'tg'],
  'abroad.public': ['ar', 'tg'],
}
const ALL = Object.fromEntries(SWITCH_ROWS.map((r) => [r.key, r.langs])) as unknown as SwitchesOff

const people = (lang: CoreLang) => {
  const ref = (id: number, name: string, role: 'assistant' | 'admin') => ({
    id,
    name,
    role,
    title: null,
  })
  return lang === 'fa'
    ? { assistant: ref(11, 'منشی نمونه', 'assistant'), admin: ref(12, 'مدیر نمونه', 'admin') }
    : {
        assistant: ref(11, 'Sample Assistant', 'assistant'),
        admin: ref(12, 'Sample Admin', 'admin'),
      }
}

const AT = '2026-12-12T10:40:00Z'

export function rowsOf(lang: CoreLang, off: SwitchesOff): SwitchRowVM[] {
  const { assistant, admin } = people(lang)
  const by = (i: number): AuthorVM => ({ login: assistant, actingAdmin: i === 0 ? null : admin })
  return SWITCH_ROWS.map((r, i) => ({
    row: r.key,
    langs: r.langs.map((l) => ({ lang: l, on: !off[r.key].includes(l) })),
    last: off[r.key].length === 0 ? null : { at: AT, by: by(i) },
  }))
}

export function switchesVM(
  lang: CoreLang,
  off: SwitchesOff,
  extra: Partial<StaffSwitchesVM> = {},
  who: Role = 'assistant',
): StaffSwitchesVM {
  return {
    chrome: portalChrome(lang, who, {}, portalPaths.staff.switches),
    rows: rowsOf(lang, off),
    canChange: who !== 'drFerdousi',
    was: writeWas(off),
    saved: null,
    history: [],
    problem: null,
    ...extra,
  }
}

/** The question the server asks for `body`, from the state `now`. */
export function questionVM(lang: CoreLang, now: SwitchesOff, body: FormBody): StaffSwitchConfirmVM {
  const answer = readSwitches(now, body)
  if (answer.kind !== 'ask') throw new Error(`switches: ${answer.kind}, not a question`)
  const { changes, all, after, change } = answer
  return {
    chrome: portalChrome(lang, 'assistant', {}, portalPaths.staff.switches),
    changes,
    all,
    after,
    change,
  }
}

/** The body of the form with the ticks, opened in the state `was`, with these languages unticked. */
export const ticks = (was: SwitchesOff, off: SwitchesOff): FormBody => ({
  was: writeWas(was),
  ...Object.fromEntries(
    SWITCH_ROWS.map((r) => [r.key, r.langs.filter((l) => !off[r.key].includes(l))] as const).filter(
      ([, on]) => on.length > 0,
    ),
  ),
})

const DOCTOR: readonly HomeCardKey[] = [
  'visits',
  'messages',
  'services',
  'patients',
  'follow_ups',
  'my_days',
  'my_requests',
]
const ASSISTANT: readonly HomeCardKey[] = [
  'visits',
  'requests',
  'messages',
  'services',
  'patients',
  'follow_ups',
  'hours',
]

export function switchesStates(lang: CoreLang): PortalStaffState[] {
  const { assistant, admin } = people(lang)
  const plain: AuthorVM = { login: assistant, actingAdmin: null }
  const acting: AuthorVM = { login: assistant, actingAdmin: admin }
  const arTg: Lang[] = ['ar', 'tg']
  const list = (id: string, label: string, vm: StaffSwitchesVM): PortalStaffState => ({
    id: `services${id}`,
    label: `cr-11-T128, ${label}`,
    render: (r) => r.staffPortal.switches(vm),
  })
  const question = (
    id: string,
    label: string,
    now: SwitchesOff,
    body: FormBody,
  ): PortalStaffState => ({
    id: `services-ask-${id}`,
    label: `cr-11-T128, DS-188: ${label}`,
    render: (r) => r.staffPortal.switchConfirm(questionVM(lang, now, body)),
  })
  const home = (
    id: string,
    who: Role,
    keys: readonly HomeCardKey[],
    off: SwitchesOff,
  ): PortalStaffState => ({
    id: `services-home-${id}`,
    label: `cr-11-T128, DS-189: the home of ${who} with the reminder`,
    render: (r) => {
      const vm = {
        chrome: portalChrome(lang, who, {}, portalPaths.staff.home),
        cards: homeCards(keys, { visits: 6, messages: 1 }),
        services: {
          off: rowsOf(lang, off).filter((x) => x.last !== null),
          allOff: off === ALL,
        },
        nextVisits: [],
        mustChange: null,
      }
      return who === 'admin'
        ? r.admin.home({
            ...vm,
            openRequests: [],
            counts: { admin: 1, doctor: 1, assistant: 1, patient: 9 },
          })
        : r.staffPortal.home(vm)
    },
  })
  return [
    list('', 'DS-186, DS-187: the list, everything on', switchesVM(lang, NOTHING_OFF)),
    list(
      '-saved',
      'DS-189: saved, with the history',
      switchesVM(lang, SOME, {
        chrome: portalChrome(
          lang,
          'assistant',
          { notice: 'switches_saved' },
          portalPaths.staff.switches,
        ),
        saved: [
          { row: 'booking.public', off: arTg, on: [] },
          { row: 'abroad.public', off: arTg, on: [] },
        ],
        history: [
          { row: 'booking.public', off: arTg, on: [], at: AT, by: plain },
          { row: 'abroad.public', off: arTg, on: [], at: AT, by: acting },
          { row: 'call.public', off: [], on: ['fa', 'en'], at: '2026-12-10T14:35:00Z', by: acting },
          { row: 'booking.public', off: ['ar'], on: ['tg'], at: '2026-12-02T06:00:00Z', by: plain },
        ],
      }),
    ),
    list(
      '-off',
      'everything off',
      switchesVM(lang, ALL, {
        saved: SWITCH_ROWS.map((r) => ({ row: r.key, off: [...r.langs], on: [] })),
      }),
    ),
    list(
      '-unchanged',
      'saved with nothing changed',
      switchesVM(lang, SOME, { problem: 'unchanged' }),
    ),
    list('-failed', 'a save that failed', switchesVM(lang, SOME, { problem: 'not_saved' })),
    list('-doctor', 'DS-189: a doctor', switchesVM(lang, SOME, {}, 'drFerdousi')),
    question('some', 'two rows, two languages', NOTHING_OFF, ticks(NOTHING_OFF, SOME)),
    question('all', 'everything', NOTHING_OFF, { all: 'off' }),
    question(
      'one',
      'one row, one language',
      NOTHING_OFF,
      ticks(NOTHING_OFF, { ...NOTHING_OFF, 'call.public': ['en'] }),
    ),
    question(
      'mixed',
      'something comes on in the same save',
      { ...NOTHING_OFF, 'booking.public': ['ar'] },
      ticks(
        { ...NOTHING_OFF, 'booking.public': ['ar'] },
        { ...NOTHING_OFF, 'booking.portal': ['en'] },
      ),
    ),
    home('assistant', 'assistant', ASSISTANT, SOME),
    home('admin', 'admin', [...ADMIN_CARDS, 'services'], ALL),
    home('doctor', 'drFerdousi', DOCTOR, SOME),
    home('on', 'drFerdousi', DOCTOR, NOTHING_OFF),
  ]
}
