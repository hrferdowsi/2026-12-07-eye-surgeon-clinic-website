// Patient records on the staff pages (cr-8-T10; openapi.yaml /{plang}/staff/patients/new/,
// /{plang}/staff/patients/{pid}/, .../details/, .../details/verify/; P8, P9, P11, P12, P14;
// R59 to R61; BA-50 to BA-53). The guard has checked the session, Origin, CSRF and the action
// before a handler runs (P11 steps 1 to 6). A record that does not exist is 404 (P9). Every GET
// of a record page writes an `open` audit line with the page read (P14); every change writes its
// line in the same batch. Nothing typed is put in an address or a log line.
import { instantAt, windowAt } from '@clinic/backend/pure'
import {
  cleanText,
  lengthOf,
  LIMITS,
  newPatientForm,
  normaliseEmail,
  one,
  portalPaths,
  recordForm,
  tehranDate,
  type CoreLang,
  type EmailProblem,
  type FieldError,
  type FormValues,
  type FormBody,
  type RecordEmailsVM,
  type RecordSection,
  type StaffNewPatientVM,
  type StaffRecordVM,
} from '@clinic/shared/core'
import { allows } from '../access.js'
import { audit } from '../audit.js'
import {
  aliasesOf,
  formTokenTaken,
  linkNewAndArriveStatement,
  consentFromBookingStatement,
  linkStatement,
  loginKept,
  mustHold,
  wasNotHeld,
  ownLoginEmail,
  patientById,
  takeFormToken,
  updatePatientStatement,
  verifyPatientStatement,
  type LoginRow,
  type PatientRow,
} from '../db/index.js'
import {
  ageOn,
  changedFields,
  createPatient,
  randomPatientNumber,
  detailsVM,
  fieldsOf,
  rowVM,
  similarTo,
} from '../records/index.js'
import { recordCounts } from '../notes/messages.js'
import {
  addEmailStatements,
  emailChangedStatements,
  ownLogin,
  settleEmailStatements,
} from '../records/email.js'
import {
  newLoginWithOtp,
  newOneTime,
  patientLoginByTyped,
  selfLinkEmailStatements,
} from '../records/links.js'
import {
  actingAdminOf,
  actorOf,
  formLists,
  freshToken,
  LANGS,
  noticeFor,
  notFoundIn,
  oneTimePage,
  sessionOf,
} from './portal-staff.js'
import { typedPerson } from './pick.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { idOf, onlyMethods } from './staff-kit.js'

/** The record sections built so far, in the design's order (DS-60); later tasks add theirs. */
const SECTIONS: readonly RecordSection['section'][] = [
  'details',
  'visits',
  'care',
  'private',
  'messages',
  'talk',
  'path',
  'links',
]

/** A record that exists and was not merged into another (R63). */
export const isLive = (p: PatientRow | null): p is PatientRow =>
  p !== null && p.merged_into === null

/** P9: the record a path id names, or null (unknown or malformed). */
export async function recordOf(ctx: Ctx, pid: string | undefined): Promise<PatientRow | null> {
  const id = idOf(pid)
  return id === null ? null : patientById(ctx.db, id)
}

/** (cr-11-T4, bug cr-11-25; Q13) The record's email beside its own login's. For staff only: the
 *  details section of the staff record is the one place this is built. */
async function recordEmails(ctx: Ctx, p: PatientRow): Promise<RecordEmailsVM> {
  const record = p.email ?? ''
  const own = await ownLoginEmail(ctx.db, p.id, record)
  const account = own === null ? null : (own.email ?? '')
  return {
    record,
    account,
    recordInUse: record !== '' && own?.held === 1,
    canSettle:
      account !== null && account !== record && allows(sessionOf(ctx).role, 'patients.edit'),
  }
}

/** A record page (StaffRecordVM). A GET writes its `open` audit line as the page is read (P14). */
export async function recordPage(
  ctx: Ctx,
  lang: CoreLang,
  p: PatientRow,
  body: RecordSection,
  status = 200,
): Promise<Response> {
  const session = sessionOf(ctx)
  const [chrome, aliases, counts, emails] = await Promise.all([
    portalChrome(ctx, session, lang),
    aliasesOf(ctx.db, p.id, p.number),
    recordCounts(ctx.db, p.id, session.actingAs ?? session.loginId),
    body.section === 'details' ? recordEmails(ctx, p) : null,
    ctx.request.method === 'GET' ? audit(ctx, 'open', { patient: p.id }).run() : null,
  ])
  const vm: StaffRecordVM = {
    chrome,
    patient: {
      ...rowVM(p),
      age: ageOn(p.birth_date, windowAt(ctx.config, ctx.now).today),
      mergedNumbers: aliases,
    },
    sections: [...SECTIONS],
    counts,
    body: body.section === 'details' && emails !== null ? { ...body, emails } : body,
    admin: session.actingAs === null && session.role === 'admin',
  }
  return portalPage(status, portalRenderer(ctx).staffPortal.record(vm))
}

