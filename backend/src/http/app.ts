// The Fastify application (architecture section 3.3): built files, the rules of openapi.yaml that
// hold on every path (1 to 10 and 15), /healthz, request logging and the fault handler.
// Then the routes: booking, requests, check or cancel, staff.
import { relative, sep } from 'node:path'
import { constants as zlib } from 'node:zlib'
import fastifyCompress from '@fastify/compress'
import fastifyCookie from '@fastify/cookie'
import fastifyFormbody from '@fastify/formbody'
import fastifyStatic from '@fastify/static'
import { LIMITS, type Renderer, type SiteConfig } from '@clinic/shared'
import Fastify, { LogController, type FastifyInstance, type FastifyReply } from 'fastify'
import type { Clock } from '../clock.js'
import { readable, type Db } from '../db/index.js'
import type { LogLevel } from '../env.js'
import type { TrustedProxy } from '../limits/index.js'
import { silentNotify, type Notify } from '../notify/index.js'
import { registerBooking } from './booking.js'
import { registerCheck } from './check.js'
import { sendError, statusOfFault } from './errors.js'
import { contentSecurityPolicy, type ServedManifest } from './manifest.js'
import { builtFileExists, langOf, movedTarget, pathOf, slashTarget } from './paths.js'
import { registerRequests } from './request.js'
import { registerStaff } from './staff.js'

export interface AppDeps {
  config: SiteConfig
  clock: Clock
  db: Db
  renderer: Renderer
  manifest: ServedManifest
  logLevel: LogLevel
  /** Where the JSON log lines go; standard output when absent. */
  logStream?: NodeJS.WritableStream
  /** CLIENT_HASH_KEY (standards section 4). */
  clientHashKey: Buffer
  trustedProxy: TrustedProxy | null
  /** Production: the `__Host-` cookie name and `Secure` (standards section 11 item 5). */
  production: boolean
  /** R39; does nothing when absent. */
  notify?: Notify
}

const IMMUTABLE = 'public, max-age=31536000, immutable'
const FORM_TYPE = /^application\/x-www-form-urlencoded\s*(;|$)/i

export async function createApp(deps: AppDeps): Promise<FastifyInstance> {
  const policy = contentSecurityPolicy(deps.manifest)
  const common = (reply: FastifyReply) => {
    reply.header('content-security-policy', policy)
    reply.header('referrer-policy', 'same-origin')
    reply.header('x-content-type-options', 'nosniff')
    if (!reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store')
  }
  const app = Fastify({
    // A path whose percent-encoding is malformed is refused by the router before any hook runs;
    // it gets the error page and the headers of every response here (rules 8, 15). Its path is
    // unreadable, so it may be a staff path: noindex.
    frameworkErrors: (_error, request, reply) => {
      common(reply)
      reply.header('x-robots-tag', 'noindex')
      void sendError(reply, deps.renderer, langOf(pathOf(request.url)), 400)
    },
    logger: {
      level: deps.logLevel,
      ...(deps.logStream ? { stream: deps.logStream } : {}),
    },
    // Fastify's own request lines hold the raw path and the client address (R37a).
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: LIMITS.bodyBytes,
    trustProxy: false,
  })
  // Rule 8 on every response; rule 9: anything that has not chosen its caching is dynamic.
  app.addHook('onSend', async (request, reply) => {
    common(reply)
    // cr-4: the service worker is a built file at the root; it is not fingerprinted. Set here, after
    // fastify-static, which resets the type from the precompressed copy's name (sw.js.br, sw.js.gz).
    if (
      (reply.statusCode === 200 || reply.statusCode === 304) &&
      pathOf(request.url) === '/sw.js' &&
      (request.method === 'GET' || request.method === 'HEAD')
    ) {
      reply.header('content-type', 'text/javascript; charset=utf-8')
    }
  })

  // R37a: one line per request; the route pattern, never the raw path, query or address.
  app.addHook('onResponse', async (request, reply) => {
    const route = request.routeOptions.url ?? 'not-found'
    const line = {
      method: request.method,
      route,
      status: reply.statusCode,
      ms: Math.round(reply.elapsedTime),
    }
    if (route === '/healthz') request.log.debug(line, 'request')
    else request.log.info(line, 'request')
  })

  // Rule 2.
  app.addHook('onRequest', async (request, reply) => {
    const path = pathOf(request.url)
    const target = movedTarget(path) ?? slashTarget(path)
    if (target !== null) await reply.code(308).header('location', target).send()
  })

  // Rule 5: form bodies only; the size limit is the instance's body limit.
  app.removeAllContentTypeParsers()
  await app.register(fastifyFormbody)
  app.addHook('preValidation', async (request, reply) => {
    if (request.method !== 'POST') return
    if (!FORM_TYPE.test(request.headers['content-type'] ?? '')) {
      await sendError(reply, deps.renderer, langOf(pathOf(request.url)), 415)
    }
  })

  // Rule 10: dynamic answers compressed per request; built files come precompressed.
  await app.register(fastifyCompress, {
    global: true,
    encodings: ['br', 'gzip'],
    brotliOptions: { params: { [zlib.BROTLI_PARAM_QUALITY]: 4 } },
  })

  await app.register(fastifyStatic, {
    root: deps.manifest.publicRoot,
    prefix: '/',
    wildcard: true,
    index: ['index.html'],
    redirect: false,
    preCompressed: true,
    cacheControl: false,
    lastModified: false,
    etag: true,
    setHeaders: (reply, path) => {
      const asset = relative(deps.manifest.publicRoot, path).startsWith(`assets${sep}`)
      reply.header('cache-control', asset ? IMMUTABLE : 'no-cache')
    },
  })

  await app.register(fastifyCookie)

  app.get('/healthz', async (_request, reply: FastifyReply) => {
    const ok = readable(deps.db)
    return reply
      .code(ok ? 200 : 503)
      .type('text/plain; charset=utf-8')
      .send(ok ? 'ok' : 'unavailable')
  })

  // Rules 3 and 4.
  app.setNotFoundHandler(async (request, reply) => {
    const path = pathOf(request.url)
    const lang = langOf(path)
    const readOnly = request.method === 'GET' || request.method === 'HEAD'
    const gettable =
      app.hasRoute({ method: 'GET', url: path }) || builtFileExists(deps.manifest.publicRoot, path)
    if (!readOnly && gettable) {
      const postable = app.hasRoute({ method: 'POST', url: path })
      reply.header('allow', postable ? 'GET, HEAD, POST' : 'GET, HEAD')
      return sendError(reply, deps.renderer, lang, 405)
    }
    return sendError(reply, deps.renderer, lang, 404)
  })

  // Rule 15 and the client errors Fastify raises itself (413, 415, a malformed address).
  app.setErrorHandler(async (error, request, reply) => {
    const status = statusOfFault(error)
    if (status === 500) request.log.error({ err: error }, 'fault')
    else request.log.info({ status }, 'refused')
    return sendError(reply, deps.renderer, langOf(pathOf(request.url)), status)
  })

  const routeDeps = { ...deps, notify: deps.notify ?? silentNotify }
  registerBooking(app, routeDeps)
  registerRequests(app, routeDeps)
  registerCheck(app, routeDeps)
  registerStaff(app, routeDeps)

  return app
}
