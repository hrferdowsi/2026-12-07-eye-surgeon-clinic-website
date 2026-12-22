// Staff sign-in, sign-out and the guard of every staff path (openapi.yaml staff paths and rule 16;
// R30; criterion 7; standards 11.5, 11.6 and 13f; ported from backend/src/http/staff.ts). Deny by
// default: every path under /staff/ except sign-in needs a live session, whether or not a route
// exists for it. The guard itself runs in app.ts, before the body is read.
import { one, paths, type StaffSignInVM } from '@clinic/shared/core'
import { endSession, sessionOf, startSession, type SessionLookup } from '../auth/sessions.js'
import { cleanUser, signIn } from '../auth/sign-in.js'
import { registerStaffBookings } from './staff-bookings.js'
import { registerStaffClosures } from './staff-closures.js'
import { registerStaffDay } from './staff-day.js'
import { registerStaffEdit } from './staff-edit.js'
import { getRedirect, page, staffPost } from './staff-kit.js'
import { registerStaffRequests } from './staff-requests.js'
import { registerStaffWeek } from './staff-week.js'
import { answer, seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'

export const SIGN_IN = paths.staff.signIn()

/** Rule 9: every staff answer, redirects and error pages included, on the decoded path. */
export function isStaffPath(path: string): boolean {
  return path === '/staff' || path.startsWith('/staff/')
}

/** The paths the guard holds: all of /staff/ but the sign-in form. */
export function isGuarded(path: string): boolean {
  return path.startsWith('/staff/') && path !== SIGN_IN
}

/** Standards 11.6: `Origin` names this host, or, without `Origin`, the browser says same-origin.
 *  The host is the request's own, which on Workers is the Host the browser sent. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (origin === null) return request.headers.get('sec-fetch-site') === 'same-origin'
  try {
    return new URL(origin).host === new URL(request.url).host
  } catch {
    return false
  }
}

/** Standards 11.5: `__Host-staff` and `Secure` in production; `staff` elsewhere, so browser
 *  tests work on http://127.0.0.1. HttpOnly, SameSite=Strict, Path=/, no Domain. */
export const cookieName = (production: boolean): string => (production ? '__Host-staff' : 'staff')

const attributes = (production: boolean) =>
  `Path=/; HttpOnly; ${production ? 'Secure; ' : ''}SameSite=Strict`

function setCookie(production: boolean, token: string): string {
  return `${cookieName(production)}=${token}; ${attributes(production)}`
}

function clearCookie(production: boolean): string {
  return `${cookieName(production)}=; Max-Age=0; ${attributes(production).replace(
    'Path=/; ',
    'Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; ',
  )}`
}

/** The value of the staff cookie the request carries, or null. */
export function cookieOf(request: Request, production: boolean): string | null {
  const name = cookieName(production)
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const at = part.indexOf('=')
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim()
  }
  return null
}

/** The session the request's cookie names (the guard and the sign-in pages). */
export function sessionFor(
  ctx: Pick<Ctx, 'db' | 'now' | 'request' | 'production'>,
): Promise<SessionLookup> {
  return sessionOf(ctx.db, ctx.now, cookieOf(ctx.request, ctx.production))
}

function withCookie(response: Response, cookie: string): Response {
  response.headers.append('set-cookie', cookie)
  return response
}

function signInPage(ctx: Ctx, status: number, vm: StaffSignInVM): Response {
  return page(status, ctx.renderer.staff.signIn(vm))
}

export function registerStaff(routes: RouteTable): void {
  routes.get(paths.staff.home(), () => Promise.resolve(seeOther(paths.staff.today())))

  routes.get(SIGN_IN, async ({ ctx }) => {
    const found = await sessionFor(ctx)
    if (found.kind === 'ok') return seeOther(paths.staff.today())
    if (found.kind === 'ended') {
      // Clearing the cookie makes the message show once.
      const response = signInPage(ctx, 200, { problem: 'ended', user: '' })
      return withCookie(response, clearCookie(ctx.production))
    }
    return signInPage(ctx, 200, { problem: null, user: '' })
  })

  // The Origin check (403) ran in app.ts before the body was read.
  routes.post(SIGN_IN, async ({ ctx, body }) => {
    const user = cleanUser(one(body, 'user'))
    const result = await signIn(ctx.db, ctx.config, ctx.now, ctx.staffKey, {
      user,
      pass: one(body, 'pass'),
      ...(await ctx.signInSubjects(user)),
    })
    if (result.kind === 'no_key') ctx.log.error({}, 'staff key missing')
    if (result.kind === 'wrong' || result.kind === 'no_key') {
      return signInPage(ctx, 401, { problem: 'wrong', user })
    }
    if (result.kind === 'locked') return signInPage(ctx, 429, { problem: 'locked', user })

    // A new session id on every sign-in; an earlier one from this browser ends.
    const earlier = await sessionFor(ctx)
    if (earlier.kind === 'ok') await endSession(ctx.db, earlier.session.id)
    const token = await startSession(ctx.db, ctx.now, result.accountId)
    return withCookie(seeOther(paths.staff.today()), setCookie(ctx.production, token))
  })

  registerStaffDay(routes)
  registerStaffBookings(routes)
  registerStaffEdit(routes)
  registerStaffRequests(routes)
  registerStaffClosures(routes)
  registerStaffWeek(routes)

  getRedirect(routes, paths.staff.signOut(), paths.staff.home())
  staffPost(routes, paths.staff.signOut(), async ({ ctx, session }) => {
    await endSession(ctx.db, session.id)
    return withCookie(answer(303, null, { location: SIGN_IN }), clearCookie(ctx.production))
  })
}
