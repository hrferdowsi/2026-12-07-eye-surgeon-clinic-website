// The home of cards of each role (cr-11-T33; openapi.yaml Q9; R98, BA-106, D55). Which cards a
// role has is R98's list; each card names the action its page needs, and a role without that
// action never gets the card (access.ts). web/ owns the icon, words and address of a key.
import { instantAt } from '@clinic/backend/pure'
import {
  tehranDate,
  type CoreLang,
  type HomeCardKey,
  type HomeCardVM,
  type NameVM,
  type PortalAction,
  type PortalChromeVM,
  type Role,
  type StaffHomeVM,
} from '@clinic/shared/core'
import { allows } from '../access.js'
import { doctors, homeCounts, type HomeVisitRow } from '../db/index.js'
import { dayOf, doctorRef, mustChangeFor } from '../diary/index.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import { actorOf, sessionOf } from './portal-staff.js'
import type { Ctx } from './routes.js'
import { homeServices } from './switches.js'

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
    'services',
    'users',
    'reports',
    'history',
    'act',
  ],
  doctor: ['visits', 'patients', 'messages', 'follow_ups', 'my_requests', 'services', 'my_days'],
  assistant: ['visits', 'patients', 'messages', 'requests', 'follow_ups', 'hours', 'services'],
  patient: ['book', 'messages', 'records', 'my_visits', 'details', 'people'],
}

export const actionOfCard = (role: Role, key: HomeCardKey): PortalAction =>
  role === 'patient' && key === 'messages' ? 'portal.view' : CARD_ACTION[key]

/** The role's cards with their counts; those with something waiting come first (R98). The
 *  services card has no count: it waits when something is off (bug cr-11-sit3-mobile-1). */
export function cardsFor(
  role: Role,
  counts: Partial<Record<HomeCardKey, number>>,
  somethingOff = false,
): HomeCardVM[] {
  const cards = HOME_CARDS[role]
    .filter((key) => allows(role, actionOfCard(role, key)))
    .map((key) => ({ key, count: counts[key] ?? null }))
  const waiting = (c: HomeCardVM) =>
    (c.count !== null && c.count > 0) || (c.key === 'services' && somethingOff) ? 0 : 1
  return cards.sort((a, b) => waiting(a) - waiting(b))
}

/** What a staff home holds beside its chrome: the sections' own counts from the chrome, the rest
 *  in one batch. `status` is what the admin's and the others' homes both carry (1.27.6, MK-88). */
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
  const status = {
    services: await homeServices(ctx, chrome.lang, home.switches),
    inOffice: home.inOffice,
    today: tehranDate(instantAt(ctx.now)),
  }
  return { counts, next: home.next, status }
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
  const [{ counts, next, status }, list] = await Promise.all([
    staffCounts(ctx, chrome),
    doctors(ctx.db),
  ])
  const byId = new Map(list.map((d) => [d.id, d]))
  const vm: StaffHomeVM = {
    chrome,
    cards: cardsFor(session.role, counts, status.services.off.length > 0),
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
    ...status,
    // (cr-11-T112, Q22) Null for a doctor.
    mustChange: await mustChangeFor(ctx.db, session.role, ctx.now),
  }
  return portalPage(200, portalRenderer(ctx).staffPortal.home(vm))
}
