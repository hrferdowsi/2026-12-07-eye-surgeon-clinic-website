// Closed days and times (openapi.yaml /staff/closures/ and /{id}/reopen/; R33, criterion 7;
// ported from backend/src/http/staff-closures.ts).
import { windowAt } from '@clinic/backend/pure'
import { closureForm, one, paths, type FieldError, type FormValues } from '@clinic/shared/core'
import { closeSpan, closureList, officeDays, reopen } from '../diary/index.js'
import { seeOther } from './respond.js'
import {
  chrome,
  getRedirect,
  idOf,
  notFound,
  onlyMethods,
  page,
  staffGet,
  staffPost,
  withId,
} from './staff-kit.js'
import type { Ctx, RouteTable } from './routes.js'

async function closures(
  ctx: Ctx,
  status: number,
  values: FormValues = {},
  errors: FieldError[] = [],
): Promise<Response> {
  const [c, items] = await Promise.all([chrome(ctx), closureList(ctx.db, ctx.config, ctx.now)])
  return page(
    status,
    ctx.renderer.staff.closures({
      chrome: c,
      items,
      officeDays: officeDays(ctx.config, ctx.now),
      form: { token: '', values, errors, problem: null },
    }),
  )
}

export function registerStaffClosures(routes: RouteTable): void {
  staffGet(routes, paths.staff.closures(), 'calendar.hours', ({ ctx }) => closures(ctx, 200))

  // R33: closing never cancels; the bookings inside are listed with the closure.
  staffPost(routes, paths.staff.closures(), 'calendar.hours', async ({ ctx, body, session }) => {
    const today = windowAt(ctx.config, ctx.now).today
    // Rule 7 digits are read by closureForm itself.
    const form = closureForm(body, today)
    if (!form.ok) return closures(ctx, 422, form.values, form.errors)
    await closeSpan(ctx.db, ctx.now, form.data, session.loginId)
    // `back` is an enum, never a path: only `day` changes the answer (no open redirect).
    const back = one(body, 'back') === 'day' ? paths.staff.day(form.data.date) : null
    return seeOther(back ?? paths.staff.closures())
  })

  const reopenPath = withId(paths.staff.reopenClosure)
  getRedirect(routes, reopenPath, paths.staff.closures())
  staffPost(routes, reopenPath, 'calendar.hours', async ({ ctx, params }) => {
    const id = idOf(params.id)
    if (id === null || !(await reopen(ctx.db, id))) return notFound(ctx)
    return seeOther(paths.staff.closures())
  })
  onlyMethods(routes, reopenPath, true)
}
