// The request list and its marks (openapi.yaml /staff/requests/, /page/{n}/, /{id}/{mark}/; R31,
// R32): 50 a page in the contract's order, the promise day computed for the page shown.
import { paths, type StaffRequestsVM } from '@clinic/shared'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { nowSeconds } from '../clock.js'
import {
  REQUESTS_PER_PAGE,
  immediate,
  markRequestCalled,
  markRequestClosed,
  requestById,
  requestCount,
  requestsPage,
} from '../db/index.js'
import { promiseDays, requestRowVM } from '../diary/index.js'
import { seeOther, type RouteDeps } from './forms.js'
import { idOf, withId, type StaffKit } from './staff-kit.js'

type PageRequest = FastifyRequest<{ Params: { n: string } }>
type MarkRequest = FastifyRequest<{ Params: { id: string; mark: string } }>

export function registerStaffRequests(app: FastifyInstance, deps: RouteDeps, kit: StaffKit): void {
  const list = (request: FastifyRequest, reply: FastifyReply, page: number) => {
    const total = requestCount(deps.db)
    const pages = Math.max(1, Math.ceil(total / REQUESTS_PER_PAGE))
    if (page > pages) return kit.notFound(reply)
    const rows = requestsPage(deps.db, page)
    const promise = promiseDays(deps.db, deps.config, rows)
    const vm: StaffRequestsVM = {
      chrome: kit.chrome(request),
      page,
      pages,
      total,
      items: rows.map((r) => requestRowVM(r, promise.get(r.id) ?? null)),
    }
    return kit.page(reply, 200, deps.renderer.staff.requests(vm))
  }

  app.get(paths.staff.requests(), async (request, reply) => list(request, reply, 1))

  const pagePath = paths.staff.requestsPage(0).replace('/0/', '/:n/')
  app.get(pagePath, async (request: PageRequest, reply) => {
    const n = /^[1-9]\d{0,5}$/.test(request.params.n) ? Number(request.params.n) : null
    return n === null ? kit.notFound(reply) : list(request, reply, n)
  })
  kit.onlyMethods(pagePath, false)

  // R32: idempotent; `called` only from `new`, `closed` sets closed_at once.
  const markPath = withId((id) => paths.staff.markRequest(id, 'called')).replace(
    '/called/',
    '/:mark/',
  )
  const markOf = (text: string) => (text === 'called' || text === 'closed' ? text : null)
  app.get(markPath, async (request: MarkRequest, reply) =>
    markOf(request.params.mark) === null
      ? kit.notFound(reply)
      : seeOther(reply, paths.staff.requests()),
  )
  app.post(markPath, { preHandler: kit.csrf }, async (request: MarkRequest, reply) => {
    const id = idOf(request.params.id)
    const mark = markOf(request.params.mark)
    if (id === null || mark === null || requestById(deps.db, id) === undefined) {
      return kit.notFound(reply)
    }
    immediate(deps.db, () => {
      if (mark === 'called') markRequestCalled(deps.db, id)
      else markRequestClosed(deps.db, id, nowSeconds(deps.clock))
    })
    return seeOther(reply, paths.staff.requests())
  })
  kit.onlyMethods(markPath, true)
}
