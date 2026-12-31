// Links between logins and records, and staff-issued one-time passwords (cr-8-T11; openapi.yaml
// /{plang}/staff/patients/{pid}/links/, /{plang}/staff/logins/{lid}/password/; P8, P9, P12, P13,
// P14; R54, R65, R66; BA-43, BA-47, BA-57, BA-58). The once-only answers (own_login, new_login,
// a reissued password) are the 200 answer to the POST; sent again with their token they answer
// 409 `token_reused` and show no password; a GET of the password path is a 303 (P12).
import {
  formToken,
  one,
  parseId,
  pickSent,
  portalPaths,
  RELATIONSHIPS,
  type CoreLang,
  type FieldError,
  type LinkVM,
  type LoginStatus,
  type LoginSuggestionVM,
  type PickVM,
  type Relationship,
  type RecordSection,
} from '@clinic/shared/core'
import { allows } from '../access.js'
import { audit } from '../audit.js'
import {
  first,
  hasSelfLink,
  isLiveRecord,
  isRemovedLogin,
  linkStatement,
  linksOfPatient,
  loginById,
  loginChoice,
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
import { emptyPick, loginPick } from './pick.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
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
  const [, linked] = await ctx.db.batch([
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
      unlessSelfLinked: p.id,
    }),
    // Only for the login made just above; its audit lines only for the link made.
    linkStatement(ctx.db, {
      afterChange: true,
      onlyIfFree: true,
      login: { signIn: p.number },
      patient: p.id,
      relationship: 'self',
      at: ctx.now,
      by: actor,
      actingAdmin: actingAdminOf(session),
    }),
    audit(ctx, 'login_create', { patient: p.id, login: { signIn: p.number }, afterChange: true }),
    audit(ctx, 'link_add', { patient: p.id, login: { signIn: p.number }, afterChange: true }),
  ])
  // (bug cr-11-sit2-pen-01) Another request made the self link first: no password is shown.
  // (bug cr-11-sit4-pen-01) Or the record was deleted: nothing was written.
  if (linked?.meta.changes !== 1) {
    if (!(await isLiveRecord(ctx.db, p.id))) return notFoundIn(ctx, lang)
    return linksPage(ctx, lang, p, 409, { problem: 'self_exists' })
  }
  const back = portalPaths.staff.section(lang, p.id, 'links')
  return oneTimePage(ctx, lang, kind, p.number, otp, back)
}

/** Why this link cannot be made, by the links that stand now; null when it can (R65). */
async function linkRefusal(
  ctx: Ctx,
  p: PatientRow,
  loginId: number,
  rel: Relationship,
): Promise<'already_linked' | 'self_exists' | null> {
  const links = await linksOfPatient(ctx.db, p.id)
  if (links.some((l) => l.login_id === loginId)) return 'already_linked'
  if (rel !== 'self') return null
  const loginSelf = await first<{ id: number }>(
    ctx.db,
    "SELECT id FROM login_patient WHERE login_id = ?1 AND relationship = 'self'",
    loginId,
  )
  return loginSelf !== null || links.some((l) => l.relationship === 'self') ? 'self_exists' : null
}

/** True when the record is no longer live or the login is removed: what names them is 404. */
async function gone(ctx: Ctx, patient: number, loginId: number): Promise<boolean> {
  const [live, login] = await Promise.all([
    isLiveRecord(ctx.db, patient),
    loginById(ctx.db, loginId),
  ])
  return !live || login === null || isRemovedLogin(login)
}

/** The rules of linking a patient login to a record (R65): one link a login and record, one self
 *  link a record and a login. Null when the link was made (audited, notice `account_linked`);
 *  `gone` when the record or the login was deleted meanwhile (404). */