function detailsBody(
  ctx: Ctx,
  p: PatientRow,
  form: { values: FormValues; errors: FieldError[]; problem?: EmailProblem } = {
    values: {},
    errors: [],
  },
): RecordSection {
  return {
    section: 'details',
    details: detailsVM(p),
    form: { token: '', values: form.values, errors: form.errors, problem: form.problem ?? null },
    canEdit: allows(sessionOf(ctx).role, 'patients.edit'),
    ...formLists(ctx),
  }
}

/** The path pattern of a record path builder: `/staff/patients/:pid/...`. */
const withPid = (build: (pid: number) => string): string => build(0).replace('/0/', '/:pid/')

/** (cr-8-T18) The booking a record is made for at check-in (R70, BA-63), or null on the plain
 *  new-record page. */
export interface DeskBooking {
  booking: StaffNewPatientVM['booking'] & { id: number }
  /** (1.19.0, bug cr-8-functional-p1-01) Today is the booking's Tehran date: the link also
   *  checks in. Otherwise the booking is linked and stays `booked`. */
  arrives: boolean
  /** (cr-11-T114, BA-144) */
  fromBooking: NonNullable<StaffNewPatientVM['fromBooking']>
  /** (contract 1.27.11, bug cr-11-sit4-pen-02) The 409 when the visit was linked, or stopped
   *  being one that can be, while the form was on its way; null while it can still be linked. */
  refused: () => Promise<Response | null>
  /** (bug cr-11-sit8-pen-02) The visit is marked "did not attend" now. */
  missed: () => Promise<boolean>
}

/** The new-record form (StaffNewPatientVM), prefilled from the booking at the desk. */
export async function newRecordPage(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  form: { values: FormValues; errors: FieldError[]; problem: 'token_reused' | null },
  desk: DeskBooking | null = null,
): Promise<Response> {
  return portalPage(
    status,
    portalRenderer(ctx).staffPortal.newPatient({
      chrome: await portalChrome(ctx, sessionOf(ctx), lang),
      booking: desk?.booking ?? null,
      fromBooking: desk?.fromBooking ?? null,
      ...formLists(ctx),
      form: { token: freshToken(), ...form },
    }),
  )
}

/** (cr-11-T82, BA-126) `start=on`, from the look-up's "create a new record": nothing is checked or
 *  saved; the form opens with what was typed, over `given` (what the booking gives at the desk). */
function startedPage(
  ctx: Ctx,
  lang: CoreLang,
  body: FormBody,
  desk: DeskBooking | null,
  given: FormValues,
): Promise<Response> {
  const values: FormValues = { ...given, ...typedPerson(one(body, 'q')) }
  return newRecordPage(ctx, lang, 200, { values, errors: [], problem: null }, desk)
}

/** POST /staff/patients/new/ and, with `desk`, /staff/bookings/{id}/new-patient/ (R61, R70):
 *  the similar step, then the record, an optional login or guardian link and, at the desk, the
 *  booking linked and checked in, in one batch. */
