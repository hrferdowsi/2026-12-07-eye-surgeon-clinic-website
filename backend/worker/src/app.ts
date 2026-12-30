// The Worker's fetch handler (cr-7-T3, cr-7-T4; plan section 1): the host redirect, the rules that
// hold on every path (openapi.yaml 1 to 5, 8, 9 and 15), /healthz on D1, the public dynamic routes,
// the staff guard and routes, and everything else from the built files (env.ASSETS). Ported from
// backend/src/http/app.ts and staff.ts. `scheduled` is the R37 clean-up (cleanup.ts).
// (cr-8-T4, cr-8-T5) One guard holds every portal path (openapi.yaml P2 to P11): the session,
// Origin, the body (65 536 bytes), the CSRF value, the forced password change, the area and the
// access each route names, in that order, before any handler reads data.
// createWorker takes its renderer and clock, so the tests give it a stub renderer and a movable
// clock; only index.ts builds the real renderer.
import { decodedPathOf, langOf, movedTarget, pathOf, slashTarget } from '@clinic/backend/pure'
import { LIMITS, one, portalPaths, type BuildManifest, type SiteConfig } from '@clinic/shared/core'
import {
  allows,
  areaOf,
  hasErrorChrome,
  homeOf,
  inArea,
  isOpenPortalPath,
  isPortalPath,
  passesMustChange,
  splitLang,
} from './access.js'
import type { Env } from './bindings.js'
import { hmacKey, randomBytes, secretBytes } from './bytes.js'
import { sameText, type PortalSession } from './auth/sessions.js'
import { cleanup } from './cleanup.js'
import {
  accountSubject,
  clientAddress,
  clientSubject,
  phoneSubject,
  signInSubject,
  visitMac,
} from './client.js'
import { clockFromEnv, elapsedFrom, nowSeconds, startMs, type Clock } from './clock.js'
import { audit } from './audit.js'
import { actEndStatement, noticeStatement, readable } from './db/index.js'
import { MOVED_ACCOUNT_PATHS, registerAccount } from './http/account.js'
import { readForm } from './http/body.js'
import { registerBooking } from './http/booking.js'
import { registerCheck } from './http/check.js'
import { registerPreferences } from './http/preferences.js'
import { registerRoot } from './http/root.js'
import { consoleSink, errorFields, logger, threshold, type Log, type Sink } from './http/log.js'
import { silentNotify, type Notify } from './http/notify.js'
import { registerRequests } from './http/request.js'
import { registerSignUp } from './http/sign-up.js'
import { registerSwitches } from './http/switches.js'
import {
  answer,
  contentSecurityPolicy,
  errorPage,
  IMMUTABLE,
  seeOther,
  withCommonHeaders,
} from './http/respond.js'
import { portalChrome, sameOrigin, sessionFor } from './http/portal-kit.js'
import {
  RouteTable,
  type Ctx,
  type Match,
  type PortalPagesRenderer,
  type PageRenderer,
} from './http/routes.js'
import { isStaffPath, registerStaff } from './http/staff.js'
import {
  isStatePath,
  portalWithSwitches,
  stateAssets,
  switchMemory,
  withSwitches,
} from './state.js'

export interface WorkerDeps {
  renderer: PageRenderer
  /** (cr-8) The portal pages, web/'s PortalRenderer (cr-8-T6, T7). index.ts passes the built
   *  renderer; without it a portal page is a fault (500), never improvised. */
  portal?: PortalPagesRenderer
  config: SiteConfig
  /** OUT_DIR/manifest.json, for the Content-Security-Policy hashes. */
  manifest: BuildManifest
  /** Tests and the bench move time themselves; otherwise FAKE_NOW or the system clock. */
  clock?: Clock
  /** R39; does nothing when absent. */
  notify?: Notify
  /** Where the log lines go; the Workers console when absent. */
  sink?: Sink
  /** Tests only: routes added beside the real ones. */
  extend?: (routes: RouteTable) => void
}

