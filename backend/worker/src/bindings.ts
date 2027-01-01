// The Worker's bindings, written by hand (cr-7-T2): the few members of D1 and the static assets
// binding the Worker uses. @cloudflare/workers-types would declare them too, but its globals clash
// with @types/node in the tests (cycle-1 report, "Types"). The shapes follow Cloudflare's D1 API.

export type D1Value = string | number | null

export interface D1Meta {
  /** Rows written by the statement. */
  changes: number
  /** The rowid of the last insert on the connection: read it only when `changes` is 1. */
  last_row_id: number
}

export interface D1Result<T = unknown> {
  results: T[]
  success: boolean
  meta: D1Meta
}

export interface D1PreparedStatement {
  bind(...values: D1Value[]): D1PreparedStatement
  first<T = unknown>(): Promise<T | null>
  all<T = unknown>(): Promise<D1Result<T>>
  run(): Promise<D1Result>
}

export interface D1Database {
  prepare(sql: string): D1PreparedStatement
  /** Runs the statements in order as one transaction: all or none (plan section 1). */
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>
}

/** `env.ASSETS`: Workers static assets for out/public. */
export interface Fetcher {
  fetch(request: Request): Promise<Response>
}

/** Bindings and variables (root wrangler.toml; secrets set by the user; .dev.vars locally). */
export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  /** "production" on the live site; FAKE_NOW and every DEV_ value are refused there. */
  ENVIRONMENT?: string
  /** Base64 of at least 32 bytes: the key of the client and phone subjects (standards 11.1). */
  CLIENT_HASH_KEY?: string
  /** Base64 of at least 32 bytes: the staff password key (standards 13f). */
  STAFF_PASSWORD_KEY?: string
  /** Outside production only: an ISO instant with its offset (standards section 4). */
  FAKE_NOW?: string
  /** Outside production only: the header holding the client address, e.g. x-forwarded-for. */
  DEV_CLIENT_HEADER?: string
  /** Outside production only: the header holding the country, in place of request.cf (Q18). */
  DEV_COUNTRY_HEADER?: string
  LOG_LEVEL?: string
}
