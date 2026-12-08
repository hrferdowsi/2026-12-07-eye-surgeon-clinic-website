// What every staff route shares (openapi.yaml staff paths; rules 3, 4 and 16): the session the
// guard found, the page chrome, the CSRF pre-handler, path parameters and the answers.
import { isTehranDate, type StaffChromeVM, type TehranDate } from '@clinic/shared'
import type { FastifyInstance, FastifyReply, FastifyRequest, HTTPMethods } from 'fastify'
import type { StaffSession } from '../auth/index.js'
import { nowSeconds } from '../clock.js'
import { newRequestCount } from '../db/index.js'
import { ceilingReached, requestCeilingReached } from '../diary/index.js'
import { sendError } from './errors.js'
import { sendHtml, type RouteDeps } from './forms.js'

export interface StaffKit {
  /** Step 4 of every staff POST: the session's CSRF value in the body, else 403. */
  csrf: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>
  /** The session the guard set; every staff route runs behind the guard. */
  session(request: FastifyRequest): StaffSession
  chrome(request: FastifyRequest): StaffChromeVM
  /** A staff document: no-store (app default) and noindex (rule 9). */
  page(reply: FastifyReply, status: number, html: string): Promise<FastifyReply>
  notFound(reply: FastifyReply): Promise<FastifyReply>
  /** Rule 3 for a path with parameters, which the not-found handler cannot match: every method
   *  but GET, HEAD and (when `post`) POST answers 405 with `Allow`. */
  onlyMethods(url: string, post: boolean): void
}

const OTHER_METHODS: readonly HTTPMethods[] = ['DELETE', 'OPTIONS', 'PATCH', 'POST', 'PUT']

export function staffKit(app: FastifyInstance, deps: RouteDeps, csrf: StaffKit['csrf']): StaffKit {
  const session = (request: FastifyRequest): StaffSession => {
    if (request.staff === null) throw new Error('staff route reached without a session')
    return request.staff
  }
  return {
    csrf,
    session,
    chrome: (request) => {
      const s = session(request)
      const now = nowSeconds(deps.clock)
      return {
        username: s.username,
        csrf: s.csrf,
        newRequests: newRequestCount(deps.db),
        bookingsPaused: ceilingReached(deps.db, deps.config, now),
        requestsPaused: requestCeilingReached(deps.db, deps.config, now),
      }
    },
    page: (reply, status, html) => sendHtml(reply, status, html, true),
    notFound: (reply) => sendError(reply, deps.renderer, 'fa', 404),
    onlyMethods: (url, post) => {
      app.route({
        method: OTHER_METHODS.filter((m) => !post || m !== 'POST'),
        url,
        handler: async (_request, reply) => {
          reply.header('allow', post ? 'GET, HEAD, POST' : 'GET, HEAD')
          return sendError(reply, deps.renderer, 'fa', 405)
        },
      })
    },
  }
}

/** A record id in a path: 1 or more, no leading zero, within the safe integers. */
export function idOf(text: string): number | null {
  return /^[1-9]\d{0,14}$/.test(text) ? Number(text) : null
}

/** A Tehran day in a path: Latin digits, a real date (openapi.yaml `date`). */
export function dateOf(text: string): TehranDate | null {
  return isTehranDate(text) ? text : null
}

/** The route pattern of a path builder that takes a record id: `/staff/bookings/:id/cancel/`. */
export function withId(build: (id: number) => string): string {
  return build(0).replace('/0/', '/:id/')
}
