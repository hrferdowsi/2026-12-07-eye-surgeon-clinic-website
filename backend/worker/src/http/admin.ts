// The admin's home and staff logins (cr-8-T12; openapi.yaml /{plang}/staff/admin/,
// /{plang}/staff/admin/users/new/, /{plang}/staff/admin/users/{lid}/{op}/; P8, P12, P13; R56,
// R81; BA-45; change request admin-home-before-t38). The area rule (P8) already keeps every role
// but the admin out of /staff/admin/; while acting, the acted-as role decides, so an acting admin
// never reaches it.
import {
  one,
  portalPaths,
  staffLoginForm,
  toInstant,
  type AdminRequestVM,
  type AuthorVM,
  type ChangeRowVM,
  type CoreLang,
  type FieldError,
  type FormValues,
  type PersonRef,
  type StaffRef,
  nameFor,
  type PersonNames,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import { isRemovedLogin } from '../db/staff.js'
import {
  activeLoginsPerRole,
  calendarStatement,
  calendarsWithoutLogin,
  calendarWithoutLogin,
  disableLoginStatement,
  enableLoginStatement,
  endSessionsIfDisabledStatements,
  eventsOfRequests,
  first,
  loginById,
  loginsByIds,
  openAdminRequests,
  patientRefsByIds,
  staffLoginStatement,
  takeFormToken,
  type AdminRequestRow,
  type PersonRow,
  personRefOf,
} from '../db/index.js'
import { newOneTime } from '../records/links.js'
import { registerAdminFigures } from './admin-figures.js'
import { registerAdminReports, usersWithForm } from './admin-reports.js'
import { mustChangeFor } from '../diary/index.js'
import { cardsFor, staffCounts } from './home.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import {
  actorOf,
  forbiddenIn,
  freshToken,
  LANGS,
  noticeFor,
  notFoundIn,
  oneTimePage,
  sessionOf,
} from './portal-staff.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { idOf, onlyMethods } from './staff-kit.js'

const instant = (seconds: number) => toInstant(new Date(seconds * 1000))

export function authorOf(
  people: ReadonlyMap<number, PersonRow>,
  lang: CoreLang,
  login: number,
  actingAdmin: number | null,
  record: PersonNames | null = null,
): AuthorVM {
  const ref = (id: number): StaffRef | { id: number; patient: true; name: string } => {
    const p = people.get(id)
    // (1.20.0, bug cr-8-audience-2-p1-5, DS-74) A patient is a person: the login's own record,
    // else `record`, the one the line was written on; never the sign-in number.
    if (p === undefined || p.role === 'patient') {
      const person =
        p === undefined || p.self_first === null
          ? record
          : {
              first: p.self_first,
              last: p.self_last ?? '',
              firstEn: p.self_first_en ?? '',
              lastEn: p.self_last_en ?? '',
            }
      // (cr-11-T175, Q25) The server joins this one string, in the page's language.
      return { id, patient: true, name: person === null ? '' : nameFor(lang, person) }
    }
    const name = (lang === 'fa' ? p.name_fa : p.name_en) || p.sign_in
    return { id, name, role: p.role, title: p.title }
  }
  const admin = actingAdmin === null ? null : ref(actingAdmin)
  return { login: ref(login), actingAdmin: admin !== null && !('patient' in admin) ? admin : null }
}

/** A detail change's rows (R82), as the change request writes them: `[{field, old, new}]`. */
function rowsOf(proposed: string): ChangeRowVM[] {
  try {
    const parsed: unknown = JSON.parse(proposed)
    return Array.isArray(parsed) ? (parsed as ChangeRowVM[]) : []
  } catch {
    return []
  }
}

async function openRequests(ctx: Ctx, lang: CoreLang): Promise<AdminRequestVM[]> {
  return requestVMs(ctx, lang, await openAdminRequests(ctx.db), () => true)
}

/** (cr-8-T33) Requests as the pages show them: raiser, people, rows and history, in four reads
 *  whatever their number. `canDecide` sets `can.decide` of each open one. */
