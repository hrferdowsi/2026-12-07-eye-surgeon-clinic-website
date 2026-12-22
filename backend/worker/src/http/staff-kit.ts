// What every staff route shares (openapi.yaml staff paths; rules 3, 4 and 16; ported from
// backend/src/http/staff-kit.ts): the session the guard found, the page chrome with the one-shot
// notice, path parameters and the answers. (cr-8) Every staff route names its access (access.ts);
// the portal guard in app.ts checks the session, Origin, the CSRF value, the forced password
// change and the access before any handler runs (openapi.yaml P11).
import {
  isTehranDate,
  type PortalAction,
  type StaffChromeVM,
  type TehranDate,
} from '@clinic/shared/core'
import type { RouteAccess } from '../access.js'
import type { PortalSession } from '../auth/sessions.js'
import { newRequestCount, saveNotice, takeNotice } from '../db/index.js'
import { ceilingReached, requestCeilingReached } from '../diary/index.js'
import { errorPage, html, seeOther } from './respond.js'
import type { Ctx, RouteInput, RouteTable } from './routes.js'

export interface StaffInput extends RouteInput {
  /** The session the guard set; every staff route runs behind the guard. */
  session: PortalSession
}

export type StaffHandler = (input: StaffInput) => Promise<Response>

function sessionOf(ctx: Ctx): PortalSession {
  if (ctx.session === null) throw new Error('staff route reached without a session')
  return ctx.session
}

/** The chrome of a staff page. On a GET it takes the session's notice (`done`) in the same
 *  statement that clears it; a HEAD has no body to show it in, and a POST's own page is not the
 *  page after the 303. */
export async function chrome(ctx: Ctx): Promise<StaffChromeVM> {
  const s = sessionOf(ctx)
  const [newRequests, bookingsPaused, requestsPaused, done] = await Promise.all([
    newRequestCount(ctx.db),
    ceilingReached(ctx.db, ctx.config, ctx.now),
    requestCeilingReached(ctx.db, ctx.config, ctx.now),
    ctx.request.method === 'GET'
      ? takeNotice(ctx.db, s.id, ['corrected', 'deleted'] as const)
      : Promise.resolve(null),
  ])
  return { username: s.signIn, csrf: s.csrf, newRequests, bookingsPaused, requestsPaused, done }
}

/** Holds `done` for the session's next staff page, after a successful edit or delete. */
export function done(ctx: Ctx, value: 'corrected' | 'deleted'): Promise<void> {
  return saveNotice(ctx.db, sessionOf(ctx).id, value)
}

/** A staff document: no-store and noindex (rule 9). */
export const page = (status: number, document: string): Response => html(status, document, true)

export const notFound = (ctx: Ctx): Response => errorPage(ctx.renderer, 'fa', 404)
export const forbidden = (ctx: Ctx): Response => errorPage(ctx.renderer, 'fa', 403)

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
  routes.others(
    pattern,
    ({ ctx }) =>
      Promise.resolve(
        errorPage(ctx.renderer, 'fa', 405, { allow: post ? 'GET, HEAD, POST' : 'GET, HEAD' }),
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
