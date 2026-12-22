// The weekly counts (openapi.yaml /staff/week/ and /staff/week/{date}/; R35; ported from
// backend/src/http/staff-week.ts).
import { windowAt } from '@clinic/backend/pure'
import { paths, type TehranDate } from '@clinic/shared/core'
import { staffWeek } from '../diary/index.js'
import { chrome, dateOf, notFound, onlyMethods, page, staffGet } from './staff-kit.js'
import type { Ctx, RouteTable } from './routes.js'

async function week(ctx: Ctx, date: TehranDate): Promise<Response> {
  const counts = await staffWeek(ctx.db, ctx.config, ctx.now, date)
  if (counts === null) return notFound(ctx)
  return page(200, ctx.renderer.staff.week({ chrome: await chrome(ctx), ...counts }))
}

export function registerStaffWeek(routes: RouteTable): void {
  staffGet(routes, paths.staff.week(), 'calendar.view', ({ ctx }) =>
    week(ctx, windowAt(ctx.config, ctx.now).today),
  )

  const weekPath = paths.staff.weekOf(':date')
  staffGet(routes, weekPath, 'calendar.view', async ({ ctx, params }) => {
    const date = dateOf(params.date)
    return date === null ? notFound(ctx) : week(ctx, date)
  })
  onlyMethods(routes, weekPath, false)
}
