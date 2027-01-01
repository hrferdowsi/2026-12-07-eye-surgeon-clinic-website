// The request list and its marks (openapi.yaml /staff/requests/, /page/{n}/, /{id}/{mark}/; R31,
// R32; ported from backend/src/http/staff-requests.ts): 50 a page in the contract's order, the
// promise day computed for the page shown.
import { requestRowVM } from '@clinic/backend/pure'
import { paths, type StaffRequestsVM, type CoreLang } from '@clinic/shared/core'
import {
  REQUESTS_PER_PAGE,
  markRequestCalled,
  markRequestClosed,
  requestById,
  requestCount,
  requestsPage,
} from '../db/index.js'
import { audit } from '../audit.js'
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
  inLang,
  STAFF_LANGS,
} from './staff-kit.js'
import type { Ctx, RouteTable } from './routes.js'

async function list(ctx: Ctx, lang: CoreLang, n: number): Promise<Response> {
  const total = await requestCount(ctx.db)
  const pages = Math.max(1, Math.ceil(total / REQUESTS_PER_PAGE))
  if (n > pages) return notFound(ctx, lang)
  const rows = await requestsPage(ctx.db, n)
  const [c, promise] = await Promise.all([chrome(ctx, lang), promiseDays(ctx.db, ctx.config, rows)])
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
function register(routes: RouteTable, lang: CoreLang): void {
  staffGet(routes, inLang(lang, paths.staff.requests()), 'calendar.view', ({ ctx }) =>
    list(ctx, lang, 1),
  )

  const pagePath = inLang(lang, paths.staff.requestsPage(0)).replace('/0/', '/:n/')
  staffGet(routes, pagePath, 'calendar.view', async ({ ctx, params }) => {
    const n = /^[1-9]\d{0,5}$/.test(params.n ?? '') ? Number(params.n) : null
    return n === null ? notFound(ctx, lang) : list(ctx, lang, n)
  })
  onlyMethods(routes, pagePath, false)

  // R32: idempotent; `called` only from `new`, `closed` sets closed_at once.
  const markPath = withId((id) => inLang(lang, paths.staff.markRequest(id, 'called'))).replace(
    '/called/',
    '/:mark/',
  )
  staffGet(routes, markPath, 'visits.check_in', ({ ctx, params }) =>
    Promise.resolve(
      markOf(params.mark) === null
        ? notFound(ctx, lang)
        : seeOther(inLang(lang, paths.staff.requests())),
    ),
  )
  staffPost(routes, markPath, 'visits.check_in', async ({ ctx, params }) => {
    const id = idOf(params.id)
    const mark = markOf(params.mark)
    if (id === null || mark === null || (await requestById(ctx.db, id)) === null) {
      return notFound(ctx, lang)
    }
    // (cr-8-sit3-pen-01, P14) A mark that changed nothing (a repeat) writes no line.
    const line = [audit(ctx, 'request_mark', { fields: ['status'], afterChange: true })]
    const changed =
      mark === 'called'
        ? await markRequestCalled(ctx.db, id, line)
        : await markRequestClosed(ctx.db, id, ctx.now, line)
    // Nothing changed: a repeat (303, R32), or the request went between the read and the write.
    if (!changed && (await requestById(ctx.db, id)) === null) return notFound(ctx, lang)
    return seeOther(inLang(lang, paths.staff.requests()))
  })
  onlyMethods(routes, markPath, true)
}

export function registerStaffRequests(routes: RouteTable): void {
  for (const lang of STAFF_LANGS) register(routes, lang)
}