export async function requestVMs(
  ctx: Ctx,
  lang: CoreLang,
  rows: readonly AdminRequestRow[],
  canDecide: (r: AdminRequestRow) => boolean,
): Promise<AdminRequestVM[]> {
  if (rows.length === 0) return []
  const events = await eventsOfRequests(
    ctx.db,
    rows.map((r) => r.id),
  )
  const loginIds = new Set<number>()
  const patientIds = new Set<number>()
  for (const r of rows) {
    loginIds.add(r.raised_by)
    if (r.acting_admin !== null) loginIds.add(r.acting_admin)
    if (r.patient_id !== null) patientIds.add(r.patient_id)
    if (r.other_patient_id !== null) patientIds.add(r.other_patient_id)
  }
  for (const e of events) {
    loginIds.add(e.author)
    if (e.acting_admin !== null) loginIds.add(e.acting_admin)
  }
  const [people, patients] = await Promise.all([
    loginsByIds(ctx.db, [...loginIds]),
    patientRefsByIds(ctx.db, [...patientIds]),
  ])
  const byLogin = new Map(people.map((p) => [p.id, p]))
  const byPatient = new Map<number, PersonRef>(patients.map((p) => [p.id, personRefOf(p)]))
  const recordName = (id: number | null) => (id === null ? null : (byPatient.get(id) ?? null))
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    status: r.status,
    raisedBy: authorOf(byLogin, lang, r.raised_by, r.acting_admin, recordName(r.patient_id)),
    at: instant(r.created_at),
    patient: r.patient_id === null ? null : (byPatient.get(r.patient_id) ?? null),
    otherPatient: r.other_patient_id === null ? null : (byPatient.get(r.other_patient_id) ?? null),
    reason: r.reason,
    rows: rowsOf(r.proposed),
    reply: r.reply,
    history: events
      .filter((e) => e.request_id === r.id)
      .map((e) => ({
        at: instant(e.at),
        by: authorOf(byLogin, lang, e.author, e.acting_admin, recordName(r.patient_id)),
        event: e.action === 'done' || e.action === 'declined' ? e.action : 'raised',
      })),
    can: { decide: r.status === 'open' && canDecide(r) },
    erase: r.erase === 1,
  }))
}

async function home(ctx: Ctx, lang: CoreLang): Promise<Response> {
  const session = sessionOf(ctx)
  const [chrome, openRequestsVM, counts] = await Promise.all([
    portalChrome(ctx, session, lang),
    openRequests(ctx, lang),
    activeLoginsPerRole(ctx.db),
  ])
  const home = await staffCounts(ctx, chrome)
  const cards = cardsFor('admin', home.counts, home.status.services.off.length > 0)
  return portalPage(
    200,
    portalRenderer(ctx).admin.home({
      chrome,
      openRequests: openRequestsVM,
      counts,
      cards,
      ...home.status,
      mustChange: await mustChangeFor(ctx.db, 'admin', ctx.now),
    }),
  )
}

function registerHome(routes: RouteTable, lang: CoreLang): void {
  routes.get(portalPaths.admin.home(lang), ({ ctx }) => home(ctx, lang), 'admin.view')
}

function registerNewUser(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.admin.newUser(lang)
  const page = async (
    ctx: Ctx,
    status: number,
    form: {
      values: FormValues
      errors: FieldError[]
      problem: 'email_taken' | 'token_reused' | null
    },
  ) => {
    const [chrome, calendars] = await Promise.all([
      portalChrome(ctx, sessionOf(ctx), lang),
      calendarsWithoutLogin(ctx.db, ctx.now),
    ])
    return portalPage(
      status,
      portalRenderer(ctx).admin.newUser({
        chrome,
        calendarsWithoutLogin: calendars.map((c) => ({
          id: c.id,
          // Doctor 1's name is the configured one (R5); other calendars carry their own.
          name:
            (lang === 'fa' ? c.name_fa : c.name_en) ||
            (c.id === 1 ? ctx.config.doctor.name[lang] : ''),
          role: 'doctor',
          title: c.title,
          upcoming: c.upcoming,
        })),
        form: { token: freshToken(), ...form },
      }),
    )
  }

  routes.get(
    path,
    ({ ctx }) => page(ctx, 200, { values: {}, errors: [], problem: null }),
    'admin.staff_logins',
  )
  routes.post(
    path,
    async ({ ctx, body }) => {
      const form = staffLoginForm(body)
      // (cr-11, R56, BA-105) With a calendar that has no account, a doctor says which one they
      // use: nothing is assumed, a direct POST included.
      const unanswered =
        one(body, 'role') === 'doctor' &&
        one(body, 'doctor') === '' &&
        (await calendarsWithoutLogin(ctx.db, ctx.now)).length > 0
      const calendarErrors: FieldError[] = unanswered ? [{ field: 'doctor', code: 'required' }] : []
      if (!form.ok) {
        const errors = [...form.errors, ...calendarErrors]
        return page(ctx, 422, { values: form.values, errors, problem: null })
      }
      if (unanswered) {
        return page(ctx, 422, { values: form.values, errors: calendarErrors, problem: null })
      }
      const d = form.data
      const values = form.values
      const taken = await first<{ id: number }>(
        ctx.db,
        'SELECT id FROM login WHERE email = ?1 OR sign_in = ?1',
        d.email,
      )
      if (taken !== null) return page(ctx, 409, { values, errors: [], problem: 'email_taken' })
      if (d.doctor !== null && (await calendarWithoutLogin(ctx.db, d.doctor)) === null) {
        const errors: FieldError[] = [{ field: 'doctor', code: 'invalid' }]
        return page(ctx, 422, { values, errors, problem: null })
      }
      if (d.token !== null && !(await takeFormToken(ctx.db, d.token, ctx.now))) {
        return page(ctx, 409, { values, errors: [], problem: 'token_reused' })
      }
      const otp = await newOneTime(ctx.now, ctx.staffKey)
      const actor = actorOf(sessionOf(ctx))
      // One batch: the login (its email is its sign-in), a doctor's calendar, the audit line.
      // (bug cr-11-sit3-pen-02) The login's insert itself asks that the calendar is free.
      const [made] = await ctx.db.batch([
        staffLoginStatement(ctx.db, {
          email: d.email,
          role: d.role,
          nameFa: d.nameFa,
          nameEn: d.nameEn,
          hash: otp.hash,
          otpExpiresAt: otp.expires,
          at: ctx.now,
          by: actor,
          calendar: d.role === 'doctor' ? d.doctor : null,
        }),
        audit(ctx, 'login_create', { login: { signIn: d.email }, afterChange: true }),
        ...(d.role === 'doctor'
          ? [
              calendarStatement(ctx.db, {
                signIn: d.email,
                doctor: d.doctor,
                title: d.title ?? 'doctor',
                nameFa: d.nameFa,
                nameEn: d.nameEn,
                at: ctx.now,
              }),
            ]
          : []),
      ])
      if (made?.meta.changes !== 1) {
        const errors: FieldError[] = [{ field: 'doctor', code: 'invalid' }]
        return page(ctx, 422, { values, errors, problem: null })
      }
      const owner = lang === 'fa' ? d.nameFa : d.nameEn
      return oneTimePage(ctx, lang, 'staff', d.email, otp, portalPaths.admin.home(lang), owner)
    },
    'admin.staff_logins',
  )
}

