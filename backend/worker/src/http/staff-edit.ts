// Correct or delete a booking or a request (openapi.yaml /staff/{kind}/{id}/edit/ and /delete/;
// R32a, R37; ported from backend/src/http/staff-edit.ts). An edit never changes the time or the
// reference; a delete removes the record and the patient's details at once, and a deleted booking
// frees its time.
import { bookingRowVM, instantAt, requestRowVM } from '@clinic/backend/pure'
import {
  paths,
  staffEditForm,
  tehranDate,
  type FieldError,
  type FormValues,
  type StaffEditVM,
} from '@clinic/shared/core'
import {
  bookingById,
  deleteBooking,
  deleteRequest,
  editBooking,
  editRequest,
  requestById,
  type BookingRow,
  type RequestRow,
} from '../db/index.js'
import { promiseDays } from '../diary/index.js'
import { seeOther } from './respond.js'
import {
  chrome,
  done,
  idOf,
  notFound,
  onlyMethods,
  page,
  staffGet,
  staffPost,
  withId,
} from './staff-kit.js'
import type { Ctx, RouteTable } from './routes.js'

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

async function find(ctx: Ctx, kind: Kind, idText: string | undefined): Promise<Found | null> {
  const id = idOf(idText)
  if (id === null) return null
  if (kind === 'bookings') {
    const row = await bookingById(ctx.db, id)
    return row ? { kind: 'booking', row } : null
  }
  const row = await requestById(ctx.db, id)
  return row ? { kind: 'request', row } : null
}

async function targetOf(ctx: Ctx, found: Found): Promise<Target> {
  if (found.kind === 'booking') return { kind: 'booking', booking: bookingRowVM(found.row) }
  const promise = (await promiseDays(ctx.db, ctx.config, [found.row])).get(found.row.id) ?? null
  return { kind: 'request', request: requestRowVM(found.row, promise) }
}

/** Where the office goes after a change: the booking's day, or the request list. */
const backTo = (found: Found) =>
  found.kind === 'booking'
    ? paths.staff.day(tehranDate(instantAt(found.row.starts_at)))
    : paths.staff.requests()

async function editPage(
  ctx: Ctx,
  status: number,
  found: Found,
  values: FormValues,
  errors: FieldError[] = [],
): Promise<Response> {
  const [c, target] = await Promise.all([chrome(ctx), targetOf(ctx, found)])
  const vm: StaffEditVM = { chrome: c, target, form: { token: '', values, errors, problem: null } }
  return page(status, ctx.renderer.staff.edit(vm))
}

async function deletePage(ctx: Ctx, found: Found): Promise<Response> {
  const [c, target] = await Promise.all([chrome(ctx), targetOf(ctx, found)])
  return page(
    200,
    ctx.renderer.staff.confirm({
      chrome: c,
      action: 'delete',
      target,
      form: { token: '', values: {}, errors: [], problem: null },
    }),
  )
}

export function registerStaffEdit(routes: RouteTable): void {
  for (const kind of ['bookings', 'requests'] as const) {
    const editPath = withId((id) => paths.staff.edit(kind, id))
    staffGet(routes, editPath, 'visits.check_in', async ({ ctx, params }) => {
      const found = await find(ctx, kind, params.id)
      return found === null ? notFound(ctx) : editPage(ctx, 200, found, valuesOf(found))
    })
    staffPost(routes, editPath, 'visits.check_in', async ({ ctx, params, body }) => {
      const found = await find(ctx, kind, params.id)
      if (found === null) return notFound(ctx)
      const hasEmail = found.kind === 'request' && found.row.email !== null
      const form = staffEditForm(body, found.kind, hasEmail)
      if (!form.ok) return editPage(ctx, 422, found, form.values, form.errors)
      const d = form.data
      if (found.kind === 'request') {
        await editRequest(ctx.db, found.row.id, {
          name: d.name,
          phone: d.phone?.e164 ?? null,
          note: d.note,
        })
      } else {
        await editBooking(ctx.db, found.row.id, {
          name: d.name,
          phone: d.phone?.e164 ?? found.row.phone,
          is_child: d.child?.child === true ? 1 : 0,
          age: d.child?.child === true ? d.child.age : null,
          note: d.note,
        })
      }
      await done(ctx, 'corrected')
      return seeOther(backTo(found))
    })
    onlyMethods(routes, editPath, true)

    const deletePath = withId((id) => paths.staff.remove(kind, id))
    staffGet(routes, deletePath, 'visits.check_in', async ({ ctx, params }) => {
      const found = await find(ctx, kind, params.id)
      return found === null ? notFound(ctx) : deletePage(ctx, found)
    })
    staffPost(routes, deletePath, 'visits.check_in', async ({ ctx, params }) => {
      const found = await find(ctx, kind, params.id)
      if (found === null) return notFound(ctx)
      const gone =
        found.kind === 'booking'
          ? await deleteBooking(ctx.db, found.row.id)
          : await deleteRequest(ctx.db, found.row.id)
      if (!gone) return notFound(ctx)
      await done(ctx, 'deleted')
      return seeOther(backTo(found))
    })
    onlyMethods(routes, deletePath, true)
  }
}