async function addLink(
  ctx: Ctx,
  p: PatientRow,
  loginId: number,
  rel: Relationship,
): Promise<'already_linked' | 'self_exists' | 'gone' | null> {
  const session = sessionOf(ctx)
  // Read first, so that a refused request writes nothing at all. The insert holds the same rules
  // itself (bug cr-11-sit2-pen-01): of two requests at the same moment one writes no row.
  const refused = await linkRefusal(ctx, p, loginId, rel)
  if (refused !== null) return refused
  const [made] = await ctx.db.batch([
    linkStatement(ctx.db, {
      login: loginId,
      patient: p.id,
      relationship: rel,
      at: ctx.now,
      by: actorOf(session),
      actingAdmin: actingAdminOf(session),
      onlyIfFree: true,
    }),
    audit(ctx, 'link_add', { patient: p.id, login: loginId, afterChange: true }),
    ...(rel === 'self' ? selfLinkEmailStatements(ctx, loginId, p.id) : []),
  ])
  if (made?.meta.changes !== 1) {
    if (await gone(ctx, p.id, loginId)) return 'gone'
    return (await linkRefusal(ctx, p, loginId, rel)) ?? 'already_linked'
  }
  await noticeFor(ctx, 'account_linked').run()
  return null
}

/** (cr-11-T81, Q16, R65) "Link this record to another account": the login is chosen with a look-up
 *  and linked by the same rules as `add` on the links section. */