export async function newRecord(
  ctx: Ctx,
  lang: CoreLang,
  body: FormBody,
  desk: DeskBooking | null = null,
  /** The values the desk's form opens with, for `start`. */
  given: FormValues = {},
): Promise<Response> {
  if (one(body, 'start') === 'on') return startedPage(ctx, lang, body, desk, given)
  const session = sessionOf(ctx)
  // (cr-11, Q8) No staff form takes the agreement; a `consent` an old page sends is ignored.
  const form = newPatientForm(ctx.config, body, lang, false, tehranDate(instantAt(ctx.now)))
  if (!form.ok) {
    return newRecordPage(
      ctx,
      lang,
      422,
      { values: form.values, errors: form.errors, problem: null },
      desk,
    )
  }
  const d = form.data
  const fields = fieldsOf(d)
  // P12: a new login's page sent again with its token shows no password. (cr-8-sit3-functional-4)
  // Every new-record POST takes its token, `anyway=yes` included: a repeat makes no second record.
  const reused = () =>
    newRecordPage(
      ctx,
      lang,
      409,
      { values: form.values, errors: [], problem: 'token_reused' },
      desk,
    )
  if (d.token !== null && (await formTokenTaken(ctx.db, d.token))) {
    return reused()
  }
  // R61: the similar step, unless the person chose "someone else: create anyway".
  if (!d.anyway) {
    const similar = await similarTo(ctx.db, fields, true)
    if (similar.length > 0) {
      return portalPage(
        200,
        portalRenderer(ctx).staffPortal.similar({
          chrome: await portalChrome(ctx, session, lang),
          similar,
          form: { token: d.token ?? '', values: form.values, errors: [], problem: null },
          bookingId: desk?.booking.id ?? null,
          // (1.27.8) As StaffLinkVM: linking the booking to a record also checks in.
          ...(desk === null ? {} : { arrives: desk.arrives }),
        }),
      )
    }
  }
  // A guardian's login is looked up first: a sign-in naming no patient login is refused.
  let guardian: LoginRow | null = null
  if (d.login.kind === 'guardian') {
    guardian = await patientLoginByTyped(ctx.db, d.login.signIn)
    if (guardian === null) {
      const errors: FieldError[] = [{ field: 'guardian', code: 'invalid' }]
      return newRecordPage(ctx, lang, 422, { values: form.values, errors, problem: null }, desk)
    }
  }
  if (d.token !== null && !(await takeFormToken(ctx.db, d.token, ctx.now))) return reused()
  const actor = actorOf(session)
  const actingAdmin = actingAdminOf(session)
  const otp = d.login.kind === 'new' ? await newOneTime(ctx.now, ctx.staffKey) : null
  const link = (number: string, login: number | { signIn: string }, relationship: string) =>
    linkStatement(ctx.db, {
      login,
      patient: { number },
      relationship,
      at: ctx.now,
      by: actor,
      actingAdmin,
    })
  let arrives = desk?.arrives ?? false
  // The whole batch stands or falls with these, so that no record, number, login or history line
  // is left: (Q11 d) the guardian's login is not removed, and (BA-144) at the desk the visit is
  // still unlinked.
  const requires = () => [
    ...(guardian === null ? [] : [mustHold(ctx.db, loginKept('?1'), guardian.id)]),
    ...(desk === null
      ? []
      : [
          mustHold(
            ctx.db,
            // The guard of linkNewAndArriveStatement: a check-in needs a visit not marked.
            `EXISTS (SELECT 1 FROM booking WHERE id = ?1 AND status = 'booked'
               AND patient_id IS NULL
               AND (visit_state IS NULL OR (visit_state = 'no_show' AND ?2 = 0)))`,
            desk.booking.id,
            arrives ? 1 : 0,
          ),
        ]),
  ]
  const create = () =>
    createPatient(
      ctx.db,
      {
        ...fields,
        verified: 1,
        possible_duplicate: 0,
        // The agreement comes from the patient: the web booking, or the first sign-in.
        consent_at: null,
        consent_by: null,
        created_at: ctx.now,
        created_by: actor,
        acting_admin: actingAdmin,
      },
      (number) => {
        const more = [audit(ctx, 'patient_create', { patient: { number } })]
        // R70, R66: a new login whose sign-in is the record's number, with a self link.
        if (otp !== null) {
          more.push(
            newLoginWithOtp(ctx.db, otp, {
              signIn: number,
              // cr-8-sit3-functional-2 (R50): the record's email, when no other login holds it.
              email: fields.email,
              emailIfFree: true,
              role: 'patient',
              nameFa: '',
              nameEn: '',
              at: ctx.now,
              by: actor,
            }),
            link(number, { signIn: number }, 'self'),
            audit(ctx, 'login_create', { patient: { number }, login: { signIn: number } }),
          )
        }
        if (guardian !== null && d.login.kind === 'guardian') {
          more.push(
            link(number, guardian.id, d.login.rel),
            audit(ctx, 'link_add', { patient: { number }, login: guardian.id }),
          )
        }
        // (cr-8-T18, R70) At the desk: the booking is linked to the new record in the same batch
        // (guarded: still booked and unlinked), with its audit line. (1.19.0, bug
        // cr-8-functional-p1-01) It checks in only on the booking's own date, as the link path.
        if (desk !== null) {
          more.push(
            linkNewAndArriveStatement(ctx.db, desk.booking.id, number, arrives ? ctx.now : null),
            audit(ctx, arrives ? 'visit_check_in' : 'visit_link', {
              patient: { number },
              afterChange: true,
            }),
            consentFromBookingStatement(ctx.db, desk.booking.id, { number }),
          )
        }
        return more
      },
      randomPatientNumber,
      requires(),
    )
  const notHeld = async (err: unknown) => {
    if (wasNotHeld(err)) return (await desk?.refused()) ?? notFoundIn(ctx, lang)
    throw err
  }
  const made = await create().catch(async (err: unknown) => {
    // (Q23, bug cr-11-sit8-pen-02) Marked "did not attend" a moment before: once more, linked
    // without the check-in, so that nothing typed is lost.
    if (!(wasNotHeld(err) && arrives && (await desk?.missed()))) return notHeld(err)
    arrives = false
    return create().catch(notHeld)
  })
  if (made instanceof Response) return made
  const back = portalPaths.staff.section(lang, made.id, 'details')
  if (otp !== null) return oneTimePage(ctx, lang, 'desk', made.number, otp, back)
  // (1.20.0, bug cr-8-audience-1-p1-4; design-spec Decisions 7) The desk ends on the day list of
  // the booking's date, as linking an existing record does.
  if (desk !== null) {
    await noticeFor(ctx, arrives ? 'checked_in' : 'linked').run()
    const day = tehranDate(desk.booking.startsAt)
    return seeOther(portalPaths.staff.day(lang, day))
  }
  return seeOther(back)
}

