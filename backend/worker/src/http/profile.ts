// The profile page of the signed-in login (cr-11-T34; openapi.yaml /{plang}/portal/profile/ and
// /{plang}/staff/profile/; R99, BA-113), and the facts of a login that the admin's page (act.ts)
// shares. No id is in the address, so no one else's can be asked for; while acting, the session
// presents the acted-as login.
import {
  portalPaths,
  toInstant,
  type CoreLang,
  type ProfileFactsVM,
  type ProfileVM,
} from '@clinic/shared/core'
import { codeOf, profileOf, type LinkedRow, type ProfileRow } from '../db/index.js'
import { accountRenderer, portalChrome, portalPage } from './portal-kit.js'
import { actorOf, LANGS, notFoundIn, sessionOf } from './portal-staff.js'
import type { RouteTable } from './routes.js'
import { onlyMethods } from './staff-kit.js'
import { nameValues } from './person-values.js'

const instant = (seconds: number) => toInstant(new Date(seconds * 1000))

/** A staff login's stored name split, else the joined text split at its last space. */
function staffName(name: string, first: string, last: string): { first: string; last: string } {
  const v = nameValues({
    name,
    first_name: first,
    last_name: last,
    first_name_en: '',
    last_name_en: '',
  })
  return { first: v.first, last: v.last }
}

export function profileFacts(row: ProfileRow, linked: readonly LinkedRow[]): ProfileFactsVM {
  // (bug cr-11-sit3-functional-4) A patient login's name is its own record's; without such a
  // record, the one the login holds.
  const patient = row.role === 'patient' && row.p_id !== null
  const mobile = row.p_mobile
  return {
    id: row.id,
    nameFa: patient
      ? { first: row.p_first ?? '', last: row.p_last ?? '' }
      : staffName(row.name_fa, row.first_fa, row.last_fa),
    nameEn: patient
      ? { first: row.p_first_en ?? '', last: row.p_last_en ?? '' }
      : staffName(row.name_en, row.first_en, row.last_en),
    role: row.role,
    title: row.role === 'doctor' ? row.title : null,
    signIn: row.sign_in,
    email: row.email ?? '',
    phone: mobile === null ? null : { e164: mobile, cc: row.p_mobile_cc ?? codeOf(mobile) ?? '' },
    status: row.status,
    createdAt: instant(row.created_at),
    lastSignInAt: row.last_sign_in_at === null ? null : instant(row.last_sign_in_at),
    linked: linked.map((p) => ({
      id: p.id,
      number: p.number,
      first: p.first_name,
      last: p.last_name,
      firstEn: p.first_name_en,
      lastEn: p.last_name_en,
    })),
  }
}

function register(routes: RouteTable, lang: CoreLang): void {
  for (const path of [portalPaths.portal.profile(lang), portalPaths.staff.profile(lang)]) {
    routes.get(
      path,
      async ({ ctx }) => {
        const session = sessionOf(ctx)
        const [chrome, found] = await Promise.all([
          portalChrome(ctx, session, lang),
          profileOf(ctx.db, actorOf(session)),
        ])
        if (found === null) return notFoundIn(ctx, lang)
        const vm: ProfileVM = { chrome, profile: profileFacts(found.row, found.linked) }
        return portalPage(200, accountRenderer(ctx).profile(vm))
      },
      'own.profile',
    )
    onlyMethods(routes, path, false)
  }
}

export function registerProfile(routes: RouteTable): void {
  for (const lang of LANGS) register(routes, lang)
}
