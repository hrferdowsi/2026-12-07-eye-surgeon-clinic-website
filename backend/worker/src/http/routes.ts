// The route table (plan section 1, "Fastify replacement"): method plus path pattern, then the
// handler. No router dependency. Paths are matched on the decoded path (rule 4); `:name` matches
// one path segment. GET routes answer HEAD too (rule 3). (cr-8-T5) Every route may name its
// access (access.ts); every portal route must, and access.test.ts fails for one that does not.
import type {
  Cr11Renderer,
  FormBody,
  PortalRenderer,
  Renderer,
  SiteConfig,
} from '@clinic/shared/core'
import type { RouteAccess } from '../access.js'
import type { PortalSession } from '../auth/sessions.js'
import type { D1Database, Fetcher } from '../bindings.js'
import type { Log } from './log.js'
import type { Notify } from './notify.js'

/** The portal's render functions, (cr-11) the new pages' included, until cr-11-T63 folds them. */
export type PortalPagesRenderer = PortalRenderer &
  Pick<Cr11Renderer, 'account' | 'staffPortal' | 'admin'>

/** The public and cr-7 staff pages, with the cr-11 staff pages beside them (web's renderer). */
export type PageRenderer = Renderer & { staff: Cr11Renderer['staff'] }

/** What a handler gets about its request. */
export interface Ctx {
  request: Request
  db: D1Database
  config: SiteConfig
  renderer: PageRenderer
  /** (cr-8) The portal pages (web's PortalRenderer, cr-8-T6, T7); null only in tests without it. */
  portal: PortalPagesRenderer | null
  notify: Notify
  log: Log
  /** The request's time, UTC seconds (FAKE_NOW outside production). */
  now: number
  /** The keyed hash of the client's address (architecture section 7). */
  client(): Promise<string>
  /** The value `__Host-visit` holds for a ticket (Q6): a keyed hash of its view key. */
  visit(viewKey: string): Promise<string>
  /** The visitor's country as Cloudflare tells it, for `/` only (Q18); null when it does not. */
  country: string | null
  /** env.ASSETS: the built files. */
  assets: Fetcher
  /** The keyed hash of a phone number, for the per-phone limit (R27). */
  phone(e164: string): Promise<string>
  /** The keyed hashes of a user name from this client and from all clients (R30). */
  signInSubjects(user: string): Promise<{ perClient: string; all: string }>
  /** ENVIRONMENT=production: the `__Host-` cookie and `Secure` (standards 11.5). */
  production: boolean
  /** STAFF_PASSWORD_KEY as set; checked where it is used (password.ts). */
  staffKey: string | undefined
  /** The live session the guard found on a portal path; null elsewhere. */
  session: PortalSession | null
}

export interface RouteInput {
  ctx: Ctx
  params: Readonly<Record<string, string>>
  /** The parsed form for POST (rule 5 already checked); empty for GET. */
  body: FormBody
}

export type Handler = (input: RouteInput) => Promise<Response>
export type Method = 'GET' | 'POST'

interface Route {
  /** OTHER: every method but GET, HEAD and (when the path has one) POST (rule 3, 405). */
  method: Method | 'OTHER'
  pattern: string
  match: RegExp
  keys: string[]
  handler: Handler
  access: RouteAccess | undefined
}

export interface Match {
  pattern: string
  params: Record<string, string>
  handler: Handler
  access: RouteAccess | undefined
}

/** A route as access.test.ts lists it. */
export interface RouteEntry {
  method: Route['method']
  pattern: string
  access: RouteAccess | undefined
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export class RouteTable {
  private readonly routes: Route[] = []

  add(method: Route['method'], pattern: string, handler: Handler, access?: RouteAccess): void {
    const keys: string[] = []
    const source = pattern
      .split('/')
      .map((part) => {
        if (!part.startsWith(':')) return escape(part)
        keys.push(part.slice(1))
        return '([^/]+)'
      })
      .join('/')
    this.routes.push({ method, pattern, match: new RegExp(`^${source}$`), keys, handler, access })
  }

  get(pattern: string, handler: Handler, access?: RouteAccess): void {
    this.add('GET', pattern, handler, access)
  }

  post(pattern: string, handler: Handler, access?: RouteAccess): void {
    this.add('POST', pattern, handler, access)
  }

  /** Rule 3 for a path with parameters, which methodsOf cannot see: any method `pattern` does not
   *  have reaches `handler` (a 405 with Allow). */
  others(pattern: string, handler: Handler, access?: RouteAccess): void {
    this.add('OTHER', pattern, handler, access)
  }

  /** Every route, in the order added. */
  list(): RouteEntry[] {
    return this.routes.map((r) => ({ method: r.method, pattern: r.pattern, access: r.access }))
  }

  /** The route for `method` (HEAD as GET) on the decoded `path`, or null. */
  find(method: string, path: string): Match | null {
    const wanted = method === 'HEAD' ? 'GET' : method
    for (const r of this.routes) {
      if (r.method === 'OTHER' ? wanted === 'GET' : r.method !== wanted) continue
      const m = r.match.exec(path)
      if (m === null) continue
      const params: Record<string, string> = {}
      r.keys.forEach((k, i) => {
        params[k] = m[i + 1] ?? ''
      })
      return { pattern: r.pattern, params, handler: r.handler, access: r.access }
    }
    return null
  }

  /** (1.20.0, bug cr-8-functional-p1-02) The methods `path` takes: those of every route that
   *  matches it, with parameters or not; empty when no route does. */
  takes(path: string): Method[] {
    const found = new Set<Method>()
    for (const r of this.routes) {
      if (r.method !== 'OTHER' && r.match.test(path)) found.add(r.method)
    }
    return [...found]
  }

  /** Rule 3 for a path no route of this method serves: as the Node server's `hasRoute`, only
   *  routes written without parameters count. */
  methodsOf(path: string): Method[] {
    return this.routes
      .filter((r) => r.keys.length === 0 && r.pattern === path)
      .flatMap((r) => (r.method === 'OTHER' ? [] : [r.method]))
  }
}