function registerNew(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.staff.newPatient(lang)
  routes.get(
    path,
    ({ ctx }) => newRecordPage(ctx, lang, 200, { values: {}, errors: [], problem: null }),
    'patients.create',
  )
  routes.post(path, ({ ctx, body }) => newRecord(ctx, lang, body), 'patients.create')
}

function registerRecord(routes: RouteTable, lang: CoreLang): void {
  const base = withPid((pid) => portalPaths.staff.patient(lang, pid))
  routes.get(
    base,
    async ({ ctx, params }) => {
      const p = await recordOf(ctx, params.pid)
      if (p === null) return notFoundIn(ctx, lang)
      return seeOther(portalPaths.staff.section(lang, p.merged_into ?? p.id, 'details'))
    },
    'patients.open',
  )
  onlyMethods(routes, base, false)

  const details = withPid((pid) => portalPaths.staff.section(lang, pid, 'details'))
  routes.get(
    details,
    async ({ ctx, params }) => {
      const p = await recordOf(ctx, params.pid)
      if (p === null) return notFoundIn(ctx, lang)
      // R63: a merged record's pages are its kept record's.
      if (p.merged_into !== null) {
        return seeOther(portalPaths.staff.section(lang, p.merged_into, 'details'))
      }
      return recordPage(ctx, lang, p, detailsBody(ctx, p))
    },
    'patients.open',
  )
  routes.post(
    details,
    async ({ ctx, params, body }) => {
      const p = await recordOf(ctx, params.pid)
      if (!isLive(p)) return notFoundIn(ctx, lang)
      const form = recordForm(ctx.config, body, lang, tehranDate(instantAt(ctx.now)))
      if (!form.ok) return recordPage(ctx, lang, p, detailsBody(ctx, p, form), 422)
      const after = fieldsOf(form.data)
      // (cr-11-T67, Q13 b) Only a real change of the email reaches the own login.
      const email = after.email ?? ''
      const own = (p.email ?? '') === email ? null : await ownLogin(ctx.db, p.id, email)
      const [saved, , taken] = await ctx.db.batch([
        updatePatientStatement(ctx.db, p.id, after),
        audit(ctx, 'patient_edit', {
          patient: p.id,
          fields: changedFields(p, after),
          afterChange: true,
        }),
        // After a written line, `changes()` is still 1: the email statements run as before.
        ...(own === null ? [] : emailChangedStatements(ctx, p.id, own.id)),
      ])
      // Deleted meanwhile (Q11 d): nothing was written.
      if (saved?.meta.changes === 0) return notFoundIn(ctx, lang)
      // Q13 d: another login holds the address, so it stayed on the record only.
      const only = own !== null && email !== '' && own.email !== email && taken?.meta.changes !== 1
      await noticeFor(ctx, only ? 'email_record_only' : 'saved').run()
      return seeOther(portalPaths.staff.section(lang, p.id, 'details'))
    },
    'patients.edit',
  )
  onlyMethods(routes, details, true)

  registerRecordEmail(routes, lang)

  const verify = withPid((pid) => portalPaths.staff.verify(lang, pid))
  routes.get(
    verify,
    ({ params }) =>
      Promise.resolve(seeOther(portalPaths.staff.section(lang, idOf(params.pid) ?? 0, 'details'))),
    'signed-in',
  )
  routes.post(
    verify,
    async ({ ctx, params }) => {
      const p = await recordOf(ctx, params.pid)
      if (!isLive(p)) return notFoundIn(ctx, lang)
      const [verified] = await ctx.db.batch([
        verifyPatientStatement(ctx.db, p.id),
        audit(ctx, 'patient_verify', { patient: p.id, fields: ['verified'], afterChange: true }),
      ])
      if (verified?.meta.changes === 0) return notFoundIn(ctx, lang)
      await noticeFor(ctx, 'verified').run()
      return seeOther(portalPaths.staff.section(lang, p.id, 'details'))
    },
    'patients.edit',
  )
  onlyMethods(routes, verify, true)
}

