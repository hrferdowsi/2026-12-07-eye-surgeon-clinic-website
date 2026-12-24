// The patient portal's people (cr-8-T11; openapi.yaml /{plang}/portal/, /{plang}/portal/switch/,
// /{plang}/portal/people/new/; P8, P9, P12; R65, R86; BA-57). Every query joins `login_patient`
// on the acting login, so a record not linked to it is never read (P9: 404). The open record is
// kept in the session (`session.current_patient`), never in an address. (cr-8-T23) The home also
// shows the questions waiting, the next step and the satisfaction prompt; the visits and details
// pages are in portal-pages.ts.
import {
  addPersonForm,
  nameKey,
  one,
  parseId,
  portalPaths,
  toInstant,
  type CoreLang,
  type FieldError,
  type FormValues,
  type PathwayStage,
  type PersonCardVM,
  type PortalBaseVM,
  type PortalHomeVM,
  type PortalVisitRowVM,
  type Relationship,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import type { PortalSession } from '../auth/sessions.js'
import {
  allArchived,
  currentPatientOf,
  doctors,
  first,
  homeExtras,
  linkStatement,
  nextVisitOf,
  patientsOfLogin,
  setCurrentPatientStatement,
  takeFormToken,
} from '../db/index.js'
import { doctorRef } from '../diary/index.js'
import { limitWindows, takeAttempt } from '../limits.js'
import { createPatient } from '../records/index.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import {
  actingAdminOf,
  actorOf,
  freshToken,
  LANGS,
  noticeFor,
  notFoundIn,
  sessionOf,
} from './portal-staff.js'
import { registerPortalBook } from './portal-book.js'
import { registerPortalPages, visitRowVM } from './portal-pages.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'

/** R96: the satisfaction question is asked for a seen visit within this many days. */
const SATISFACTION_DAYS = 14

const instant = (seconds: number) => toInstant(new Date(seconds * 1000))

/** "People on this account" and the open one (DS-65): the session's choice while it is linked,
 *  else the self record, else the first linked. */
export async function portalBase(
  ctx: Ctx,
  session: PortalSession,
  lang: CoreLang,
): Promise<PortalBaseVM> {
  const login = actorOf(session)
  const [chrome, rows, current] = await Promise.all([
    portalChrome(ctx, session, lang),
    patientsOfLogin(ctx.db, login),
    currentPatientOf(ctx.db, session.id),
  ])
  const chosen =
    rows.find((r) => r.id === current) ??
    rows.find((r) => r.relationship === 'self') ??
    rows[0] ??
    null
  const people: PersonCardVM[] = rows.map((r) => ({
    id: r.id,
    number: r.number,
    first: r.first_name,
    last: r.last_name,
    relationship: r.relationship as Relationship,
    open: r.id === chosen?.id,
    verified: r.verified === 1,
  }))
  return { chrome, people, open: people.find((p) => p.open) ?? null }
}

async function home(ctx: Ctx, lang: CoreLang): Promise<Response> {
  const session = sessionOf(ctx)
  const base = await portalBase(ctx, session, lang)
  const open = base.open
  const [visit, extras, archived, cals] = await Promise.all([
    open === null ? Promise.resolve(null) : nextVisitOf(ctx.db, open.id, ctx.now),
    open === null
      ? Promise.resolve(null)
      : homeExtras(ctx.db, open.id, ctx.now - SATISFACTION_DAYS * 86_400),
    open === null ? allArchived(ctx.db, actorOf(session)) : Promise.resolve(false),
    doctors(ctx.db),
  ])
  const next: PortalVisitRowVM | null =
    visit === null
      ? null
      : visitRowVM(ctx, lang, {
          ...visit,
          patient_id: open?.id ?? 0,
          status: 'booked',
          visit_state: null,
        })
  // R95: the open follow-up's due date and the stage, while either is set.
  const stage = (extras?.stage ?? 'none') as PathwayStage
  const nextStep: PortalHomeVM['nextStep'] =
    extras === null || (extras.due_on === null && stage === 'none')
      ? null
      : {
          dueOn: extras.due_on,
          note: extras.due_note ?? '',
          stage,
          surgery:
            stage === 'surgery_booked' && extras.surgery_date !== null
              ? { date: extras.surgery_date, place: extras.place_key ?? '' }
              : null,
        }
  // R96: a seen visit within 14 days that has no answer.
  const seenDoctor = cals.find((d) => d.id === extras?.seen_doctor)
  const satisfaction: PortalHomeVM['satisfaction'] =
    extras?.seen_id == null || extras.seen_at === null || seenDoctor === undefined
      ? null
      : {
          bookingId: extras.seen_id,
          startsAt: instant(extras.seen_at),
          doctor: doctorRef(ctx.config, seenDoctor, lang),
        }
  return portalPage(
    200,
    portalRenderer(ctx).portal.home({
      ...base,
      allArchived: archived,
      next,
      questionsWaiting: extras?.questions ?? 0,
      nextStep,
      satisfaction,
    }),
  )
}

function registerHome(routes: RouteTable, lang: CoreLang): void {
  routes.get(portalPaths.portal.home(lang), ({ ctx }) => home(ctx, lang), 'portal.view')
}

