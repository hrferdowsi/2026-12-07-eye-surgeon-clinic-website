// The request list and its marks (openapi.yaml /staff/requests/, /page/{n}/, /{id}/{mark}/; R31,
// R32; ported from backend/src/http/staff-requests.ts): 50 a page in the contract's order, the
// promise day computed for the page shown.
import { requestRowVM } from '@clinic/backend/pure'
import { paths, type StaffRequestsVM } from '@clinic/shared/core'
import {
  REQUESTS_PER_PAGE,
  markRequestCalled,
  markRequestClosed,
  requestById,
  requestCount,
  requestsPage,
} from '../db/index.js'
import { promiseDays } from '../diary/index.js'
import { seeOther } from './respond.js'
import {
  chrome,
  idOf,
  notFound,
  onlyMethods,
  page,
  staffGet,
  staffPost,
  withId,
} from './staff-kit.js'
import type { Ctx, RouteTable } from './routes.js'

async function list(ctx: Ctx, n: number): Promise<Response> {
  const total = await requestCount(ctx.db)
  const pages = Math.max(1, Math.ceil(total / REQUESTS_PER_PAGE))
  if (n > pages) return notFound(ctx)
  const rows = await requestsPage(ctx.db, n)
  const [c, promise] = await Promise.all([chrome(ctx), promiseDays(ctx.db, ctx.config, rows)])
  const vm: StaffRequestsVM = {
    chrome: c,
    page: n,
    pages,
    total,
    items: rows.map((r) => requestRowVM(r, promise.get(r.id) ?? null)),
  }
  return page(200, ctx.renderer.staff.requests(vm))
}

const markOf = (text: string | undefined) => (text === 'called' || text === 'closed' ? text : null)

/** The request routes. The mark path `/staff/requests/:id/:mark/` matches any two segments, so it
 *  is registered after the request paths with a fixed last segment (edit, delete, book, page). */
export function registerStaffRequests(routes: RouteTable): void {
  staffGet(routes, paths.staff.requests(), 'calendar.view', ({ ctx }) => list(ctx, 1))

  const pagePath = paths.staff.requestsPage(0).replace('/0/', '/:n/')
  staffGet(routes, pagePath, 'calendar.view', async ({ ctx, params }) => {
    const n = /^[1-9]\d{0,5}$/.test(params.n ?? '') ? Number(params.n) : null
    return n === null ? notFound(ctx) : list(ctx, n)
  })
  onlyMethods(routes, pagePath, false)

  // R32: idempotent; `called` only from `new`, `closed` sets closed_at once.
  const markPath = withId((id) => paths.staff.markRequest(id, 'called')).replace(
    '/called/',
    '/:mark/',
  )
  staffGet(routes, markPath, 'visits.check_in', ({ ctx, params }) =>
    Promise.resolve(
      markOf(params.mark) === null ? notFound(ctx) : seeOther(paths.staff.requests()),
    ),
  )
  staffPost(routes, markPath, 'visits.check_in', async ({ ctx, params }) => {
    const id = idOf(params.id)
    const mark = markOf(params.mark)
    if (id === null || mark === null || (await requestById(ctx.db, id)) === null) {
      return notFound(ctx)
    }
    if (mark === 'called') await markRequestCalled(ctx.db, id)
    else await markRequestClosed(ctx.db, id, ctx.now)
    return seeOther(paths.staff.requests())
  })
  onlyMethods(routes, markPath, true)
}
