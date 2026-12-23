// The weekly counts (openapi.yaml /staff/week/ and /staff/week/{date}/; R35; ported from
// backend/src/http/staff-week.ts).
import { windowAt } from '@clinic/backend/pure'
import { paths, type TehranDate, type CoreLang } from '@clinic/shared/core'
import { staffWeek } from '../diary/index.js'
import {
  chrome,
  dateOf,
  notFound,
  onlyMethods,
  page,
  staffGet,
  inLang,
  STAFF_LANGS,
} from './staff-kit.js'
import type { Ctx, RouteTable } from './routes.js'

async function week(ctx: Ctx, lang: CoreLang, date: TehranDate): Promise<Response> {
  const counts = await staffWeek(ctx.db, ctx.config, ctx.now, date)
  if (counts === null) return notFound(ctx, lang)
  return page(200, ctx.renderer.staff.week({ chrome: await chrome(ctx, lang), ...counts }))
}

function register(routes: RouteTable, lang: CoreLang): void {
  staffGet(routes, inLang(lang, paths.staff.week()), 'calendar.view', ({ ctx }) =>
    week(ctx, lang, windowAt(ctx.config, ctx.now).today),
  )

  const weekPath = inLang(lang, paths.staff.weekOf(':date'))
  staffGet(routes, weekPath, 'calendar.view', async ({ ctx, params }) => {
    const date = dateOf(params.date)
    return date === null ? notFound(ctx, lang) : week(ctx, lang, date)
  })
  onlyMethods(routes, weekPath, false)
}

export function registerStaffWeek(routes: RouteTable): void {
  for (const lang of STAFF_LANGS) register(routes, lang)
}
