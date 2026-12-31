// The patient portal's people (cr-8-T11; openapi.yaml /{plang}/portal/, /{plang}/portal/switch/,
// /{plang}/portal/people/new/; P8, P9, P12; R65, R86; BA-57). Every query joins `login_patient`
// on the acting login, so a record not linked to it is never read (P9: 404). The open record is
// kept in the session (`session.current_patient`), never in an address. (cr-8-T23) The home also
// shows the questions waiting, the next step and the satisfaction prompt; the visits and details
// pages are in portal-pages.ts.
import { instantAt } from '@clinic/backend/pure'
import {
  addPersonForm,
  cleanText,
  lengthOf,
  nameKey,
  one,
  parseId,
  portalPaths,
  tehranDate,
  toInstant,
  type CoreLang,
  type FieldError,
  type FormBody,
  type FormValues,
  type PathwayStage,
  type PersonCardVM,
  type PortalBaseVM,
  type PortalHomeVM,
  type PortalVisitRowVM,
  type Relationship,
  type StaffRef,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import type { PortalSession } from '../auth/sessions.js'
import {
  allArchived,
  currentPatientOf,
  doctors,
  first,
  homeExtras,
  isRemovedLogin,
  linkStatement,
  loginById,
  loginKept,
  loginsByIds,
  mustHold,
  nextVisitOf,
  oldestQuestion,
  patientsOfLogin,
  satisfactionStatement,
  seenVisitOf,
  setCurrentPatientStatement,
  takeFormToken,
  wasNotHeld,
} from '../db/index.js'
import { doctorRef } from '../diary/index.js'
import { limitWindows, takeAttempt } from '../limits.js'
import { latestSharedOf } from '../notes/index.js'
import { createPatient, randomPatientNumber } from '../records/index.js'
import { selfLinkEmailStatements } from '../records/links.js'
import { cardsFor } from './home.js'
import { servicesOf } from './online.js'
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
import { authorOf } from './admin.js'
import { registerPortalBook } from './portal-book.js'
import { registerPortalPages, visitRowVM } from './portal-pages.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { onlyMethods } from './staff-kit.js'

/** R96: seen visits at or after this time are asked about (`portal.satisfaction_days`, 14). */
const satisfactionSince = (ctx: Ctx): number =>
  ctx.now - ctx.config.portal.satisfaction_days * 86_400

/** R96: what one answer may hold. */
const ANSWERS: readonly string[] = ['good', 'could_be_better', 'poor']
const COMMENT_MAX = 300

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

/** (contract 1.27.9, bug cr-11-sit2-functional-3-03) The hidden `record` of a form on the open
 *  record: true when the page was drawn for another one, or names it unreadably. It is only ever
 *  compared with the open record, so nothing is told about any other. Absent: the open record. */
export function namesAnotherRecord(body: FormBody, open: number): boolean {
  return Object.hasOwn(body, 'record') && parseId(one(body, 'record')) !== open
}

/** The home (R86); `status` is 200, or 409 and 422 for a satisfaction answer not stored. */
async function home(ctx: Ctx, lang: CoreLang, status = 200): Promise<Response> {
  const session = sessionOf(ctx)
  const base = await portalBase(ctx, session, lang)
  const open = base.open
  const [visit, extras, archived, cals, shared, waiting, services] = await Promise.all([
    open === null ? Promise.resolve(null) : nextVisitOf(ctx.db, open.id, ctx.now),
    open === null
      ? Promise.resolve(null)
      : homeExtras(ctx.db, open.id, satisfactionSince(ctx), tehranDate(instantAt(ctx.now))),
    open === null ? allArchived(ctx.db, actorOf(session)) : Promise.resolve(false),
    doctors(ctx.db),
    open === null ? Promise.resolve(null) : latestSharedOf(ctx.db, open.id),
    open === null ? Promise.resolve(null) : oldestQuestion(ctx.db, open.id),
    servicesOf(ctx, 'portal', lang),
  ])
  // (1.20.0, DS-89, BA-89) The oldest waiting question, of the open record only.
  let question: PortalHomeVM['question'] = null
  if (waiting !== null) {
    const people = await loginsByIds(ctx.db, [waiting.author])
    const author = authorOf(new Map(people.map((p) => [p.id, p])), lang, waiting.author, null).login
    if (!('patient' in author)) {
      question = { text: waiting.text, author, askedAt: instant(waiting.created_at) }
    }
  }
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
    !ctx.config.portal.satisfaction ||
    extras?.seen_id == null ||
    extras.seen_at === null ||
    seenDoctor === undefined
      ? null
      : {
          bookingId: extras.seen_id,
          startsAt: instant(extras.seen_at),
          doctor: doctorRef(ctx.config, seenDoctor, lang),
        }
  // (1.15.0, DS-82, bug cr-8-sit7-functional-5) The newest shared note for the record card.
  const latestShared: PortalHomeVM['latestShared'] =
    shared === null
      ? null
      : {
          heading: shared.heading,
          author: {
            id: shared.author,
            name: (lang === 'fa' ? shared.name_fa : shared.name_en) || shared.sign_in,
            role: shared.role === 'patient' ? 'doctor' : (shared.role as StaffRef['role']),
            title: shared.title,
          },
          sharedAt: instant(shared.shared_at),
        }
  return portalPage(
    status,
    portalRenderer(ctx).portal.home({
      ...base,
      allArchived: archived,
      next,
      questionsWaiting: waiting?.n ?? 0,
      question,
      nextStep,
      satisfaction,
      latestShared,
      // (cr-11, Q9, R98) The only count of a patient's cards is the questions waiting.
      cards: cardsFor('patient', { messages: waiting?.n ?? 0 }),
      switches: services.switches,
    }),
  )
}

function registerHome(routes: RouteTable, lang: CoreLang): void {
  routes.get(portalPaths.portal.home(lang), ({ ctx }) => home(ctx, lang), 'portal.view')
}

/** R96, BA-87 (cr-8-T39 part 1; bug cr-8-sit7-functional-2): one answer per seen visit of a
 *  linked record within `satisfaction_days`. 404 for any other booking (or the question turned
 *  off), 409 `already_answered`, 422 for no answer or a comment over 300 characters (the home
 *  again); stored with the booking's doctor, audited, notice `thanks`, 303 to the home. Read only
 *  by the admin (cr-8-T39 part 2). */
function registerSatisfaction(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.portal.satisfaction(lang)
  routes.get(
    path,
    () => Promise.resolve(seeOther(portalPaths.portal.home(lang))),
    'portal.satisfaction',
  )
  routes.post(
    path,
    async ({ ctx, body }) => {
      const login = actorOf(sessionOf(ctx))
      const since = satisfactionSince(ctx)
      const id = parseId(one(body, 'booking'))
      const seen =
        id === null || !ctx.config.portal.satisfaction
          ? null
          : await seenVisitOf(ctx.db, login, id, since)
      if (seen === null) return notFoundIn(ctx, lang)
      if (seen.answered === 1) return home(ctx, lang, 409)
      const answer = one(body, 'answer')
      const comment = cleanText(one(body, 'comment'), true)
      if (!ANSWERS.includes(answer) || lengthOf(comment) > COMMENT_MAX) return home(ctx, lang, 422)
      const [stored] = await ctx.db.batch([
        satisfactionStatement(ctx.db, {
          login,
          booking: seen.id,
          answer,
          comment,
          at: ctx.now,
          since,
        }),
        audit(ctx, 'satisfaction_answer', { patient: { booking: seen.id }, afterChange: true }),
      ])
      // Answered meanwhile (two sends at once): the guard stored nothing.
      if (stored?.meta.changes !== 1) return home(ctx, lang, 409)
      await noticeFor(ctx, 'thanks').run()
      return seeOther(portalPaths.portal.home(lang))
    },
    'portal.satisfaction',
  )
  onlyMethods(routes, path, true)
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
                 AND p.merged_into IS NULL AND p.deleted_at IS NULL`,
              actorOf(session),
              id,
            )
      if (linked === null) return notFoundIn(ctx, lang)
      const [set] = await ctx.db.batch([setCurrentPatientStatement(ctx.db, session.id, linked.id)])
      // Deleted since it was read (Q11 d): nothing is opened.
      if (set?.meta.changes === 0) return notFoundIn(ctx, lang)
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
      const form = addPersonForm(body, lang, tehranDate(instantAt(ctx.now)))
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
      // (contract 1.27.11, Q11 d) The login may have been removed by a deletion since the session
      // was read, or have added itself meanwhile: then no record, number or history line is left.
      const requires = [
        mustHold(ctx.db, loginKept('?1'), login),
        ...(d.rel === 'self'
          ? [
              mustHold(
                ctx.db,
                `NOT EXISTS (SELECT 1 FROM login_patient WHERE login_id = ?1
                   AND relationship = 'self')`,
                login,
              ),
            ]
          : []),
      ]
      const adding = createPatient(
        ctx.db,
        {
          first_name: d.first,
          last_name: d.last,
          name_key: nameKey(`${d.first}${d.last}`),
          first_name_en: d.firstEn,
          last_name_en: d.lastEn,
          name_key_en: nameKey(`${d.firstEn}${d.lastEn}`),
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
          em_first: '',
          em_last: '',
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
          // (cr-11-T4, Q13 a) A login adding itself: its email goes on the new record.
          ...(d.rel === 'self' ? selfLinkEmailStatements(ctx, login, { number }) : []),
          audit(ctx, 'patient_create', { patient: { number } }),
          audit(ctx, 'link_add', { patient: { number }, login }),
          noticeFor(ctx, 'person_added'),
        ],
        randomPatientNumber,
        requires,
      )
      const made = await adding.catch((err: unknown) => {
        if (wasNotHeld(err)) return null
        throw err
      })
      if (made === null) {
        const current = await loginById(ctx.db, login)
        return current === null || isRemovedLogin(current)
          ? notFoundIn(ctx, lang)
          : page(ctx, 409, { values: form.values, errors: [], problem: 'self_exists' })
      }
      await setCurrentPatientStatement(ctx.db, session.id, made.id).run()
      return seeOther(portalPaths.portal.home(lang))
    },
    'portal.add_person',
  )
}

export function registerPortal(routes: RouteTable): void {
  for (const lang of LANGS) {
    registerHome(routes, lang)
    registerSatisfaction(routes, lang)
    registerSwitch(routes, lang)
    registerAddPerson(routes, lang)
    // cr-8-T23: visits, cancel, details and the change request.
    registerPortalPages(routes, lang)
  }
  // cr-8-T24: booking for one or several linked people.
  registerPortalBook(routes)
}
