// Correct or delete a booking or a request (openapi.yaml /staff/{kind}/{id}/edit/ and /delete/;
// R32a, R37). An edit never changes the time or the reference; a delete removes the record and the
// patient's details at once, and a deleted booking frees its time.
import {
  paths,
  staffEditForm,
  tehranDate,
  type FieldError,
  type FormValues,
  type StaffConfirmVM,
  type StaffEditVM,
} from '@clinic/shared'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import {
  bookingById,
  deleteBooking,
  deleteRequest,
  editBooking,
  editRequest,
  immediate,
  requestById,
  type BookingRow,
  type RequestRow,
} from '../db/index.js'
import { bookingRowVM, instantAt, promiseDays, requestRowVM } from '../diary/index.js'
import { bodyOf, seeOther, type RouteDeps } from './forms.js'
import { idOf, withId, type StaffKit } from './staff-kit.js'

type IdRequest = FastifyRequest<{ Params: { id: string } }>
type Kind = 'bookings' | 'requests'
type Target = StaffEditVM['target']
type Found = { kind: 'booking'; row: BookingRow } | { kind: 'request'; row: RequestRow }

function valuesOf(found: Found): FormValues {
  if (found.kind === 'request') {
    return { name: found.row.name, tel: found.row.phone ?? '', note: found.row.note }
  }
  const b = found.row
  return {
    name: b.name,
    tel: b.phone,
    child: b.is_child === 1 ? 'yes' : 'no',
    ...(b.age === null ? {} : { age: String(b.age) }),
    note: b.note,
  }
}

export function registerStaffEdit(app: FastifyInstance, deps: RouteDeps, kit: StaffKit): void {
  const find = (kind: Kind, idText: string): Found | null => {
    const id = idOf(idText)
    if (id === null) return null
    if (kind === 'bookings') {
      const row = bookingById(deps.db, id)
      return row ? { kind: 'booking', row } : null
    }
    const row = requestById(deps.db, id)
    return row ? { kind: 'request', row } : null
  }
  const targetOf = (found: Found): Target => {
    if (found.kind === 'booking') return { kind: 'booking', booking: bookingRowVM(found.row) }
    const promise = promiseDays(deps.db, deps.config, [found.row]).get(found.row.id) ?? null
    return { kind: 'request', request: requestRowVM(found.row, promise) }
  }
  /** Where the office goes after a change: the booking's day, or the request list. */
  const backTo = (found: Found) =>
    found.kind === 'booking'
      ? paths.staff.day(tehranDate(instantAt(found.row.starts_at)))
      : paths.staff.requests()

  const editPage = (
    request: FastifyRequest,
    reply: FastifyReply,
    status: number,
    found: Found,
    values: FormValues,
    errors: FieldError[] = [],
  ) => {
    const vm: StaffEditVM = {
      chrome: kit.chrome(request),
      target: targetOf(found),
      form: { token: '', values, errors, problem: null },
    }
    return kit.page(reply, status, deps.renderer.staff.edit(vm))
  }
  const deletePage = (request: FastifyRequest, reply: FastifyReply, found: Found) => {
    const vm: StaffConfirmVM = {
      chrome: kit.chrome(request),
      action: 'delete',
      target: targetOf(found),
      form: { token: '', values: {}, errors: [], problem: null },
    }
    return kit.page(reply, 200, deps.renderer.staff.confirm(vm))
  }

  for (const kind of ['bookings', 'requests'] as const) {
    const editPath = withId((id) => paths.staff.edit(kind, id))
    app.get(editPath, async (request: IdRequest, reply) => {
      const found = find(kind, request.params.id)
      return found === null
        ? kit.notFound(reply)
        : editPage(request, reply, 200, found, valuesOf(found))
    })
    app.post(editPath, { preHandler: kit.csrf }, async (request: IdRequest, reply) => {
      const found = find(kind, request.params.id)
      if (found === null) return kit.notFound(reply)
      const hasEmail = found.kind === 'request' && found.row.email !== null
      const form = staffEditForm(bodyOf(request), found.kind, hasEmail)
      if (!form.ok) return editPage(request, reply, 422, found, form.values, form.errors)
      const d = form.data
      immediate(deps.db, () => {
        if (found.kind === 'request') {
          editRequest(deps.db, found.row.id, {
            name: d.name,
            phone: d.phone?.e164 ?? null,
            note: d.note,
          })
        } else {
          editBooking(deps.db, found.row.id, {
            name: d.name,
            phone: d.phone?.e164 ?? found.row.phone,
            is_child: d.child?.child === true ? 1 : 0,
            age: d.child?.child === true ? d.child.age : null,
            note: d.note,
          })
        }
      })
      kit.done(request, 'corrected')
      return seeOther(reply, backTo(found))
    })
    kit.onlyMethods(editPath, true)

    const deletePath = withId((id) => paths.staff.remove(kind, id))
    app.get(deletePath, async (request: IdRequest, reply) => {
      const found = find(kind, request.params.id)
      return found === null ? kit.notFound(reply) : deletePage(request, reply, found)
    })
    app.post(deletePath, { preHandler: kit.csrf }, async (request: IdRequest, reply) => {
      const found = find(kind, request.params.id)
      if (found === null) return kit.notFound(reply)
      const gone = immediate(deps.db, () =>
        found.kind === 'booking'
          ? deleteBooking(deps.db, found.row.id)
          : deleteRequest(deps.db, found.row.id),
      )
      if (!gone) return kit.notFound(reply)
      kit.done(request, 'deleted')
      return seeOther(reply, backTo(found))
    })
    kit.onlyMethods(deletePath, true)
  }
}
