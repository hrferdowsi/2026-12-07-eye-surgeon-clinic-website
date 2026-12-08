// Posting form bodies through inject, and reading the view model the stub renderer recorded.
import type {
  BookingPageVM,
  CheckVM,
  ErrorVM,
  RequestDoneVM,
  RequestFormVM,
  StaffSignInVM,
  TicketVM,
} from '@clinic/shared'
import type { FastifyInstance, LightMyRequestResponse } from 'fastify'
import type { Db } from '../../src/db/index.js'
import type { Rendered } from './app.js'

export type Body = Readonly<Record<string, string | readonly string[]>>

export function encode(body: Body): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(body)) {
    for (const v of typeof value === 'string' ? [value] : value) params.append(key, v)
  }
  return params.toString()
}

export function post(
  app: FastifyInstance,
  url: string,
  body: Body,
  options: { remoteAddress?: string; headers?: Record<string, string> } = {},
): Promise<LightMyRequestResponse> {
  return app.inject({
    method: 'POST',
    url,
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...options.headers },
    payload: encode(body),
    ...(options.remoteAddress === undefined ? {} : { remoteAddress: options.remoteAddress }),
  })
}

/** The view model each render function of the stub receives. */
interface VmOf {
  booking: BookingPageVM
  ticket: TicketVM
  visitIcs: TicketVM
  requestForm: RequestFormVM
  requestDone: RequestDoneVM
  check: CheckVM
  error: ErrorVM
  'staff.signIn': StaffSignInVM
}

/** The model of the last render named `name`. */
export function lastVm<K extends keyof VmOf>(calls: Rendered[], name: K): VmOf[K] {
  const found = calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  // The stub records what the route passed to this render function, typed by the Renderer.
  return found.vm as VmOf[K]
}

const COUNTS = {
  booking: 'SELECT count(*) AS n FROM booking',
  request: 'SELECT count(*) AS n FROM request',
  attempt: 'SELECT count(*) AS n FROM attempt',
  session: 'SELECT count(*) AS n FROM session',
} as const

export function count(db: Db, table: keyof typeof COUNTS): number {
  return db.prepare<[], { n: number }>(COUNTS[table]).get()?.n ?? NaN
}
