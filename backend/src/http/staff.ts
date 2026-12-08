// Staff sign-in, sign-out and the guard of every staff path (openapi.yaml staff paths and rule 16;
// R30; criterion 7; standards section 11 items 5 and 6). Deny by default: every path under
// /staff/ except sign-in needs a live session, whether or not a route exists for it.
import { timingSafeEqual } from 'node:crypto'
import { one, paths, type StaffSignInVM } from '@clinic/shared'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import {
  cleanUser,
  endSession,
  sessionOf,
  signIn,
  startSession,
  type StaffSession,
} from '../auth/index.js'
import { clientAddress } from '../limits/index.js'
import { sendError } from './errors.js'
import { bodyOf, getRedirect, seeOther, sendHtml, type RouteDeps } from './forms.js'
import { decodedPathOf } from './paths.js'
import { registerStaffBookings } from './staff-bookings.js'
import { registerStaffClosures } from './staff-closures.js'
import { registerStaffDay } from './staff-day.js'
import { registerStaffEdit } from './staff-edit.js'
import { staffKit } from './staff-kit.js'
import { registerStaffRequests } from './staff-requests.js'
import { registerStaffWeek } from './staff-week.js'

declare module 'fastify' {
  interface FastifyRequest {
    /** The live staff session, set by the guard on staff paths. */
    staff: StaffSession | null
  }
}

/** Item 6: `Origin` names this host, or, without `Origin`, the browser says same-origin. */
export function sameOrigin(request: FastifyRequest): boolean {
  const origin = request.headers.origin
  if (origin === undefined) return request.headers['sec-fetch-site'] === 'same-origin'
  try {
    return new URL(origin).host === request.headers.host
  } catch {
    return false
  }
}

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export function isStaffPath(path: string): boolean {
  return path === '/staff' || path.startsWith('/staff/')
}

export function registerStaff(app: FastifyInstance, deps: RouteDeps): void {
  const cookieName = deps.production ? '__Host-staff' : 'staff'
  const cookie = {
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
    secure: deps.production,
  } as const
  const signInPath = paths.staff.signIn()
  const forbidden = (reply: FastifyReply) => sendError(reply, deps.renderer, 'fa', 403)

  app.decorateRequest('staff', null)

  // Rule 9: every staff answer, redirects and error pages included. Decided on the decoded path,
  // as the router matches it; a path that cannot be decoded is marked too.
  app.addHook('onSend', async (request, reply) => {
    const path = decodedPathOf(request.url)
    if (path === null || isStaffPath(path)) reply.header('x-robots-tag', 'noindex')
  })

  // Rule 16, staff POST steps 1 and 2 (before the body is read): session, then Origin. The router
  // matches the percent-decoded path (`/%73taff/day/` reaches `/staff/day/`), so the guard decides
  // on that; a path that cannot be decoded never passes (criterion 7).
  app.addHook('onRequest', async (request, reply) => {
    if (reply.sent) return
    const path = decodedPathOf(request.url)
    if (path === null) return sendError(reply, deps.renderer, 'fa', 400)
    if (!path.startsWith('/staff/') || path === signInPath) return
    const found = sessionOf(deps.db, deps.clock, request.cookies[cookieName])
    if (found.kind !== 'ok') return seeOther(reply, signInPath)
    request.staff = found.session
    if (request.method === 'POST' && !sameOrigin(request)) return forbidden(reply)
  })

  /** Step 4 of every staff POST: the session's CSRF value in the body. */
  const csrf = async (request: FastifyRequest, reply: FastifyReply) => {
    const session = request.staff
    if (session === null || !sameText(one(bodyOf(request), 'csrf'), session.csrf)) {
      return forbidden(reply)
    }
  }

  const signInPage = (reply: FastifyReply, status: number, vm: StaffSignInVM) =>
    sendHtml(reply, status, deps.renderer.staff.signIn(vm), true)

  app.get(paths.staff.home(), async (_request, reply) => seeOther(reply, paths.staff.today()))

  app.get(signInPath, async (request, reply) => {
    const found = sessionOf(deps.db, deps.clock, request.cookies[cookieName])
    if (found.kind === 'ok') return seeOther(reply, paths.staff.today())
    if (found.kind === 'ended') {
      // Clearing the cookie makes the message show once.
      reply.clearCookie(cookieName, cookie)
      return signInPage(reply, 200, { problem: 'ended', user: '' })
    }
    return signInPage(reply, 200, { problem: null, user: '' })
  })

  app.post(
    signInPath,
    {
      // Sign-in order: Origin (403) before the body is read.
      onRequest: async (request, reply) => {
        if (!sameOrigin(request)) return forbidden(reply)
      },
    },
    async (request, reply) => {
      const body = bodyOf(request)
      const user = cleanUser(one(body, 'user'))
      const result = await signIn(deps.db, deps.config, deps.clock, deps.clientHashKey, {
        user,
        pass: one(body, 'pass'),
        address: clientAddress(
          request.socket.remoteAddress ?? '',
          request.headers['x-forwarded-for'],
          deps.trustedProxy,
        ),
      })
      if (result.kind === 'wrong') return signInPage(reply, 401, { problem: 'wrong', user })
      if (result.kind === 'locked') return signInPage(reply, 429, { problem: 'locked', user })

      // A new session id on every sign-in; an earlier one from this browser ends.
      const earlier = sessionOf(deps.db, deps.clock, request.cookies[cookieName])
      if (earlier.kind === 'ok') endSession(deps.db, earlier.session.id)
      reply.setCookie(cookieName, startSession(deps.db, deps.clock, result.accountId), cookie)
      return seeOther(reply, paths.staff.today())
    },
  )

  const kit = staffKit(app, deps, csrf)
  registerStaffDay(app, deps, kit)
  registerStaffBookings(app, deps, kit)
  registerStaffEdit(app, deps, kit)
  registerStaffRequests(app, deps, kit)
  registerStaffClosures(app, deps, kit)
  registerStaffWeek(app, deps, kit)

  getRedirect(app, paths.staff.signOut(), paths.staff.home())
  app.post(paths.staff.signOut(), { preHandler: csrf }, async (request, reply) => {
    if (request.staff !== null) endSession(deps.db, request.staff.id)
    reply.clearCookie(cookieName, cookie)
    return seeOther(reply, signInPath)
  })
}
