// What every staff route shares (openapi.yaml staff paths; rules 3, 4 and 16; ported from
// backend/src/http/staff-kit.ts): the session the guard found, the page chrome with the one-shot
// notice, path parameters and the answers. (cr-8) Every staff route names its access (access.ts);
// the portal guard in app.ts checks the session, Origin, the CSRF value, the forced password
// change and the access before any handler runs (openapi.yaml P11). (cr-8-T18, P1) Every cr-7
// staff path also exists under /en/; its handlers take the page language, and every redirect
// keeps the prefix.
import {
  isTehranDate,
  type CoreLang,
  type PortalAction,
  type PortalChromeVM,
  type StaffChromeVM,
  type TehranDate,
} from '@clinic/shared/core'
import type { RouteAccess } from '../access.js'
import type { PortalSession } from '../auth/sessions.js'
import { newRequestCount, saveNotice, takeNotice } from '../db/index.js'
import { portalChrome } from './portal-kit.js'
import { errorPage, html, seeOther } from './respond.js'
import type { Ctx, RouteInput, RouteTable } from './routes.js'

export const STAFF_LANGS: readonly CoreLang[] = ['fa', 'en']

/** A cr-7 staff path (`paths.staff.*`, written in Persian) in the page language (P1). */
export const inLang = (lang: CoreLang, path: string): string =>
  lang === 'en' ? `/en${path}` : path

export interface StaffInput extends RouteInput {
  /** The session the guard set; every staff route runs behind the guard. */
  session: PortalSession
}

export type StaffHandler = (input: StaffInput) => Promise<Response>

function sessionOf(ctx: Ctx): PortalSession {
  if (ctx.session === null) throw new Error('staff route reached without a session')
  return ctx.session
}

/** The chrome of a cr-7 staff page: both the cr-7 `StaffChromeVM` and the portal's
 *  `PortalChromeVM` with the page language (cr-8-T18, P1), so the cr-7 renderers draw it today and
 *  the portal chrome (cr-8-T14a) reads `lang` from it. On a GET it takes the session's notice in
 *  the statement that clears it; a HEAD has no body to show it in, and a POST's own page is not
 *  the page after the 303. */
export async function chrome(
  ctx: Ctx,
  lang: CoreLang = 'fa',
): Promise<StaffChromeVM & PortalChromeVM> {
  const s = sessionOf(ctx)
  const [portal, newRequests, corrected] = await Promise.all([
    portalChrome(ctx, s, lang),
    newRequestCount(ctx.db),
    ctx.request.method === 'GET'
      ? takeNotice(ctx.db, s.id, ['corrected'] as const)
      : Promise.resolve(null),
  ])
  const done = corrected ?? (portal.notice === 'deleted' ? 'deleted' : null)
  return { ...portal, username: s.signIn, newRequests, done }
}

/** Holds `done` for the session's next staff page, after a successful edit or delete. */
export function done(ctx: Ctx, value: 'corrected' | 'deleted'): Promise<void> {
  return saveNotice(ctx.db, sessionOf(ctx).id, value)
}

/** A staff document: no-store and noindex (rule 9). */
export const page = (status: number, document: string): Response => html(status, document, true)

export const notFound = (ctx: Ctx, lang: CoreLang = 'fa'): Response =>
  errorPage(ctx.renderer, lang, 404)
export const forbidden = (ctx: Ctx, lang: CoreLang = 'fa'): Response =>
  errorPage(ctx.renderer, lang, 403)

export function staffGet(
  routes: RouteTable,
  pattern: string,
  action: PortalAction,
  handler: StaffHandler,
): void {
  routes.get(pattern, (input) => handler({ ...input, session: sessionOf(input.ctx) }), action)
}

/** A staff POST. The CSRF value (P11 step 4) was checked by the guard before the handler. */
export function staffPost(
  routes: RouteTable,
  pattern: string,
  action: PortalAction,
  handler: StaffHandler,
): void {
  routes.post(pattern, (input) => handler({ ...input, session: sessionOf(input.ctx) }), action)
}

/** Rule 3: a GET (and HEAD) on a POST-only path answers 303 to the page holding its form. It
 *  reads nothing, so any session may have it; the page it names checks its own access. */
export function getRedirect(
  routes: RouteTable,
  path: string,
  target: string,
  access: RouteAccess = 'signed-in',
): void {
  routes.get(path, () => Promise.resolve(seeOther(target)), access)
}

/** Rule 3 for a path with parameters: every method but GET, HEAD and (when `post`) POST answers
 *  405 with `Allow`. Registered after the path's own routes. */
export function onlyMethods(routes: RouteTable, pattern: string, post: boolean): void {
  const lang: CoreLang = pattern.startsWith('/en/') ? 'en' : 'fa'
  routes.others(
    pattern,
    ({ ctx }) =>
      Promise.resolve(
        errorPage(ctx.renderer, lang, 405, { allow: post ? 'GET, HEAD, POST' : 'GET, HEAD' }),
      ),
    'signed-in',
  )
}

/** A record id in a path: 1 or more, no leading zero, within the safe integers. */
export function idOf(text: string | undefined): number | null {
  return text !== undefined && /^[1-9]\d{0,14}$/.test(text) ? Number(text) : null
}

/** A Tehran day in a path: Latin digits, a real date (openapi.yaml `date`). */
export function dateOf(text: string | undefined): TehranDate | null {
  return text !== undefined && isTehranDate(text) ? text : null
}

/** The route pattern of a path builder that takes a record id: `/staff/bookings/:id/cancel/`. */
export function withId(build: (id: number) => string): string {
  return build(0).replace('/0/', '/:id/')
}