/** R86: the open record becomes one linked to the login; the same section is shown again. */
function registerSwitch(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.portal.switchPerson(lang)
  const BACK = {
    home: portalPaths.portal.home(lang),
    visits: portalPaths.portal.visits(lang),
    record: portalPaths.portal.record(lang),
    details: portalPaths.portal.details(lang),
    book: portalPaths.portal.book(lang),
  } as const
  routes.get(path, () => Promise.resolve(seeOther(BACK.home)), 'portal.view')
  routes.post(
    path,
    async ({ ctx, body }) => {
      const session = sessionOf(ctx)
      const id = parseId(one(body, 'patient'))
      const linked =
        id === null
          ? null
          : await first<{ id: number }>(
              ctx.db,
              `SELECT p.id FROM login_patient lp JOIN patient p ON p.id = lp.patient_id
               WHERE lp.login_id = ?1 AND lp.patient_id = ?2 AND p.archived_at IS NULL
                 AND p.merged_into IS NULL`,
              actorOf(session),
              id,
            )
      if (linked === null) return notFoundIn(ctx, lang)
      await setCurrentPatientStatement(ctx.db, session.id, linked.id).run()
      const back = one(body, 'back')
      // cr-8-sit2-pen-04: own keys only (`in` also finds what every object inherits).
      return seeOther(Object.hasOwn(BACK, back) ? BACK[back as keyof typeof BACK] : BACK.home)
    },
    'portal.view',
  )
}

/** R65, BA-57: a patient login adds a person; the new record is unverified, numbered, linked with
 *  the relationship given and opened. A second self link is refused `self_exists`. */
function registerAddPerson(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.portal.addPerson(lang)
  const page = async (
    ctx: Ctx,
    status: number,
    form: {
      values: FormValues
      errors: FieldError[]
      problem: 'self_exists' | 'token_reused' | 'failed' | null
    },
  ) =>
    portalPage(
      status,
      portalRenderer(ctx).portal.addPerson({
        ...(await portalBase(ctx, sessionOf(ctx), lang)),
        form: { token: freshToken(), ...form },
      }),
    )
  routes.get(
    path,
    ({ ctx }) => page(ctx, 200, { values: {}, errors: [], problem: null }),
    'portal.add_person',
  )
  routes.post(
    path,
    async ({ ctx, body }) => {
      const session = sessionOf(ctx)
      const login = actorOf(session)
      const form = addPersonForm(body, lang)
      // (1.14.0, bug cr-8-sit5-pen-01) A per-client limit with the booking form's allowance,
      // before the field rules.
      const window = limitWindows(ctx.config)['add-person']
      if (!(await takeAttempt(ctx.db, ctx.now, 'add-person', await ctx.client(), window))) {
        return page(ctx, 429, { values: form.values, errors: [], problem: 'failed' })
      }
      if (!form.ok)
        return page(ctx, 422, { values: form.values, errors: form.errors, problem: null })
      const d = form.data
      if (d.rel === 'self') {
        const self = await first<{ id: number }>(
          ctx.db,
          "SELECT id FROM login_patient WHERE login_id = ?1 AND relationship = 'self'",
          login,
        )
        if (self !== null)
          return page(ctx, 409, { values: form.values, errors: [], problem: 'self_exists' })
      }
      // The same form sent twice adds one person.
      if (d.token !== null && !(await takeFormToken(ctx.db, d.token, ctx.now))) {
        return page(ctx, 409, { values: form.values, errors: [], problem: 'token_reused' })
      }
      const actingAdmin = actingAdminOf(session)
      const made = await createPatient(
        ctx.db,
        {
          first_name: d.first,
          last_name: d.last,
          name_key: nameKey(`${d.first}${d.last}`),
          father_name: '',
          national_code: null,
          passport_no: null,
          nationality: '',
          birth_date: d.birth,
          sex: d.sex === '' ? null : d.sex,
          mobile: null,
          landline: null,
          email: null,
          province: '',
          city: '',
          address: '',
          postal_code: '',
          em_name: '',
          em_rel: '',
          em_tel: null,
          insurer: '',
          insurance_no: '',
          supp_insurer: '',
          supp_no: '',
          lang: null,
          referral_source: null,
          referral_name: '',
          verified: 0,
          possible_duplicate: 0,
          consent_at: null,
          consent_by: null,
          created_at: ctx.now,
          created_by: login,
          acting_admin: actingAdmin,
        },
        (number) => [
          linkStatement(ctx.db, {
            login,
            patient: { number },
            relationship: d.rel,
            at: ctx.now,
            by: login,
            actingAdmin,
          }),
          audit(ctx, 'patient_create', { patient: { number } }),
          audit(ctx, 'link_add', { patient: { number }, login }),
          noticeFor(ctx, 'person_added'),
        ],
      )
      await setCurrentPatientStatement(ctx.db, session.id, made.id).run()
      return seeOther(portalPaths.portal.home(lang))
    },
    'portal.add_person',
  )
}

export function registerPortal(routes: RouteTable): void {
  for (const lang of LANGS) {
    registerHome(routes, lang)
    registerSwitch(routes, lang)
    registerAddPerson(routes, lang)
    // cr-8-T23: visits, cancel, details and the change request.
    registerPortalPages(routes, lang)
  }
  // cr-8-T24: booking for one or several linked people.
  registerPortalBook(routes)
}
