// Links between logins and records, and staff-issued one-time passwords (cr-8-T11; openapi.yaml
// /{plang}/staff/patients/{pid}/links/, /{plang}/staff/logins/{lid}/password/; P8, P9, P12, P13,
// P14; R54, R65, R66; BA-43, BA-47, BA-57, BA-58). The once-only answers (own_login, new_login,
// a reissued password) are the 200 answer to the POST; sent again with their token they answer
// 409 `token_reused` and show no password; a GET of the password path is a 303 (P12).
import {
  formToken,
  one,
  parseId,
  portalPaths,
  RELATIONSHIPS,
  type CoreLang,
  type FieldError,
  type LinkVM,
  type LoginStatus,
  type Relationship,
  type RecordSection,
} from '@clinic/shared/core'
import { allows } from '../access.js'
import { audit } from '../audit.js'
import {
  first,
  hasSelfLink,
  linkStatement,
  linksOfPatient,
  loginById,
  takeFormToken,
  unlinkStatement,
  type LinkRow,
  type PatientRow,
} from '../db/index.js'
import {
  newLoginWithOtp,
  newOneTime,
  patientLoginByTyped,
  reissueStatements,
  selfLinkEmailStatements,
} from '../records/links.js'
import { usersWithForm } from './admin-reports.js'
import { isLive, recordOf, recordPage } from './patients.js'
import {
  actingAdminOf,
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

type LinksProblem = 'self_exists' | 'already_linked' | 'token_reused'

/** R84's statuses as far as this task knows them: disabled, waiting for its first password, or
 *  active. (`locked` is computed from attempts by the users table, cr-8-T38.) */
const statusOf = (l: { status: string; must_change: number }): LoginStatus =>
  l.status === 'disabled' ? 'disabled' : l.must_change === 1 ? 'must_change' : 'active'

function linkVMs(ctx: Ctx, rows: LinkRow[]): LinkVM[] {
  const role = sessionOf(ctx).role
  return rows.map((l) => ({
    login: { id: l.login_id, signIn: l.sign_in, email: l.email ?? '', status: statusOf(l) },
    relationship: l.relationship as Relationship,
    // R54: an assistant issues one only to a patient login; an admin to any.
    canIssuePassword:
      allows(role, 'logins.issue_otp') && (l.role === 'patient' || role === 'admin'),
  }))
}

async function linksPage(
  ctx: Ctx,
  lang: CoreLang,
  p: PatientRow,
  status = 200,
  form: {
    values?: Record<string, string>
    errors?: FieldError[]
    problem?: LinksProblem | null
  } = {},
): Promise<Response> {
  const [rows, self] = await Promise.all([linksOfPatient(ctx.db, p.id), hasSelfLink(ctx.db, p.id)])
  const canEdit = allows(sessionOf(ctx).role, 'links.edit')
  const body: RecordSection = {
    section: 'links',
    links: linkVMs(ctx, rows),
    canEdit,
    canGiveOwnLogin: canEdit && !self,
    form: {
      token: freshToken(),
      values: form.values ?? {},
      errors: form.errors ?? [],
      problem: form.problem ?? null,
    },
  }
  return recordPage(ctx, lang, p, body, status)
}

/** R66: a new login whose sign-in is the record's number, with a self link, in one batch; the
 *  once-only page shows the password. `kind`: `own` (give own login) or `desk` (new login). */
async function newSelfLogin(
  ctx: Ctx,
  lang: CoreLang,
  p: PatientRow,
  kind: 'own' | 'desk',
): Promise<Response> {
  const session = sessionOf(ctx)
  // The number is already some login's sign-in (an own login given before): one self link only.
  const taken = await first<{ id: number }>(
    ctx.db,
    'SELECT id FROM login WHERE sign_in = ?1',
    p.number,
  )
  if (taken !== null || (await hasSelfLink(ctx.db, p.id))) {
    return linksPage(ctx, lang, p, 409, { problem: 'self_exists' })
  }
  const otp = await newOneTime(ctx.now, ctx.staffKey)
  const actor = actorOf(session)
  await ctx.db.batch([
    newLoginWithOtp(ctx.db, otp, {
      signIn: p.number,
      // cr-8-sit3-functional-2 (R50): the record's email, when no other login holds it.
      email: p.email,
      emailIfFree: true,
      role: 'patient',
      nameFa: '',
      nameEn: '',
      at: ctx.now,
      by: actor,
    }),
    linkStatement(ctx.db, {
      login: { signIn: p.number },
      patient: p.id,
      relationship: 'self',
      at: ctx.now,
      by: actor,
      actingAdmin: actingAdminOf(session),
    }),
    audit(ctx, 'login_create', { patient: p.id, login: { signIn: p.number } }),
    audit(ctx, 'link_add', { patient: p.id, login: { signIn: p.number } }),
  ])
  const back = portalPaths.staff.section(lang, p.id, 'links')
  return oneTimePage(ctx, lang, kind, p.number, otp, back)
}

function registerLinkSection(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.staff.section(lang, 0, 'links').replace('/0/', '/:pid/')
  routes.get(
    path,
    async ({ ctx, params }) => {
      const p = await recordOf(ctx, params.pid)
      if (p === null) return notFoundIn(ctx, lang)
      if (p.merged_into !== null) {
        return seeOther(portalPaths.staff.section(lang, p.merged_into, 'links'))
      }
      return linksPage(ctx, lang, p)
    },
    'patients.open',
  )

  routes.post(
    path,
    async ({ ctx, params, body }) => {
      const session = sessionOf(ctx)
      const p = await recordOf(ctx, params.pid)
      if (!isLive(p)) return notFoundIn(ctx, lang)
      const op = one(body, 'op')
      const token = formToken(body)
      const back = seeOther(portalPaths.staff.section(lang, p.id, 'links'))

      if (op === 'own_login' || op === 'new_login') {
        // P12: the once-only answer, sent again with its token, shows no password.
        if (token !== null && !(await takeFormToken(ctx.db, token, ctx.now))) {
          return linksPage(ctx, lang, p, 409, { problem: 'token_reused' })
        }
        return newSelfLogin(ctx, lang, p, op === 'own_login' ? 'own' : 'desk')
      }

      if (op === 'add') {
        const typed = one(body, 'login')
        const relRaw = one(body, 'rel')
        const rel = RELATIONSHIPS.find((r) => r === relRaw)
        const values = { login: typed, rel: relRaw }
        if (typed === '' || rel === undefined) {
          const errors: FieldError[] = []
          if (typed === '') errors.push({ field: 'login', code: 'required' })
          if (rel === undefined) errors.push({ field: 'rel', code: 'required' })
          return linksPage(ctx, lang, p, 422, { values, errors })
        }
        const login = await patientLoginByTyped(ctx.db, typed)
        // (1.15.0, bug cr-8-sit7-accessibility-4) No such patient login: the form again with the
        // typed value and the error beside the field, not a 404 page.
        if (login === null) {
          return linksPage(ctx, lang, p, 422, {
            values,
            errors: [{ field: 'login', code: 'invalid' }],
          })
        }
        const links = await linksOfPatient(ctx.db, p.id)
        if (links.some((l) => l.login_id === login.id)) {
          return linksPage(ctx, lang, p, 409, { values, problem: 'already_linked' })
        }
        if (rel === 'self') {
          const loginSelf = await first<{ id: number }>(
            ctx.db,
            "SELECT id FROM login_patient WHERE login_id = ?1 AND relationship = 'self'",
            login.id,
          )
          if (loginSelf !== null || links.some((l) => l.relationship === 'self')) {
            return linksPage(ctx, lang, p, 409, { values, problem: 'self_exists' })
          }
        }
        await ctx.db.batch([
          linkStatement(ctx.db, {
            login: login.id,
            patient: p.id,
            relationship: rel,
            at: ctx.now,
            by: actorOf(session),
            actingAdmin: actingAdminOf(session),
          }),
          ...(rel === 'self' ? selfLinkEmailStatements(ctx, login.id, p.id) : []),
          audit(ctx, 'link_add', { patient: p.id, login: login.id }),
          noticeFor(ctx, 'account_linked'),
        ])
        return back
      }

      if (op === 'remove') {
        const loginId = parseId(one(body, 'login'))
        const links = await linksOfPatient(ctx.db, p.id)
        if (loginId === null || !links.some((l) => l.login_id === loginId)) {
          return notFoundIn(ctx, lang)
        }
        await ctx.db.batch([
          unlinkStatement(ctx.db, loginId, p.id),
          audit(ctx, 'link_remove', { patient: p.id, login: loginId }),
          noticeFor(ctx, 'unlinked'),
        ])
        return back
      }

      return linksPage(ctx, lang, p, 422, { errors: [{ field: 'op', code: 'required' }] })
    },
    'links.edit',
  )
  onlyMethods(routes, path, true)
}

function registerIssue(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.staff.loginPassword(lang, 0).replace('/0/', '/:lid/')
  routes.get(path, () => Promise.resolve(seeOther(portalPaths.staff.home(lang))), 'signed-in')
  routes.post(
    path,
    async ({ ctx, params, body }) => {
      const session = sessionOf(ctx)
      const lid = idOf(params.lid)
      const login = lid === null ? null : await loginById(ctx.db, lid)
      if (login === null) return notFoundIn(ctx, lang)
      // R54: an assistant issues to patient logins only; never to the acted-as login (P13).
      if (login.role !== 'patient' && session.role !== 'admin') return forbiddenIn(ctx, lang)
      if (session.actingAs !== null && session.actingAs === login.id) return forbiddenIn(ctx, lang)
      const firstRecord = await first<{ id: number }>(
        ctx.db,
        'SELECT patient_id AS id FROM login_patient WHERE login_id = ?1 ORDER BY id LIMIT 1',
        login.id,
      )
      const record = firstRecord === null ? null : await recordOf(ctx, String(firstRecord.id))
      // (1.18.0, bug cr-8-sit10-mobile-3) Sent from the users table (`from=users`, the admin's
      // page): its 422 is the users page with that row's form open.
      const fromUsers = one(body, 'from') === 'users' && session.role === 'admin'
      const again = async (status: number, form: Parameters<typeof linksPage>[4]) =>
        record === null
          ? seeOther(portalPaths.staff.home(lang))
          : linksPage(ctx, lang, record, status, form)
      // (1.13.0, change request issue-password-which-login) Both answers name the login the form
      // was for, so the page opens only that account's form.
      const values = { login: String(login.id) }
      // BA-43: only with the "I checked who this is" tick.
      if (one(body, 'checked') !== 'yes') {
        const errors: FieldError[] = [{ field: 'checked', code: 'required' }]
        if (fromUsers)
          return usersWithForm(ctx, lang, 422, { token: '', values, errors, problem: null })
        return again(422, { values, errors })
      }
      const token = formToken(body)
      if (token !== null && !(await takeFormToken(ctx.db, token, ctx.now))) {
        return again(409, { values, problem: 'token_reused' })
      }
      const otp = await newOneTime(ctx.now, ctx.staffKey)
      // One batch: the new hash, every session of the login ended, the audit line naming the issuer.
      await ctx.db.batch([
        ...reissueStatements(ctx.db, login.id, otp),
        audit(ctx, 'otp_issue', { login: login.id }),
      ])
      const back =
        record === null
          ? portalPaths.admin.users(lang)
          : portalPaths.staff.section(lang, record.id, 'links')
      const signIn = login.role === 'patient' ? login.sign_in : (login.email ?? login.sign_in)
      return oneTimePage(ctx, lang, 'reset', signIn, otp, back)
    },
    'logins.issue_otp',
  )
  onlyMethods(routes, path, true)
}

export function registerLinks(routes: RouteTable): void {
  for (const lang of LANGS) {
    registerLinkSection(routes, lang)
    registerIssue(routes, lang)
  }
}
