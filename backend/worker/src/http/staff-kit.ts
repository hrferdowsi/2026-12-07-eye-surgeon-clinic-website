// What every staff route shares (openapi.yaml staff paths; rules 3, 4 and 16; ported from
// backend/src/http/staff-kit.ts): the session the guard found, the page chrome with the one-shot
// notice, step 4 of every staff POST (the CSRF value), path parameters and the answers.
import { isTehranDate, one, type StaffChromeVM, type TehranDate } from '@clinic/shared/core'
import { sameText, type StaffSession } from '../auth/sessions.js'
import { newRequestCount, saveNotice, takeNotice, type Notice } from '../db/index.js'
import { ceilingReached, requestCeilingReached } from '../diary/index.js'
import { errorPage, html, seeOther } from './respond.js'
import type { Ctx, RouteInput, RouteTable } from './routes.js'

export interface StaffInput extends RouteInput {
  /** The session the guard set; every staff route runs behind the guard. */
  session: StaffSession
}

export type StaffHandler = (input: StaffInput) => Promise<Response>

function sessionOf(ctx: Ctx): StaffSession {
  if (ctx.staff === null) throw new Error('staff route reached without a session')
  return ctx.staff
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
    ctx.request.method === 'GET' ? takeNotice(ctx.db, s.id) : Promise.resolve(null),
  ])
  return { username: s.username, csrf: s.csrf, newRequests, bookingsPaused, requestsPaused, done }
}

/** Holds `done` for the session's next staff page, after a successful edit or delete. */
export function done(ctx: Ctx, value: Notice): Promise<void> {
  return saveNotice(ctx.db, sessionOf(ctx).id, value)
}

/** A staff document: no-store and noindex (rule 9). */
export const page = (status: number, document: string): Response => html(status, document, true)

export const notFound = (ctx: Ctx): Response => errorPage(ctx.renderer, 'fa', 404)
export const forbidden = (ctx: Ctx): Response => errorPage(ctx.renderer, 'fa', 403)

export function staffGet(routes: RouteTable, pattern: string, handler: StaffHandler): void {
  routes.get(pattern, (input) => handler({ ...input, session: sessionOf(input.ctx) }))
}

/** A staff POST: step 4, the session's CSRF value in the body, before the handler (else 403). */
export function staffPost(routes: RouteTable, pattern: string, handler: StaffHandler): void {
  routes.post(pattern, async (input) => {
    const session = sessionOf(input.ctx)
    if (!sameText(one(input.body, 'csrf'), session.csrf)) return forbidden(input.ctx)
    return handler({ ...input, session })
  })
}

/** Rule 3: a GET (and HEAD) on a POST-only path answers 303 to the page holding its form. */
export function getRedirect(routes: RouteTable, path: string, target: string): void {
  routes.get(path, () => Promise.resolve(seeOther(target)))
}

/** Rule 3 for a path with parameters: every method but GET, HEAD and (when `post`) POST answers
 *  405 with `Allow`. Registered after the path's own routes. */
export function onlyMethods(routes: RouteTable, pattern: string, post: boolean): void {
  routes.others(pattern, ({ ctx }) =>
    Promise.resolve(
      errorPage(ctx.renderer, 'fa', 405, { allow: post ? 'GET, HEAD, POST' : 'GET, HEAD' }),
    ),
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