/** What the Worker uses of the runtime's ExecutionContext. */
export interface Running {
  waitUntil(promise: Promise<unknown>): void
}

export interface Worker {
  /** `running` is the runtime's ExecutionContext. */
  fetch: (request: Request, env: Env, running?: Running) => Promise<Response>
  /** The Cron Trigger (wrangler.toml, 00:00 Tehran): the R37 clean-up in one batch. */
  scheduled: (controller: unknown, env: Env) => Promise<void>
}

/** Rule 3: what answers a method a path does not have. */
function allowOf(methods: readonly string[]): string {
  return methods.includes('POST') ? 'GET, HEAD, POST' : 'GET, HEAD'
}

/** P2: the same for a portal path, which may take POST only. */
const portalAllowOf = (methods: readonly string[]): string =>
  methods.includes('GET') ? allowOf(methods) : methods.join(', ')

/** Rule 9 for a built file: immutable under /assets/, no-cache for the rest. */
function servedFile(response: Response, path: string): Response {
  const out = new Response(response.body, response)
  if (response.status === 200 || response.status === 304) {
    out.headers.set('cache-control', path.startsWith('/assets/') ? IMMUTABLE : 'no-cache')
    // cr-4: the service worker is a built file at the root and is not fingerprinted.
    if (path === '/sw.js') out.headers.set('content-type', 'text/javascript; charset=utf-8')
  }
  return out
}

/** Rule 4: the static assets drop a slash (`/404/` -> `/404`, also `/404.html` -> `/404`) where
 *  rule 2 adds it, so passing such a redirect on never ends: the address names no page. */
function sentBack(response: Response, url: URL): boolean {
  const to = response.headers.get('location')
  if (to === null || response.status < 300 || response.status >= 400) return false
  return slashTarget(new URL(to, url).pathname) !== null
}

