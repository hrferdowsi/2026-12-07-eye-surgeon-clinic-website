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
  type CoreLang,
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
import { audit } from '../audit.js'
import { nameValues } from './person-values.js'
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
  inLang,
  STAFF_LANGS,
} from './staff-kit.js'
import type { Ctx, RouteTable } from './routes.js'

type Kind = 'bookings' | 'requests'
type Target = StaffEditVM['target']
type Found = { kind: 'booking'; row: BookingRow } | { kind: 'request'; row: RequestRow }

function valuesOf(found: Found): FormValues {
  if (found.kind === 'request') {
    return { ...nameValues(found.row), tel: found.row.phone ?? '', note: found.row.note }
  }
  const b = found.row
  return {
    ...nameValues(b),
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
const backTo = (lang: CoreLang, found: Found) =>
  inLang(
    lang,
    found.kind === 'booking'
      ? paths.staff.day(tehranDate(instantAt(found.row.starts_at)))
      : paths.staff.requests(),
  )

async function editPage(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  found: Found,
  values: FormValues,
  errors: FieldError[] = [],
): Promise<Response> {
  const [c, target] = await Promise.all([chrome(ctx, lang), targetOf(ctx, found)])
  const vm: StaffEditVM = { chrome: c, target, form: { token: '', values, errors, problem: null } }
  return page(status, ctx.renderer.staff.edit(vm))
}

async function deletePage(ctx: Ctx, lang: CoreLang, found: Found, status = 200): Promise<Response> {
  const [c, target] = await Promise.all([chrome(ctx, lang), targetOf(ctx, found)])
  return page(
    status,
    ctx.renderer.staff.confirm({
      chrome: c,
      action: 'delete',
      target,
      // (openapi 1.9.0) The 409 names why: a booking linked to a record is a visit.
      form: { token: '', values: {}, errors: [], problem: status === 409 ? 'linked' : null },
    }),
  )
}

function register(routes: RouteTable, lang: CoreLang): void {
  for (const kind of ['bookings', 'requests'] as const) {
    const editPath = withId((id) => inLang(lang, paths.staff.edit(kind, id)))
    staffGet(routes, editPath, 'visits.check_in', async ({ ctx, params }) => {
      const found = await find(ctx, kind, params.id)
      return found === null ? notFound(ctx, lang) : editPage(ctx, lang, 200, found, valuesOf(found))
    })
    staffPost(routes, editPath, 'visits.check_in', async ({ ctx, params, body }) => {
      const found = await find(ctx, kind, params.id)
      if (found === null) return notFound(ctx, lang)
      const hasEmail = found.kind === 'request' && found.row.email !== null
      const form = staffEditForm(body, found.kind, hasEmail, ctx.config)
      if (!form.ok) return editPage(ctx, lang, 422, found, form.values, form.errors)
      const d = form.data
      if (found.kind === 'request') {
        const written = await editRequest(
          ctx.db,
          found.row.id,
          { name: d.name, person: d.person, phone: d.phone?.e164 ?? null, note: d.note },
          // (1.12.0 P14, change request request-edit-delete-audit) Field names only.
          [audit(ctx, 'request_edit', { fields: ['name', 'phone', 'note'], afterChange: true })],
        )
        if (!written) return notFound(ctx, lang)
      } else {
        const written = await editBooking(
          ctx.db,
          found.row.id,
          {
            name: d.name,
            person: d.person,
            phone: d.phone?.e164 ?? found.row.phone,
            is_child: d.child?.child === true ? 1 : 0,
            age: d.child?.child === true ? d.child.age : null,
            note: d.note,
          },
          // (cr-8-sit3-pen-01, P14) Field names only, never the values.
          [
            audit(ctx, 'booking_edit', {
              patient: { booking: found.row.id },
              fields: ['name', 'phone', 'is_child', 'age', 'note'],
              afterChange: true,
            }),
          ],
        )
        if (!written) return notFound(ctx, lang)
      }
      await done(ctx, 'corrected')
      return seeOther(backTo(lang, found))
    })
    onlyMethods(routes, editPath, true)

    const deletePath = withId((id) => inLang(lang, paths.staff.remove(kind, id)))
    staffGet(routes, deletePath, 'visits.check_in', async ({ ctx, params }) => {
      const found = await find(ctx, kind, params.id)
      return found === null ? notFound(ctx, lang) : deletePage(ctx, lang, found)
    })
    staffPost(routes, deletePath, 'visits.check_in', async ({ ctx, params }) => {
      const found = await find(ctx, kind, params.id)
      if (found === null) return notFound(ctx, lang)
      // (cr-8, R64; openapi "(cr-8) Changes to paths that already exist") A booking linked to a
      // record is a visit: 409 `linked`, the question again, nothing deleted (the delete is also
      // guarded in its own WHERE).
      if (found.kind === 'booking' && found.row.patient_id !== null) {
        return deletePage(ctx, lang, found, 409)
      }
      const gone =
        found.kind === 'booking'
          ? await deleteBooking(ctx.db, found.row.id, [
              audit(ctx, 'booking_delete', { afterChange: true }),
            ])
          : await deleteRequest(ctx.db, found.row.id, [
              audit(ctx, 'request_delete', { afterChange: true }),
            ])
      if (!gone) {
        const now = found.kind === 'booking' ? await bookingById(ctx.db, found.row.id) : null
        if (now !== null && now.patient_id !== null) return deletePage(ctx, lang, found, 409)
        return notFound(ctx, lang)
      }
      await done(ctx, 'deleted')
      return seeOther(backTo(lang, found))
    })
    onlyMethods(routes, deletePath, true)
  }
}

export function registerStaffEdit(routes: RouteTable): void {
  for (const lang of STAFF_LANGS) register(routes, lang)
}