/** R56, BA-45: disable (never the last active admin, never one's own login) or enable a login.
 *  Disabling ends its sessions; its entries keep its name (rows are never deleted). */
function registerUserOps(routes: RouteTable, lang: CoreLang): void {
  const users = portalPaths.admin.users(lang)
  // (1.18.0, bugs cr-8-sit10-accessibility-1, -mobile-4, -regression-1) Done: back to the users
  // table with notice `saved` (P12); refused: the users table with `form.problem` (409).
  const refused = (ctx: Ctx, problem: 'self' | 'last_admin') =>
    usersWithForm(ctx, lang, 409, { token: '', values: {}, errors: [], problem })
  /** Nothing was written: already so, or a deletion removed the login meanwhile (404, Q11 (d)). */
  const unchanged = async (ctx: Ctx, id: number) => {
    const now = await loginById(ctx.db, id)
    return now === null || isRemovedLogin(now) ? notFoundIn(ctx, lang) : seeOther(users)
  }
  for (const op of ['disable', 'enable'] as const) {
    const path = portalPaths.admin.user(lang, 0, op).replace('/0/', '/:lid/')
    routes.get(path, () => Promise.resolve(seeOther(users)), 'signed-in')
    routes.post(
      path,
      async ({ ctx, params }) => {
        const session = sessionOf(ctx)
        const lid = idOf(params.lid)
        const login = lid === null ? null : await loginById(ctx.db, lid)
        if (login === null || isRemovedLogin(login)) return notFoundIn(ctx, lang)
        if (session.actingAs !== null) return forbiddenIn(ctx, lang)
        // (cr-8-sit2-pen-02; standards 13g, P14) The audit line and the notice only when the
        // guarded change took effect; a repeat changes nothing and records nothing.
        if (op === 'enable') {
          const [enabled] = await ctx.db.batch([
            enableLoginStatement(ctx.db, login.id),
            audit(ctx, 'login_enable', { login: login.id, afterChange: true }),
          ])
          if (enabled?.meta.changes !== 1) return unchanged(ctx, login.id)
          await noticeFor(ctx, 'saved').run()
          return seeOther(users)
        }
        // 409 `self` and `last_admin` (BA-45).
        if (login.id === session.loginId) return refused(ctx, 'self')
        const admins = await first<{ n: number }>(
          ctx.db,
          "SELECT count(*) AS n FROM login WHERE role = 'admin' AND status = 'active'",
        )
        if (login.role === 'admin' && login.status === 'active' && (admins?.n ?? 0) <= 1) {
          return refused(ctx, 'last_admin')
        }
        // The guarded statement keeps the last admin even against a concurrent disable.
        const [disabled] = await ctx.db.batch([
          disableLoginStatement(ctx.db, login.id),
          audit(ctx, 'login_disable', { login: login.id, afterChange: true }),
          ...endSessionsIfDisabledStatements(ctx.db, login.id, ctx.now),
        ])
        if (disabled?.meta.changes !== 1) {
          // Refused by the last-admin guard (a concurrent disable): 409; already disabled: done.
          const now = await loginById(ctx.db, login.id)
          if (now?.status === 'active') return refused(ctx, 'last_admin')
          return unchanged(ctx, login.id)
        }
        await noticeFor(ctx, 'saved').run()
        return seeOther(users)
      },
      'admin.staff_logins',
    )
    onlyMethods(routes, path, true)
  }
}

export function registerAdmin(routes: RouteTable): void {
  for (const lang of LANGS) {
    registerHome(routes, lang)
    registerNewUser(routes, lang)
    registerUserOps(routes, lang)
  }
  // cr-8-T38: the users table, its export and the audit log view.
  registerAdminReports(routes)
  // cr-8-T39 part 2: the clinic and success figures.
  registerAdminFigures(routes)
}