export function createWorker(deps: WorkerDeps): Worker {
  const policy = contentSecurityPolicy(deps.manifest)
  const canonical = new URL(deps.config.site.url).origin
  const notify = deps.notify ?? silentNotify
  const sink = deps.sink ?? consoleSink
  const routes = new RouteTable()
  // (cr-11-T110, Q20) The online services as the public pages show them, and the renderers that put
  // them on the pages that only point to a form.
  const memory = switchMemory()
  const pages = withSwitches(deps.renderer, memory.last)
  const portalPagesShown =
    deps.portal === undefined ? null : portalWithSwitches(deps.portal, memory.last)
  routes.get('/healthz', async ({ ctx }) => {
    const ok = await readable(ctx.db)
    return answer(ok ? 200 : 503, ok ? 'ok' : 'unavailable', {
      'content-type': 'text/plain; charset=utf-8',
    })
  })
  registerBooking(routes)
  registerRequests(routes)
  registerCheck(routes)
  registerAccount(routes)
  registerSignUp(routes)
  registerStaff(routes)
  registerSwitches(routes)
  registerPreferences(routes)
  registerRoot(routes, deps.manifest.homes, deps.manifest.publicDir)
  deps.extend?.(routes)

  // Outside production without CLIENT_HASH_KEY, one random key for this isolate (as the Node
  // server does for its process). Made at the first request: Workers allow no random values at
  // module scope.
  let devKey: Promise<CryptoKey> | null = null
  const keys = new Map<string, Promise<CryptoKey>>()
  const clientKey = (env: Env, production: boolean): Promise<CryptoKey> => {
    const raw = env.CLIENT_HASH_KEY ?? ''
    const bytes = secretBytes(raw)
    if (bytes === null) {
      if (production) throw new Error('CLIENT_HASH_KEY: required in production, base64 of 32 bytes')
      devKey ??= hmacKey(randomBytes(32))
      return devKey
    }
    let key = keys.get(raw)
    if (key === undefined) {
      key = hmacKey(bytes)
      keys.set(raw, key)
    }
    return key
  }

  let requests = 0

  /** Rules 1 to 5 and the routes; the caller adds the rule 8 headers and logs the line. */
  async function dispatch(
    request: Request,
    env: Env,
    log: Log,
    production: boolean,
    clock: Clock,
    seen: { session: PortalSession | null; now: number },
    running: Running | undefined,
  ): Promise<{ response: Response; route: string }> {
    const url = new URL(request.url)
    const path = pathOf(url.pathname)
    const lang = langOf(path)
    // Production: one address, https://drferdousi.com (plan section 1); the query is dropped (rule 1).
    if (production && url.origin !== canonical) {
      return { response: answer(301, null, { location: `${canonical}${path}` }), route: 'host' }
    }
    // Rule 4: a path whose percent-encoding is malformed; it may be a staff path, so noindex.
    const decoded = decodedPathOf(path)
    // (cr-11-T110, Q20) The files of the other states answer 404 from outside, every method, before
    // any redirect.
    if (isStatePath(decoded ?? path)) {
      return { response: errorPage(pages, lang, 404), route: 'not-found' }
    }
    if (decoded === null) {
      const response = errorPage(pages, lang, 400, { 'x-robots-tag': 'noindex' })
      return { response, route: 'not-found' }
    }
    const method = request.method
    const match: Match | null = routes.find(method, decoded)
    const route = match?.pattern ?? 'not-found'
    // (cr-11-T110) A public page, built or drawn, shows the state of the online services: read here,
    // before anything is drawn. Files, /healthz and the signed-in portal do not ask.
    const publicPage =
      (match !== null || decoded.endsWith('/')) &&
      !decoded.startsWith('/assets/') &&
      route !== '/healthz' &&
      (!isPortalPath(decoded) || isOpenPortalPath(decoded))
    if (publicPage) {
      await memory.read(
        env.DB,
        clock.now(),
        (err) => {
          log.error({ err: errorFields(err) }, 'switches.unreadable')
        },
        running &&
          ((read) => {
            running.waitUntil(read)
          }),
      )
    }
    // Rule 2.
    const target = movedTarget(path) ?? slashTarget(path)
    if (target !== null) return { response: answer(308, null, { location: target }), route }

    // cr-7's staff sign-in and sign-out moved (308 keeps the method and the body).
    const moved = MOVED_ACCOUNT_PATHS.get(decoded)
    if (moved !== undefined) return { response: answer(308, null, { location: moved }), route }

    const now = nowSeconds(clock)
    const portal = isPortalPath(decoded)
    const { lang: plang } = splitLang(decoded)
    const reading = method === 'GET' || method === 'HEAD'
    // P2 (1.20.0, bug cr-8-functional-p1-02): a method a portal path does not take is 405 before
    // the session, the role or the CSRF value is looked at.
    if (portal && !reading) {
      const takes = routes.takes(decoded)
      if (takes.length > 0 && !(takes as readonly string[]).includes(method)) {
        const allow = portalAllowOf(takes)
        return { response: errorPage(pages, plang, 405, { allow }), route }
      }
    }
    // P6, P11 step 1: every portal path but sign-in and sign-up needs a live session, whether or
    // not a route exists for it; else 303 to sign-in (the keep-alive answers 401, empty).
    let session: PortalSession | null = null
    if (portal && !isOpenPortalPath(decoded)) {
      const found = await sessionFor({ db: env.DB, now, request, production })
      if (found.kind !== 'ok') {
        if (method === 'POST' && decoded === portalPaths.sessionKeep()) {
          return { response: answer(401, null), route }
        }
        return { response: seeOther(portalPaths.signIn(plang)), route }
      }
      session = found.session
      seen.session = session
      seen.now = now
      // P13: acting ends 30 minutes after it started, checked on every request; the next page is
      // the admin's home with notice `act_ended`. Ending it is audited.
      if (found.endedAct !== null) {
        await env.DB.batch([
          actEndStatement(env.DB, session.id),
          audit({ db: env.DB, now, session }, 'act_end', {
            login: found.endedAct,
            afterChange: true,
          }),
          noticeStatement(env.DB, session.id, 'act_ended'),
        ])
        return { response: seeOther(portalPaths.admin.home(plang)), route }
      }
    }
    // P10, P11 step 2: Origin on every portal POST (sign-in and sign-up: when the route exists).
    const originChecked = session !== null || (portal && match !== null)
    if (method === 'POST' && originChecked && !sameOrigin(request)) {
      return { response: errorPage(pages, plang, 403), route }
    }

    // P11 step 3: content type and size; the portal's limit is 65 536 bytes (P3).
    let body = {}
    if (method === 'POST' && (match !== null || session !== null)) {
      const read = await readForm(request, portal ? LIMITS.portalBodyBytes : LIMITS.bodyBytes)
      if (read.kind === 'refused') {
        log.info({ status: read.status }, 'refused')
        return { response: errorPage(pages, lang, read.status), route }
      }
      body = read.body
    }

    if (session !== null) {
      // P11 step 4: the session's CSRF value.
      if (method === 'POST' && !sameText(one(body, 'csrf'), session.csrf)) {
        return { response: errorPage(pages, plang, 403), route }
      }
      // P7, step 5: a one-time password was used; only the password page and sign-out remain.
      if (session.mustChange && !passesMustChange(decoded)) {
        return { response: seeOther(portalPaths.password(plang)), route }
      }
      // P8, step 6: the area, then the action the route names (deny by default). A GET goes home.
      const access = match?.access
      // P13: while acting, every /staff/admin/ path is refused with 403, GET included (the
      // acted-as user is never an admin).
      if (session.actingAs !== null && areaOf(decoded) === 'admin') {
        return { response: errorPage(pages, plang, 403), route }
      }
      const area = inArea(session.role, areaOf(decoded))
      if (!area || (match !== null && !allows(session.role, access))) {
        const response = reading
          ? seeOther(homeOf(session.role, plang))
          : errorPage(pages, plang, 403)
        return { response, route }
      }
    }

    if (match === null) {
      if (reading) {
        const files = isPortalPath(decoded) ? env.ASSETS : stateAssets(env.ASSETS, memory.last())
        const served = await files.fetch(request)
        if (served.status === 404 || sentBack(served, url)) {
          return { response: errorPage(pages, lang, 404), route: 'not-found' }
        }
        return { response: servedFile(served, decoded), route: '/*' }
      }
      // Rules 3 and 4: another method on a path that GET answers is 405, else 404.
      const methods = routes.methodsOf(decoded)
      const head = await env.ASSETS.fetch(new Request(url, { method: 'HEAD' }))
      if (methods.includes('GET') || (head.status < 400 && !sentBack(head, url))) {
        const response = errorPage(pages, lang, 405, { allow: allowOf(methods) })
        return { response, route: 'not-found' }
      }
      return { response: errorPage(pages, lang, 404), route: 'not-found' }
    }

    const devHeader = env.DEV_CLIENT_HEADER?.trim().toLowerCase() ?? ''
    const countryHeader = env.DEV_COUNTRY_HEADER?.trim().toLowerCase() ?? ''
    const cf = (request as { cf?: { country?: unknown } }).cf
    const ctx: Ctx = {
      request,
      db: env.DB,
      config: deps.config,
      renderer: pages,
      notify,
      log,
      now,
      production,
      staffKey: env.STAFF_PASSWORD_KEY,
      portal: portalPagesShown,
      session,
      client: async () =>
        clientSubject(
          await clientKey(env, production),
          clientAddress(request.headers, devHeader === '' ? null : devHeader),
        ),
      visit: async (viewKey) => visitMac(await clientKey(env, production), viewKey),
      country:
        countryHeader !== ''
          ? (request.headers.get(countryHeader)?.trim().toUpperCase() ?? null)
          : typeof cf?.country === 'string'
            ? cf.country
            : null,
      assets: stateAssets(env.ASSETS, memory.last()),
      phone: async (e164) => phoneSubject(await clientKey(env, production), e164),
      signInSubjects: async (user) => {
        const key = await clientKey(env, production)
        const address = clientAddress(request.headers, devHeader === '' ? null : devHeader)
        const [perClient, all] = await Promise.all([
          signInSubject(key, user, address),
          accountSubject(key, user),
        ])
        return { perClient, all }
      },
    }
    return { response: await match.handler({ ctx, params: match.params, body }), route }
  }

  return {
    async fetch(request, env, running) {
      const started = startMs()
      requests += 1
      const log = logger(sink, threshold(env.LOG_LEVEL), `req-${String(requests)}`)
      const production = env.ENVIRONMENT === 'production'
      let route = 'not-found'
      let response: Response
      try {
        // FAKE_NOW and every DEV_ value are refused in production (standards 13f, Q18).
        for (const name of ['FAKE_NOW', 'DEV_CLIENT_HEADER', 'DEV_COUNTRY_HEADER'] as const) {
          if (production && (env[name] ?? '').trim() !== '') {
            throw new Error(`${name}: refused in production`)
          }
        }
        const clock = deps.clock ?? clockFromEnv(env.FAKE_NOW, production)
        const seen: { session: PortalSession | null; now: number } = { session: null, now: 0 }
        ;({ response, route } = await dispatch(request, env, log, production, clock, seen, running))
        // (cr-8-sit4-accessibility-1, DS-59, R58; contract 1.13.0) A 403 or 404 answered to a
        // signed-in session on a staff, portal or password path keeps the portal chrome, acting
        // banner included. Every such answer is the error page, so it is drawn again with chrome.
        const status = response.status
        const decodedPath = decodedPathOf(pathOf(new URL(request.url).pathname))
        if (
          seen.session !== null &&
          (status === 403 || status === 404) &&
          decodedPath !== null &&
          hasErrorChrome(decodedPath)
        ) {
          const { lang: chromeLang } = splitLang(decodedPath)
          const chrome = await portalChrome(
            { request, db: env.DB, config: deps.config, now: seen.now },
            seen.session,
            chromeLang,
          )
          response = errorPage(pages, chromeLang, status, {}, chrome)
        }
      } catch (err) {
        // Rule 15: the error page; the fault is logged, never sent.
        log.error({ err: errorFields(err) }, 'fault')
        response = errorPage(pages, langOf(pathOf(new URL(request.url).pathname)), 500)
      }
      response = withCommonHeaders(response, policy, production)
      // Rule 9 and P2: every staff and portal answer, redirects and error pages included, by the
      // decoded path, is noindex; a portal answer is also no-store.
      const decoded = decodedPathOf(pathOf(new URL(request.url).pathname))
      if (decoded === null || isStaffPath(decoded) || isPortalPath(decoded)) {
        response.headers.set('x-robots-tag', 'noindex')
      }
      if (decoded !== null && isPortalPath(decoded))
        response.headers.set('cache-control', 'no-store')
      // Rule 3: HEAD has the headers of GET and no body.
      if (request.method === 'HEAD') response = new Response(null, response)
      const line = {
        method: request.method,
        route,
        status: response.status,
        ms: elapsedFrom(started),
      }
      if (route === '/healthz') log.debug(line, 'request')
      else log.info(line, 'request')
      return response
    },
    async scheduled(_controller, env) {
      const log = logger(sink, threshold(env.LOG_LEVEL), 'cron')
      try {
        const clock = deps.clock ?? clockFromEnv(env.FAKE_NOW, env.ENVIRONMENT === 'production')
        const counts = await cleanup(env.DB, deps.config, nowSeconds(clock))
        // R37a: counts only, never a row's content.
        log.info({ ...counts }, 'cleanup')
      } catch (err) {
        log.error({ err: errorFields(err) }, 'cleanup failed')
        throw err
      }
    },
  }
}