/** (cr-11-T67, Q13 c) `details/email/`: "use this for both" beside one of the two emails, and
 *  "open this record and add the email" from the similar-patient page. */
function registerRecordEmail(routes: RouteTable, lang: CoreLang): void {
  const path = withPid((pid) => portalPaths.staff.recordEmail(lang, pid))
  routes.get(
    path,
    ({ params }) =>
      Promise.resolve(seeOther(portalPaths.staff.section(lang, idOf(params.pid) ?? 0, 'details'))),
    'signed-in',
  )
  routes.post(
    path,
    async ({ ctx, params, body }) => {
      const p = await recordOf(ctx, params.pid)
      if (!isLive(p)) return notFoundIn(ctx, lang)
      const op = one(body, 'op')
      const typed = cleanText(one(body, 'email'))
      const email = typed === '' ? null : normaliseEmail(typed)
      const values = { op, email: typed }
      const errors: FieldError[] = []
      if (op !== 'both' && op !== 'add') errors.push({ field: 'op', code: 'required' })
      if (typed === '') errors.push({ field: 'email', code: 'required' })
      else if (lengthOf(typed) > LIMITS.emailMax) errors.push({ field: 'email', code: 'too_long' })
      else if (email === null) errors.push({ field: 'email', code: 'invalid' })
      if (errors.length > 0 || email === null) {
        return recordPage(ctx, lang, p, detailsBody(ctx, p, { values, errors }), 422)
      }
      const own = await ownLogin(ctx.db, p.id, email)
      const refused = async (problem: EmailProblem) => {
        const now = await patientById(ctx.db, p.id)
        if (!isLive(now)) return notFoundIn(ctx, lang)
        const form = { values, errors: [], problem }
        return recordPage(ctx, lang, now, detailsBody(ctx, now, form), 409)
      }
      const done = async (notice: 'email_set' | 'email_added' | 'email_record_only') => {
        await noticeFor(ctx, notice).run()
        return seeOther(portalPaths.staff.section(lang, p.id, 'details'))
      }
      if (op === 'both') {
        if (own === null || (p.email !== email && own.email !== email)) {
          return refused('email_changed')
        }
        if (own.held === 1) return refused('email_in_use')
        if (p.email === email && own.email === email) return done('email_set')
        await ctx.db.batch(settleEmailStatements(ctx, p.id, own.id, email))
        // What the writes' own tests refused, when the two changed meanwhile.
        const [now, login] = await Promise.all([
          patientById(ctx.db, p.id),
          ownLogin(ctx.db, p.id, email),
        ])
        if (now?.email === email && login?.email === email) return done('email_set')
        return refused(login?.held === 1 ? 'email_in_use' : 'email_changed')
      }
      if ((p.email ?? '') !== '') {
        return refused(p.email === email ? 'has_email' : 'email_changed')
      }
      const [added] = await ctx.db.batch([
        ...addEmailStatements(ctx, p.id, email),
        ...(own === null ? [] : selfLinkEmailStatements(ctx, own.id, p.id)),
      ])
      if (added?.meta.changes !== 1) {
        const now = await patientById(ctx.db, p.id)
        return refused(now?.email === email ? 'has_email' : 'email_changed')
      }
      const login = own === null ? null : await ownLogin(ctx.db, p.id, email)
      const only = login !== null && login.held === 1 && login.email !== email
      return done(only ? 'email_record_only' : 'email_added')
    },
    'patients.edit',
  )
  onlyMethods(routes, path, true)
}

export function registerPatients(routes: RouteTable): void {
  for (const lang of LANGS) {
    registerNew(routes, lang)
    registerRecord(routes, lang)
  }
}
