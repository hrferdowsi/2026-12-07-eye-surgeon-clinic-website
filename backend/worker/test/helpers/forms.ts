// Posting form bodies through the inject shim, reading the view model the stub renderer recorded,
// and reading D1 in a test (backend/test/helpers/forms.ts, with D1's async reads).
import type {
  BookingPageVM,
  CheckVM,
  ErrorVM,
  RequestDoneVM,
  RequestFormVM,
  TicketVM,
} from '@clinic/shared/core'
import type { D1Database } from '../../src/bindings.js'
import type { App, Injected, Rendered } from './worker.js'

export type Body = Readonly<Record<string, string | readonly string[]>>

export function encode(body: Body): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(body)) {
    for (const v of typeof value === 'string' ? [value] : value) params.append(key, v)
  }
  return params.toString()
}

export function post(
  app: App,
  url: string,
  body: Body,
  options: { remoteAddress?: string; headers?: Record<string, string> } = {},
): Promise<Injected> {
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
  // cr-8-T10 to T13
  patient: 'SELECT count(*) AS n FROM patient',
  login: 'SELECT count(*) AS n FROM login',
  link: 'SELECT count(*) AS n FROM login_patient',
  fee_adjustment: 'SELECT count(*) AS n FROM fee_adjustment',
} as const

export async function count(db: D1Database, table: keyof typeof COUNTS): Promise<number> {
  return (await db.prepare(COUNTS[table]).first<{ n: number }>())?.n ?? NaN
}

/** The first row of a test query. */
export function row<T>(db: D1Database, sql: string): Promise<T | null> {
  return db.prepare(sql).first<T>()
}

/** Every row of a test query. */
export async function rows<T>(db: D1Database, sql: string): Promise<T[]> {
  return (await db.prepare(sql).all<T>()).results
}

export async function run(db: D1Database, sql: string): Promise<void> {
  await db.prepare(sql).run()
}
