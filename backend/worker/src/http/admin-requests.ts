// Requests to the admin and patients' change requests decided (cr-8-T33; R81 to R83; BA-74,
// BA-75; DS-78, DS-79; openapi.yaml /{plang}/staff/admin-requests/, .../filter/,
// .../{rid}/decide/, /{plang}/staff/change-requests/; P9, P13, P14, P15). The guard has checked
// the session, Origin, CSRF and the route's action: every staff role lists its own requests and
// raises one (a doctor only `general`, else 403); the admin lists every request with a filter;
// the admin and the assistant decide a patient's change request, only the admin any other kind
// (403). Each write is one batch with its audit line, naming both logins while acting (P13).
import {
  adminRequestForm,
  decideForm,
  nameKey,
  one,
  portalPaths,
  type CoreLang,
  type FieldError,
  type FormValues,
  type StaffAdminRequestsVM,
  parseId,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import { anyDeleted } from '../db/live.js'
import { emailChangedStatements, ownLogin } from '../records/email.js'
import { codeOf, patientById, patientIdByNumber, type AdminRequestRow } from '../db/index.js'
import {
  changeRowsOf,
  decideStatements,
  filterOf,
  isEraseRequest,
  losesLastContact,
  raiseStatements,
  requestById,
  requestsFor,
  stillMatches,
  type Apply,
  type RequestFilter,
  type RequestWriter,
} from '../office/requests.js'
import { requestVMs } from './admin.js'
import { rowVM } from '../records/index.js'
import { isLive } from './patients.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import { COLUMN_OF } from './portal-pages.js'
import {
  actingAdminOf,
  actorOf,
  forbiddenIn,
  LANGS,
  noticeFor,
  notFoundIn,
  sessionOf,
} from './portal-staff.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { getRedirect, idOf, onlyMethods } from './staff-kit.js'

const NO_FILTER: RequestFilter = { kind: '', status: '', raisedBy: '' }

interface PageForm {
  values?: FormValues
  errors?: FieldError[]
  problem?: StaffAdminRequestsVM['form']['problem']
}

const writerOf = (ctx: Ctx): RequestWriter => {
  const s = sessionOf(ctx)
  return { author: actorOf(s), actingAdmin: actingAdminOf(s), at: ctx.now }
}

/** "Requests to the admin": the admin's filtered list of every request, or the session's own. */
async function listPage(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  filter: RequestFilter = NO_FILTER,
  form: PageForm = {},
): Promise<Response> {
  const session = sessionOf(ctx)
  const admin = session.role === 'admin'
  const rows = await requestsFor(ctx.db, admin ? { filter } : { own: actorOf(session) })
  // (1.20.0, bug cr-8-audience-1-p2-2) A refused raise form says whom it is about.
  const named = parseId(String(form.values?.patient ?? ''))
  const [chrome, items, subject] = await Promise.all([
    portalChrome(ctx, session, lang),
    requestVMs(ctx, lang, rows, () => admin),
    named === null ? null : patientById(ctx.db, named),
  ])
  return portalPage(
    status,
    portalRenderer(ctx).staffPortal.adminRequests({
      chrome,
      items,
      subject: isLive(subject) ? rowVM(subject) : null,
      filter: { kind: filter.kind, status: filter.status, raisedBy: filter.raisedBy },
      form: {
        token: '',
        values: form.values ?? {},
        errors: form.errors ?? [],
        problem: form.problem ?? null,
      },
    }),
  )
}

/** "Patients' change requests": the open ones, old and new side by side (DS-78). */
async function changesPage(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  form: PageForm = {},
): Promise<Response> {
  const session = sessionOf(ctx)
  const rows = await requestsFor(ctx.db, { changes: true })
  const [chrome, items] = await Promise.all([
    portalChrome(ctx, session, lang),
    requestVMs(ctx, lang, rows, () => true),
  ])
  return portalPage(
    status,
    portalRenderer(ctx).staffPortal.changeRequests({
      chrome,
      items,
      filter: { ...NO_FILTER, kind: 'detail_change', status: 'open' },
      form: {
        token: '',
        values: form.values ?? {},
        errors: form.errors ?? [],
        problem: form.problem ?? null,
      },
    }),
  )
}

/** The page a decision on `r` came from, again. */
const pageOf = (ctx: Ctx, lang: CoreLang, r: AdminRequestRow, status: number, form: PageForm) =>
  r.kind === 'detail_change'
    ? changesPage(ctx, lang, status, form)
    : listPage(ctx, lang, status, NO_FILTER, form)

/** R82: the change to apply, from the request's rows and the record as it is. */
function applyOf(
  r: AdminRequestRow,
  p: NonNullable<Awaited<ReturnType<typeof patientById>>>,
): Apply {
  const changes = changeRowsOf(r.proposed).flatMap((row) => {
    const column = (COLUMN_OF as Record<string, keyof typeof p | undefined>)[row.field]
    return column === undefined ? [] : [{ column, old: row.old, new: row.new }]
  })
  const newOf = (column: keyof typeof p, now: string) =>
    changes.find((c) => c.column === column)?.new ?? now
  const changed = (...columns: (keyof typeof p)[]) =>
    changes.some((c) => columns.includes(c.column))
  // What follows from the changed columns, written in the same statement.
  const derived: Apply['derived'] = []
  if (changed('first_name', 'last_name')) {
    const key = nameKey(`${newOf('first_name', p.first_name)}${newOf('last_name', p.last_name)}`)
    derived.push({ column: 'name_key', value: key })
  }
  if (changed('first_name_en', 'last_name_en')) {
    const key = nameKey(
      `${newOf('first_name_en', p.first_name_en)}${newOf('last_name_en', p.last_name_en)}`,
    )
    derived.push({ column: 'name_key_en', value: key })
  }
  if (changed('em_first', 'em_last')) {
    const joined = `${newOf('em_first', p.em_first)} ${newOf('em_last', p.em_last)}`.trim()
    derived.push({ column: 'em_name', value: joined }, { column: 'name_check', value: 0 })
  } else if (changed('em_name')) {
    // Asked by a page from before cr-11: the old split no longer says the name.
    derived.push({ column: 'em_first', value: '' }, { column: 'em_last', value: '' })
  }
  for (const [column, code] of [
    ['mobile', 'mobile_cc'],
    ['landline', 'landline_cc'],
    ['em_tel', 'em_tel_cc'],
  ] as const) {
    if (!changed(column)) continue
    const number = newOf(column, '')
    derived.push({ column: code, value: codeOf(number === '' ? null : number) })
  }
  return { patient: p.id, changes, derived }
}

function register(routes: RouteTable, lang: CoreLang): void {
  const list = portalPaths.staff.adminRequests(lang)
  routes.get(list, ({ ctx }) => listPage(ctx, lang, 200), 'requests.view')

  // R81: raise. A doctor raises only a general request (403 otherwise).
  routes.post(
    list,
    async ({ ctx, body }) => {
      const session = sessionOf(ctx)
      const form = adminRequestForm(body)
      if (form.ok && session.role === 'doctor' && form.data.kind !== 'general') {
        return forbiddenIn(ctx, lang)
      }
      // (1.18.0, cr-8-T43) A 422 is the requests page with the raise form open: every field as
      // sent (kind, patient, other_patient, reason) and the errors.
      const values: FormValues = { ...form.values }
      for (const key of ['kind', 'patient', 'other_patient', 'reason'] as const) {
        const sent = one(body, key).trim()
        if (values[key] === undefined && sent !== '') values[key] = sent
      }
      // (cr-11-T45, R103) The mark counts with kind `delete` only: the tick stands on the form
      // whatever the kind.
      const marked = one(body, 'erase') === 'on'
      if (marked) values.erase = 'on'
      if (!form.ok) return listPage(ctx, lang, 422, NO_FILTER, { values, errors: form.errors })
      const d = form.data
      const erase = marked && d.kind === 'delete'
      let patient: number | null = null
      let other: number | null = null
      if (d.patient !== null) {
        const p = await patientById(ctx.db, d.patient)
        if (p?.merged_into !== null) return notFoundIn(ctx, lang)
        patient = p.id
      }
      if (d.otherPatient !== null) {
        other = await patientIdByNumber(ctx.db, d.otherPatient)
        if (other === null) return notFoundIn(ctx, lang)
      }
      // (contract 1.16.0, bug cr-8-sit8-functional-4) A record is not merged with itself, by its
      // own number or an alias.
      if (d.kind === 'merge' && other !== null && other === patient) {
        return listPage(ctx, lang, 422, NO_FILTER, {
          values,
          errors: [{ field: 'other_patient', code: 'invalid' }],
        })
      }
      const [stored] = await ctx.db.batch([
        ...raiseStatements(
          ctx.db,
          { kind: d.kind, patient, otherPatient: other, reason: d.reason, erase },
          writerOf(ctx),
        ),
        audit(ctx, 'admin_request_raise', {
          patient,
          fields: erase ? [d.kind, 'erase'] : [d.kind],
          afterChange: true,
        }),
      ])
      // (Q11 (d)) A record it names (or the login that raises it) was deleted meanwhile.
      if (stored?.meta.changes !== 1) return notFoundIn(ctx, lang)
      await noticeFor(ctx, 'request_sent').run()
      return seeOther(list)
    },
    'requests.raise',
  )
  onlyMethods(routes, list, true)

  // R83, DS-79: the admin's filter; nothing in the address. Others see their own list.
  const filter = portalPaths.staff.adminRequestsFilter(lang)
  getRedirect(routes, filter, list)
  routes.post(filter, ({ ctx, body }) => listPage(ctx, lang, 200, filterOf(body)), 'requests.view')
  onlyMethods(routes, filter, true)

  const changes = portalPaths.staff.changeRequests(lang)
  routes.get(changes, ({ ctx }) => changesPage(ctx, lang, 200), 'requests.decide_change')
  onlyMethods(routes, changes, false)

  // R81, R82: decide. A detail change: the admin or the assistant (the route's action); any
  // other kind: the admin only.
  const decide = portalPaths.staff.decide(lang, 2).replace('/2/', '/:rid/')
  getRedirect(routes, decide, list)
  routes.post(
    decide,
    async ({ ctx, params, body }) => {
      const session = sessionOf(ctx)
      const rid = idOf(params.rid)
      const r = rid === null ? null : await requestById(ctx.db, rid)
      if (r === null) return notFoundIn(ctx, lang)
      if (r.kind !== 'detail_change' && session.role !== 'admin') return forbiddenIn(ctx, lang)
      // (Q11) A decision on an open request about a deleted record: 404, nothing written.
      if (r.status === 'open' && (await anyDeleted(ctx.db, [r.patient_id, r.other_patient_id]))) {
        return notFoundIn(ctx, lang)
      }
      const form = decideForm(body)
      // (1.19.0, bug cr-8-sit11-regression-1, BA-74, BA-75, WCAG 3.3.1) The 422 and every 409
      // name the request, with the decision and reply as typed, so the page draws the error
      // beside that request's reply box.
      const values: FormValues = { ...form.values, request: String(r.id) }
      const again = (status: number, more: PageForm) =>
        pageOf(ctx, lang, r, status, { values, ...more })
      if (!form.ok) return again(422, { errors: form.errors })
      if (r.status !== 'open') return again(409, { problem: 'closed' })
      const d = form.data
      // (R103, contract 1.27.8) Done would say the information was deleted while nothing was:
      // only the erase page marks such a request done.
      if (d.decision === 'done' && isEraseRequest(r)) {
        return again(422, { errors: [{ field: 'decision', code: 'invalid' }] })
      }
      let apply: Apply | null = null
      if (r.kind === 'detail_change' && d.decision === 'done') {
        const p = r.patient_id === null ? null : await patientById(ctx.db, r.patient_id)
        if (p?.merged_into !== null) return notFoundIn(ctx, lang)
        apply = applyOf(r, p)
        if (!stillMatches(p, apply)) return again(409, { problem: 'stale' })
        // (R60, bug cr-8-sit8-functional-2) The record changed so that the request would leave
        // it with neither a mobile number nor an email.
        const next = (column: 'mobile' | 'email') =>
          apply?.changes.find((c) => c.column === column)?.new ?? p[column] ?? ''
        if (losesLastContact(p, { mobile: next('mobile'), email: next('email') })) {
          return again(409, { problem: 'stale' })
        }
      }
      const statements = decideStatements(ctx.db, r.id, d, writerOf(ctx), apply)
      // (cr-11-T67, Q13 b) An approved change of the email reaches the own login.
      const change = apply?.changes.find((c) => c.column === 'email' && c.old !== c.new)
      const own =
        change === undefined || apply === null
          ? null
          : await ownLogin(ctx.db, apply.patient, change.new)
      const email =
        own === null || apply === null ? [] : emailChangedStatements(ctx, apply.patient, own.id)
      const results = await ctx.db.batch([
        ...statements.head,
        // P13, P14: the decision with both names while acting; the fields of the record changed.
        audit(ctx, 'admin_request_decide', {
          patient: r.patient_id,
          fields: [d.decision, ...(apply?.changes.map((c) => c.column) ?? [])],
          afterChange: true,
        }),
        ...(statements.apply === null ? [] : [statements.apply, ...email]),
      ])
      const [decided] = results
      if (decided?.meta.changes !== 1) {
        const now = await requestById(ctx.db, r.id)
        return again(409, { problem: now?.status === 'open' ? 'stale' : 'closed' })
      }
      // Q13 d: the statement that moves the login is the last but one of the batch.
      const only =
        own !== null &&
        change !== undefined &&
        change.new !== '' &&
        own.email !== change.new &&
        results.at(-2)?.meta.changes !== 1
      await noticeFor(ctx, only ? 'email_record_only' : 'decided').run()
      return seeOther(r.kind === 'detail_change' ? changes : list)
    },
    'requests.decide_change',
  )
  onlyMethods(routes, decide, true)
}

export function registerAdminRequests(routes: RouteTable): void {
  for (const lang of LANGS) register(routes, lang)
}
