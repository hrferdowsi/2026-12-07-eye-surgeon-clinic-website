// What every dynamic route shares: its dependencies, the parsed body, the client subject, fresh
// form tokens and the answer helpers (openapi.yaml rules 3, 9, 11 and 12).
import { randomBytes } from 'node:crypto'
import type { FormBody, FormState, Lang, Renderer, SiteConfig } from '@clinic/shared'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Clock } from '../clock.js'
import type { Db } from '../db/index.js'
import { clientAddress, clientSubject, type TrustedProxy } from '../limits/index.js'
import type { Notify } from '../notify/index.js'

export interface RouteDeps {
  config: SiteConfig
  clock: Clock
  db: Db
  renderer: Renderer
  notify: Notify
  clientHashKey: Buffer
  trustedProxy: TrustedProxy | null
  production: boolean
}

export const LANGS: readonly Lang[] = ['fa', 'en']

/** The parsed form body; an empty body is no fields (rule 5). */
export function bodyOf(request: FastifyRequest): FormBody {
  const body: unknown = request.body
  if (typeof body !== 'object' || body === null) return {}
  const fields: Record<string, string | readonly string[] | undefined> = {}
  for (const [key, value] of Object.entries(body)) {
    if (typeof value === 'string') fields[key] = value
    else if (Array.isArray(value)) fields[key] = value.filter((v) => typeof v === 'string')
  }
  return fields
}

/** Rule 12: 128 random bits, base64url. */
export const freshToken = (): string => randomBytes(16).toString('base64url')

export function emptyForm<P extends string>(token: string): FormState<P> {
  return { token, values: {}, errors: [], problem: null }
}

/** The keyed hash of the client's address (architecture section 7). */
export function clientOf(request: FastifyRequest, deps: RouteDeps): string {
  const address = clientAddress(
    request.socket.remoteAddress ?? '',
    request.headers['x-forwarded-for'],
    deps.trustedProxy,
  )
  return clientSubject(deps.clientHashKey, address)
}

/** A rendered document. `noindex` for patient outcome pages and staff pages (rule 9). */
export async function sendHtml(
  reply: FastifyReply,
  status: number,
  html: string,
  noindex = false,
): Promise<FastifyReply> {
  if (noindex) reply.header('x-robots-tag', 'noindex')
  return reply.code(status).type('text/html; charset=utf-8').send(html)
}

export async function seeOther(reply: FastifyReply, location: string): Promise<FastifyReply> {
  return reply.code(303).header('location', location).send()
}

/** Rule 3: a GET (and HEAD) on a POST-only path answers 303 to the page holding its form. */
export function getRedirect(app: FastifyInstance, path: string, target: string): void {
  app.get(path, async (_request, reply) => seeOther(reply, target))
}

/** R39: a failing notifier never undoes or hides the change; the fault is logged. */
export function tell(request: FastifyRequest, send: () => void): void {
  try {
    send()
  } catch (err) {
    request.log.error({ err }, 'notify failed')
  }
}
