// The home of cards of each role (cr-11-T33; openapi.yaml Q9; R98, BA-106, D55). Which cards a
// role has is R98's list; each card names the action its page needs, and a role without that
// action never gets the card (access.ts). web/ owns the icon, words and address of a key.
import { instantAt } from '@clinic/backend/pure'
import type {
  CoreLang,
  HomeCardKey,
  HomeCardVM,
  NameVM,
  PortalAction,
  PortalChromeVM,
  Role,
  StaffHomeVM,
} from '@clinic/shared/core'
import { allows } from '../access.js'
import { doctors, homeCounts, type HomeVisitRow } from '../db/index.js'
import { dayOf, doctorRef } from '../diary/index.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import { actorOf, sessionOf } from './portal-staff.js'
import type { Ctx } from './routes.js'

export const CARD_ACTION: Readonly<Record<HomeCardKey, PortalAction>> = {
  visits: 'calendar.view',
  patients: 'patients.search',
  messages: 'messages.read',
  requests: 'requests.view',
  my_requests: 'requests.raise',
  follow_ups: 'calendar.view',
  hours: 'calendar.hours',
  users: 'admin.users',
  reports: 'admin.figures',
  history: 'admin.audit',
  act: 'admin.act',
  sealed: 'admin.view',
  services: 'calendar.view',
  my_days: 'calendar.view',
  book: 'portal.book',
  records: 'portal.view',
  my_visits: 'portal.view',
  details: 'portal.view',
  people: 'portal.add_person',
}

/** R98, in its order. A patient's messages open their own record, so they need `portal.view`. */
export const HOME_CARDS: Readonly<Record<Role, readonly HomeCardKey[]>> = {
  admin: [
    'visits',
    'patients',
    'messages',
    'requests',
    'follow_ups',
    'hours',
    'users',
    'reports',
    'history',
    'act',
  ],
  doctor: ['visits', 'patients', 'messages', 'follow_ups', 'my_requests', 'my_days'],
  assistant: ['visits', 'patients', 'messages', 'requests', 'follow_ups', 'hours'],
  patient: ['book', 'messages', 'records', 'my_visits', 'details', 'people'],
}

export const actionOfCard = (role: Role, key: HomeCardKey): PortalAction =>
  role === 'patient' && key === 'messages' ? 'portal.view' : CARD_ACTION[key]

/** The role's cards with their counts; those with something waiting come first (R98). */
export function cardsFor(role: Role, counts: Partial<Record<HomeCardKey, number>>): HomeCardVM[] {
  const cards = HOME_CARDS[role]
    .filter((key) => allows(role, actionOfCard(role, key)))
    .map((key) => ({ key, count: counts[key] ?? null }))
  const waiting = (c: HomeCardVM) => (c.count !== null && c.count > 0 ? 0 : 1)
  return cards.sort((a, b) => waiting(a) - waiting(b))
}

/** The counts of a staff home: the sections' own from the chrome, the rest in one batch. */
export async function staffCounts(ctx: Ctx, chrome: PortalChromeVM) {
  const session = sessionOf(ctx)
  const login = actorOf(session)
  const own = session.role === 'doctor' ? login : null
  const day = dayOf(ctx.config, ctx.now)
  const home = await homeCounts(ctx.db, login, own, day, ctx.now)
  const c = chrome.counts
  const counts: Partial<Record<HomeCardKey, number>> = {
    visits: home.visitsToday,
    messages: c?.unread ?? 0,
    requests: (c?.callRequests ?? 0) + (c?.changeRequests ?? 0) + (c?.adminRequests ?? 0),
    my_requests: home.ownRequests,
    follow_ups: c?.followUpsDue ?? 0,
  }
  return { counts, next: home.next }
}

const nameOf = (r: HomeVisitRow): NameVM =>
  r.first_name === ''
    ? { first: r.name, last: '', firstEn: '', lastEn: '' }
    : {
        first: r.first_name,
        last: r.last_name,
        firstEn: r.first_name_en,
        lastEn: r.last_name_en,
      }

/** The doctor's and the assistant's home (`/staff/`). */
export async function staffHomePage(ctx: Ctx, lang: CoreLang): Promise<Response> {
  const session = sessionOf(ctx)
  const chrome = await portalChrome(ctx, session, lang)
  const [{ counts, next }, list] = await Promise.all([staffCounts(ctx, chrome), doctors(ctx.db)])
  const byId = new Map(list.map((d) => [d.id, d]))
  const vm: StaffHomeVM = {
    chrome,
    cards: cardsFor(session.role, counts),
    nextVisits: next.flatMap((r) => {
      const d = byId.get(r.doctor_id)
      return d === undefined
        ? []
        : [
            {
              bookingId: r.id,
              startsAt: instantAt(r.starts_at),
              name: nameOf(r),
              doctor: doctorRef(ctx.config, d, lang),
            },
          ]
    }),
    // The reminder of the online services and of visits to move: cr-11-T111 and T112.
    services: { off: [], allOff: false },
    mustChange: null,
  }
  return portalPage(200, portalRenderer(ctx).staffPortal.home(vm))
}