function registerLinkNew(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.staff.linkLogin(lang, 0).replace('/0/', '/:pid/')
  const page = async (
    ctx: Ctx,
    p: PatientRow,
    status: number,
    login: PickVM<LoginSuggestionVM>,
    form: {
      values?: Record<string, string>
      errors?: FieldError[]
      problem?: 'self_exists' | 'already_linked' | 'search_limited' | null
    } = {},
  ) => {
    const chrome = await portalChrome(ctx, sessionOf(ctx), lang)
    return portalPage(
      status,
      portalRenderer(ctx).staffPortal.linkLogin({
        chrome,
        patient: {
          id: p.id,
          number: p.number,
          first: p.first_name,
          last: p.last_name,
          firstEn: p.first_name_en,
          lastEn: p.last_name_en,
        },
        login,
        form: {
          token: '',
          values: form.values ?? {},
          errors: form.errors ?? [],
          problem: form.problem ?? null,
        },
      }),
    )
  }
  routes.get(
    path,
    async ({ ctx, params }) => {
      const p = await recordOf(ctx, params.pid)
      if (p === null) return notFoundIn(ctx, lang)
      if (p.merged_into !== null) {
        return seeOther(portalPaths.staff.linkLogin(lang, p.merged_into))
      }
      return page(ctx, p, 200, emptyPick())
    },
    'links.edit',
  )
  routes.post(
    path,
    async ({ ctx, params, body }) => {
      const p = await recordOf(ctx, params.pid)
      if (!isLive(p)) return notFoundIn(ctx, lang)
      const sent = pickSent(body, 'login')
      const relRaw = one(body, 'rel')
      const rel = RELATIONSHIPS.find((r) => r === relRaw)
      const values: Record<string, string> = rel === undefined ? {} : { rel }
      const typed =
        sent.act === 'find' || sent.act === 'clear' || sent.value === ''
          ? null
          : await patientLoginByTyped(ctx.db, sent.value)
      const chosen = typed === null ? null : await loginChoice(ctx.db, typed.id, lang)
      if (chosen !== null) values.login = chosen.signIn

      // Q16: `find`, `pick` and `clear` save nothing and check no other field.
      if (sent.act !== null) {
        const { pick, limited } = await loginPick(ctx, lang, sent, chosen, sent.act === 'find')
        if (limited) return page(ctx, p, 429, pick, { values, problem: 'search_limited' })
        return page(ctx, p, 200, pick, { values })
      }

      const errors: FieldError[] = []
      if (sent.error !== null) errors.push({ field: 'login', code: sent.error })
      else if (sent.value === '') errors.push({ field: 'login', code: 'required' })
      else if (chosen === null) errors.push({ field: 'login', code: 'invalid' })
      if (rel === undefined) errors.push({ field: 'rel', code: 'required' })
      if (chosen === null || rel === undefined) {
        const search = sent.error === 'choose'
        const { pick, limited } = await loginPick(ctx, lang, sent, chosen, search)
        if (limited) return page(ctx, p, 429, pick, { values, problem: 'search_limited' })
        return page(ctx, p, 422, pick, { values, errors })
      }
      const problem = await addLink(ctx, p, chosen.id, rel)
      if (problem === 'gone') return notFoundIn(ctx, lang)
      if (problem !== null) {
        return page(ctx, p, 409, emptyPick(sent.q, chosen), { values, problem })
      }
      return seeOther(portalPaths.staff.section(lang, p.id, 'links'))
    },
    'links.edit',
  )
  onlyMethods(routes, path, true)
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
        const problem = await addLink(ctx, p, login.id, rel)
        if (problem === 'gone') return notFoundIn(ctx, lang)
        return problem === null ? back : linksPage(ctx, lang, p, 409, { values, problem })
      }

      if (op === 'remove') {
        const loginId = parseId(one(body, 'login'))
        const links = await linksOfPatient(ctx.db, p.id)
        if (loginId === null || !links.some((l) => l.login_id === loginId)) {
          return notFoundIn(ctx, lang)
        }
        const [removed] = await ctx.db.batch([
          unlinkStatement(ctx.db, loginId, p.id),
          audit(ctx, 'link_remove', { patient: p.id, login: loginId, afterChange: true }),
        ])
        // Removed meanwhile, by another request or a deletion: no line and no notice.
        if (removed?.meta.changes !== 1) return notFoundIn(ctx, lang)
        await noticeFor(ctx, 'unlinked').run()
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
  // (contract 1.27.11, Q11 e; bug cr-11-sit4-functional-06) A removed login's address is 404.
  const loginAt = async (ctx: Ctx, param: string | undefined) => {
    const lid = idOf(param)
    const login = lid === null ? null : await loginById(ctx.db, lid)
    return login === null || isRemovedLogin(login) ? null : login
  }
  routes.get(
    path,
    async ({ ctx, params }) => {
      const lid = idOf(params.lid)
      const login = lid === null ? null : await loginById(ctx.db, lid)
      return login !== null && isRemovedLogin(login)
        ? notFoundIn(ctx, lang)
        : seeOther(portalPaths.staff.home(lang))
    },
    'signed-in',
  )
  routes.post(
    path,
    async ({ ctx, params, body }) => {
      const session = sessionOf(ctx)
      const login = await loginAt(ctx, params.lid)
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
      // (1.27.10, bug cr-11-sit3-functional-3-01) Every page with the form sends a token: none, or a
      // used one (reload, "back"), shows no password and ends no session. The users table and a
      // staff login, which has no record, answer with the users page (the admin's).
      if (token === null || !(await takeFormToken(ctx.db, token, ctx.now))) {
        if (fromUsers || (record === null && session.role === 'admin')) {
          const form = { token: '', values, errors: [], problem: null }
          return usersWithForm(ctx, lang, 409, form, login.id)
        }
        return again(409, { values, problem: 'token_reused' })
      }
      const otp = await newOneTime(ctx.now, ctx.staffKey)
      // One batch: the new hash, the audit line naming the issuer, every session of the login ended.
      const [write, ...ends] = reissueStatements(ctx.db, login.id, otp)
      if (write === undefined) throw new Error('otp_issue: no statement')
      const [written] = await ctx.db.batch([
        write,
        audit(ctx, 'otp_issue', { login: login.id, afterChange: true }),
        ...ends,
      ])
      // The login was removed meanwhile (Q11 d): no password is shown.
      if (written?.meta.changes !== 1) return notFoundIn(ctx, lang)
      const back =
        record === null
          ? portalPaths.admin.users(lang)
          : portalPaths.staff.section(lang, record.id, 'links')
      const signIn = login.role === 'patient' ? login.sign_in : (login.email ?? login.sign_in)
      const name = lang === 'fa' ? login.name_fa : login.name_en
      const owner = login.role === 'patient' ? undefined : name
      return oneTimePage(ctx, lang, 'reset', signIn, otp, back, owner)
    },
    'logins.issue_otp',
  )
  onlyMethods(routes, path, true)
}

export function registerLinks(routes: RouteTable): void {
  for (const lang of LANGS) {
    registerLinkSection(routes, lang)
    registerLinkNew(routes, lang)
    registerIssue(routes, lang)
  }
}
