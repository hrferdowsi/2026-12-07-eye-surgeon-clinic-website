// The look-up that suggests (cr-11-T77; openapi.yaml Q15, /{plang}/staff/suggest/patients/; R106,
// BA-123, BA-124, BA-130). The answer is a piece of HTML from web/, never a document. The guard
// has checked the session, Origin, CSRF and `patients.search` before this runs; the place adds
// its own action. Nothing typed goes into a log, an audit line or an address.
import {
  cleanText,
  lengthOf,
  LOOKUP_MAX,
  nameKey,
  normaliseDigits,
  one,
  portalPaths,
  readLookup,
  SUGGEST,
  type CoreLang,
  type FormBody,
  type PatientSuggestionVM,
  type PortalAction,
  type SuggestPlace,
  type SuggestVM,
} from '@clinic/shared/core'
import { allows } from '../access.js'
import { suggestedPatients, suggestLimitStatement, type SuggestRow } from '../db/index.js'
import { actingAdminOf, actorOf, forbiddenIn, LANGS, sessionOf } from './portal-staff.js'
import { portalPage, portalRenderer } from './portal-kit.js'
import type { Ctx, RouteTable } from './routes.js'
import { getRedirect, onlyMethods } from './staff-kit.js'

/** What each place needs beside `patients.search`. */
const PLACES: Readonly<Record<SuggestPlace, PortalAction>> = {
  find: 'patients.search',
  message: 'patients.search',
  visit: 'visits.check_in',
  check_in: 'visits.check_in',
  merge: 'admin.merge',
}
const isPlace = (value: string): value is SuggestPlace => Object.hasOwn(PLACES, value)

/** The 422 (too short, too long, unknown place): an empty piece, no words (Q15). */
const EMPTY = '<div data-suggest="none"></div>'

/** Q15: fewer than 2 letters or 4 digits, or more than 80 characters. */
function wrongLength(q: string): boolean {
  if (lengthOf(q) > LOOKUP_MAX) return true
  const digits = normaliseDigits(q).replace(/[\s\-()[\]+\u200C\u200E\u200F]/g, '')
  if (/^\d*$/.test(digits)) return digits.length < SUGGEST.minDigits
  return !q.includes('@') && lengthOf(nameKey(q)) < SUGGEST.minLetters
}

const suggestion = (r: SuggestRow): PatientSuggestionVM => ({
  id: r.id,
  number: r.number,
  first: r.first_name,
  last: r.last_name,
  firstEn: r.first_name_en,
  lastEn: r.last_name_en,
  birthYear: r.birth_date === null ? null : Number(r.birth_date.slice(0, 4)),
  birth: r.birth_date,
  telEnd: r.tel_end,
  verified: r.verified === 1,
  possibleDuplicate: r.possible_duplicate === 1,
  archived: r.archived === 1,
})

/** What `none` offers (Q15). */
function offerFor(ctx: Ctx, place: SuggestPlace): 'create' | 'continue' | null {
  if (place === 'visit') return 'continue'
  const creating = place === 'find' || place === 'check_in'
  return creating && allows(sessionOf(ctx).role, 'patients.create') ? 'create' : null
}

async function patients(ctx: Ctx, lang: CoreLang, body: FormBody): Promise<Response> {
  const session = sessionOf(ctx)
  const place = one(body, 'place')
  if (!isPlace(place)) return portalPage(422, EMPTY)
  if (!allows(session.role, PLACES[place])) return forbiddenIn(ctx, lang)
  const q = cleanText(one(body, 'q'))
  if (wrongLength(q)) return portalPage(422, EMPTY)

  const piece = (status: number, state: 'results' | 'none' | 'paused', rows: SuggestRow[] = []) => {
    const vm: SuggestVM = {
      kind: 'patients',
      lang,
      place,
      state,
      q,
      items: rows.slice(0, SUGGEST.max).map(suggestion),
      more: rows.length > SUGGEST.max,
      offer: state === 'none' ? offerFor(ctx, place) : null,
    }
    return portalPage(status, portalRenderer(ctx).staffPortal.suggest(vm))
  }

  const query = readLookup(q)
  // Nothing that can match (half an email): D1 is not asked and nothing is counted.
  if (query === null) return piece(200, 'none')
  const except = normaliseDigits(one(body, 'except')).trim()
  const rows = await suggestedPatients(ctx.db, session.loginId, ctx.now, {
    query,
    // Archived records: on the Patients page when asked, and always in a merge.
    archived: place === 'merge' || (place === 'find' && one(body, 'archived') === 'on'),
    except: place === 'merge' ? except : '',
  })
  if (rows === null) {
    await suggestLimitStatement(ctx.db, ctx.now, actorOf(session), actingAdminOf(session)).run()
    return piece(429, 'paused')
  }
  return piece(200, rows.length === 0 ? 'none' : 'results', rows)
}

export function registerSuggest(routes: RouteTable): void {
  for (const lang of LANGS) {
    const path = portalPaths.staff.suggest(lang, 'patients')
    getRedirect(routes, path, portalPaths.staff.find(lang))
    routes.post(path, ({ ctx, body }) => patients(ctx, lang, body), 'patients.search')
    onlyMethods(routes, path, true)
  }
}
