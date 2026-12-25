// Closed days and times (openapi.yaml /staff/closures/ and /{id}/reopen/; R33, criterion 7;
// ported from backend/src/http/staff-closures.ts).
import { windowAt } from '@clinic/backend/pure'
import {
  closureForm,
  one,
  parseId,
  paths,
  type FieldError,
  type FormValues,
  type CoreLang,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import { doctorById } from '../db/index.js'
import {
  allCalendars,
  closeSpan,
  closureList,
  doctorRef,
  officeDays,
  reopen,
} from '../diary/index.js'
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
  inLang,
  STAFF_LANGS,
} from './staff-kit.js'
import type { Ctx, RouteTable } from './routes.js'

async function closures(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  values: FormValues = {},
  errors: FieldError[] = [],
): Promise<Response> {
  const cals = await allCalendars(ctx.db, ctx.config)
  const refOf = (id: number) => {
    const found = cals.find((cal) => cal.doctorId === id)
    return found === undefined ? null : doctorRef(ctx.config, found.doctor, lang)
  }
  const [c, items] = await Promise.all([
    chrome(ctx, lang),
    closureList(ctx.db, ctx.config, ctx.now, refOf),
  ])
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

function register(routes: RouteTable, lang: CoreLang): void {
  staffGet(routes, inLang(lang, paths.staff.closures()), 'calendar.hours', ({ ctx }) =>
    closures(ctx, lang, 200),
  )

  // R33: closing never cancels; the bookings inside are listed with the closure.
  staffPost(
    routes,
    inLang(lang, paths.staff.closures()),
    'calendar.hours',
    async ({ ctx, body, session }) => {
      const today = windowAt(ctx.config, ctx.now).today
      // Rule 7 digits are read by closureForm itself.
      const form = closureForm(body, today)
      // (cr-8, R68) `doctor`: empty closes the whole office, as before; else one doctor's times.
      const doctorText = one(body, 'doctor')
      const doctorId = doctorText === '' ? null : parseId(doctorText)
      const known = doctorId === null ? null : await doctorById(ctx.db, doctorId)
      const bad = doctorText !== '' && known === null
      if (!form.ok || bad) {
        const errors: FieldError[] = [
          ...(form.ok ? [] : form.errors),
          ...(bad ? [{ field: 'doctor' as const, code: 'invalid' as const }] : []),
        ]
        return closures(ctx, lang, 422, { ...form.values, doctor: doctorText }, errors)
      }
      // (cr-8-sit3-pen-01, P14) The audit line is written in the closure's batch.
      await closeSpan(ctx.db, ctx.now, form.data, session.actingAs ?? session.loginId, doctorId, [
        audit(ctx, 'closure_create', { afterChange: true }),
      ])
      // `back` is an enum, never a path: only `day` changes the answer (no open redirect).
      const back =
        one(body, 'back') === 'day' ? inLang(lang, paths.staff.day(form.data.date)) : null
      return seeOther(back ?? inLang(lang, paths.staff.closures()))
    },
  )

  const reopenPath = withId((id) => inLang(lang, paths.staff.reopenClosure(id)))
  getRedirect(routes, reopenPath, inLang(lang, paths.staff.closures()))
  staffPost(routes, reopenPath, 'calendar.hours', async ({ ctx, params }) => {
    const id = idOf(params.id)
    const line = audit(ctx, 'closure_reopen', { afterChange: true })
    if (id === null || !(await reopen(ctx.db, id, [line]))) return notFound(ctx, lang)
    return seeOther(inLang(lang, paths.staff.closures()))
  })
  onlyMethods(routes, reopenPath, true)
}

export function registerStaffClosures(routes: RouteTable): void {
  for (const lang of STAFF_LANGS) register(routes, lang)
}
