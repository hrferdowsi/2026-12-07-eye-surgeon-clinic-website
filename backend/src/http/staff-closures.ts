// Closed days and times (openapi.yaml /staff/closures/ and /{id}/reopen/; R33, criterion 7).
import {
  closureForm,
  normaliseDigits,
  paths,
  type FieldError,
  type FormBody,
  type FormValues,
} from '@clinic/shared'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { nowSeconds } from '../clock.js'
import { closeSpan, closureList, officeDays, reopen, windowAt } from '../diary/index.js'
import { bodyOf, getRedirect, seeOther, type RouteDeps } from './forms.js'
import { idOf, withId, type StaffKit } from './staff-kit.js'

type IdRequest = FastifyRequest<{ Params: { id: string } }>

/** Rule 7: staff date and time fields may hold Persian or Arabic-Indic digits. */
function withLatinDigits(body: FormBody): FormBody {
  const out: Record<string, string | readonly string[] | undefined> = { ...body }
  for (const key of ['date', 'from', 'to']) {
    const v = body[key]
    if (typeof v === 'string') out[key] = normaliseDigits(v)
    else if (v !== undefined) out[key] = v.map(normaliseDigits)
  }
  return out
}

export function registerStaffClosures(app: FastifyInstance, deps: RouteDeps, kit: StaffKit): void {
  const page = (
    request: FastifyRequest,
    reply: FastifyReply,
    status: number,
    values: FormValues = {},
    errors: FieldError[] = [],
  ) =>
    kit.page(
      reply,
      status,
      deps.renderer.staff.closures({
        chrome: kit.chrome(request),
        items: closureList(deps.db, deps.config, deps.clock),
        officeDays: officeDays(deps.config, deps.clock),
        form: { token: '', values, errors, problem: null },
      }),
    )

  app.get(paths.staff.closures(), async (request, reply) => page(request, reply, 200))

  // R33: closing never cancels; the bookings inside are listed with the closure.
  app.post(paths.staff.closures(), { preHandler: kit.csrf }, async (request, reply) => {
    const today = windowAt(deps.config, nowSeconds(deps.clock)).today
    const form = closureForm(withLatinDigits(bodyOf(request)), today)
    if (!form.ok) return page(request, reply, 422, form.values, form.errors)
    closeSpan(deps.db, deps.clock, form.data, kit.session(request).accountId)
    return seeOther(reply, paths.staff.closures())
  })

  const reopenPath = withId(paths.staff.reopenClosure)
  getRedirect(app, reopenPath, paths.staff.closures())
  app.post(reopenPath, { preHandler: kit.csrf }, async (request: IdRequest, reply) => {
    const id = idOf(request.params.id)
    if (id === null || !reopen(deps.db, id)) return kit.notFound(reply)
    return seeOther(reply, paths.staff.closures())
  })
  kit.onlyMethods(reopenPath, true)
}
