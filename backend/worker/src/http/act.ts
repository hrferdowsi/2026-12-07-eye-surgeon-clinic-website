// The admin acting as another user (cr-8-T16; R58, BA-48, BA-49, BA-111; openapi.yaml
// /{plang}/staff/admin/act/, /act/{lid}/, /{plang}/session/act/stop/, P8, P13; architecture section
// 7 "Impersonation", D41). (cr-11-T34) The page looks a login up; only the login's profile starts
// an act. Acting lives in the admin's own session row (`acting_as`, reason, start); auth/sessions.ts
// then presents the acted-as login to every permission and query, and app.ts ends it after 30
// minutes. Start and end are audited (the field name `reason`, never its text, R88).
import {
  cleanText,
  lengthOf,
  one,
  portalPaths,
  toInstant,
  type ActRoleFilter,
  type AdminActVM,
  type AdminProfileVM,
  type CoreLang,
  type FieldError,
  type FormValues,
  type UserRowVM,
} from '@clinic/shared/core'
import { homeOf } from '../access.js'
import { audit } from '../audit.js'
import {
  actReasonStatement,
  actEndStatement,
  actStartStatement,
  findLogins,
  FOUND_LOGINS_MAX,
  loginName,
  profileOf,
} from '../db/index.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import { freshToken, LANGS, notFoundIn, searchAllowed, sessionOf } from './portal-staff.js'
import { profileFacts } from './profile.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { idOf, onlyMethods } from './staff-kit.js'

/** openapi 1.11.0 and R58: `reason` is 5 to 200 code points (cr-8-sit3-functional-3). */
const REASON_MIN = 5
const REASON_MAX = 200
/** openapi /staff/admin/act/: `q` is 2 to 80 code points, or empty beside a role. */
const Q_MIN = 2
const Q_MAX = 80
const ROLE_FILTERS: readonly ActRoleFilter[] = [
  '',
  'patient',
  'doctor',
  'optometrist',
  'assistant',
  'admin',
]

const instant = (seconds: number) => toInstant(new Date(seconds * 1000))

type FoundLogin = Awaited<ReturnType<typeof findLogins>>[number]

function userRow(r: FoundLogin, lang: CoreLang): UserRowVM {
  const record = {
    first: r.self_first,
    last: r.self_last,
    firstEn: r.self_first_en,
    lastEn: r.self_last_en,
  }
  return {
    id: r.id,
    // (cr-8-sit4-functional-2) Own name, else its own record's, else its sign-in.
    ...loginName(lang, lang === 'fa' ? r.name_fa : r.name_en, record, r.sign_in),
    role: r.role,
    title: r.title,
    signIn: r.sign_in,
    email: r.email ?? '',
    status: r.status,
    linked: r.linked === null ? [] : r.linked.split(','),
    createdAt: instant(r.created_at),
    lastSignInAt: r.last_sign_in_at === null ? null : instant(r.last_sign_in_at),
  }
}

type Search = Pick<AdminActVM, 'form' | 'users' | 'more'> & { searched: boolean }

async function actPage(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  search: Search,
): Promise<Response> {
  const chrome = await portalChrome(ctx, sessionOf(ctx), lang)
  const vm: AdminActVM = { chrome, ...search }
  return portalPage(status, portalRenderer(ctx).admin.act(vm))
}

const actForm = (values: FormValues, errors: FieldError[] = []): AdminActVM['form'] => ({
  token: '',
  values,
  errors,
  problem: null,
})

/** R58: never as an admin (the admin's own login included); never as a disabled login. */
const problemOf = (login: { role: string; status: string }): AdminProfileVM['form']['problem'] =>
  login.role === 'admin' ? 'admin' : login.status !== 'active' ? 'disabled' : null

function reasonErrors(reason: string): FieldError[] {
  const length = lengthOf(reason)
  if (length === 0) return [{ field: 'reason', code: 'required' }]
  if (length < REASON_MIN) return [{ field: 'reason', code: 'too_short' }]
  if (length > REASON_MAX) return [{ field: 'reason', code: 'too_long' }]
  return []
}

function searchErrors(q: string, role: string): FieldError[] {
  const errors: FieldError[] = []
  const length = lengthOf(q)
  if (length === 0) {
    if (role === '') errors.push({ field: 'q', code: 'required' })
  } else if (length < Q_MIN) errors.push({ field: 'q', code: 'too_short' })
  else if (length > Q_MAX) errors.push({ field: 'q', code: 'too_long' })
  if (!(ROLE_FILTERS as readonly string[]).includes(role)) {
    errors.push({ field: 'role', code: 'invalid' })
  }
  return errors
}

type Found = NonNullable<Awaited<ReturnType<typeof profileOf>>>

/** (R58, Q12) A login's whole profile with the start form. Each showing is audited. */
async function profilePage(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  found: Found,
  form: { values: FormValues; errors: FieldError[]; problem: AdminProfileVM['form']['problem'] },
): Promise<Response> {
  const [chrome] = await Promise.all([
    portalChrome(ctx, sessionOf(ctx), lang),
    ctx.db.batch([audit(ctx, 'profile_open', { login: found.row.id })]),
  ])
  const vm: AdminProfileVM = {
    chrome,
    profile: profileFacts(found.row, found.linked),
    canAct: problemOf(found.row) === null,
    form: { token: '', ...form },
    // (1.27.10, P12) The one-use token of the "new password" form.
    issue: { token: freshToken() },
  }
  return portalPage(status, portalRenderer(ctx).admin.profile(vm))
}

function register(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.admin.act(lang)
  routes.get(
    path,
    ({ ctx }) => actPage(ctx, lang, 200, { users: [], searched: false, form: actForm({}) }),
    'admin.act',
  )
  // (cr-11, BA-111) The look-up is a POST: nothing typed is in an address or in the audit log.
  routes.post(
    path,
    async ({ ctx, body }) => {
      const q = cleanText(one(body, 'q'))
      const role = one(body, 'role')
      const values: FormValues = { q, role }
      const errors = searchErrors(q, role)
      if (errors.length > 0) {
        return actPage(ctx, lang, 422, {
          users: [],
          searched: false,
          form: actForm(values, errors),
        })
      }
      // (cr-11-T78, Q17)
      if (!(await searchAllowed(ctx))) {
        return actPage(ctx, lang, 429, {
          users: [],
          searched: false,
          form: { ...actForm(values), problem: 'search_limited' },
        })
      }
      const rows = await findLogins(ctx.db, q, role as ActRoleFilter, lang)
      const only = rows.length === 1 ? rows[0] : undefined
      // (DS-121) One result: to its profile.
      if (only !== undefined) return seeOther(`${path}${String(only.id)}/`)
      return actPage(ctx, lang, 200, {
        users: rows.slice(0, FOUND_LOGINS_MAX).map((r) => userRow(r, lang)),
        // (P15; bug cr-11-sit10-functional-1) The page says that more match.
        ...(rows.length > FOUND_LOGINS_MAX ? { more: true } : {}),
        searched: true,
        form: actForm(values),
      })
    },
    'admin.act',
  )
  onlyMethods(routes, path, true)

  const byId = `${path}:lid/`
  const loginOf = async (ctx: Ctx, text: string | undefined) => {
    const id = idOf(text)
    return id === null ? null : profileOf(ctx.db, id)
  }
  routes.get(
    byId,
    async ({ ctx, params }) => {
      const found = await loginOf(ctx, params.lid)
      if (found === null) return notFoundIn(ctx, lang)
      return profilePage(ctx, lang, 200, found, {
        values: {},
        errors: [],
        problem: problemOf(found.row),
      })
    },
    'admin.act',
  )
  routes.post(
    byId,
    async ({ ctx, params, body }) => {
      const found = await loginOf(ctx, params.lid)
      if (found === null) return notFoundIn(ctx, lang)
      const session = sessionOf(ctx)
      const login = found.row
      const reason = cleanText(one(body, 'reason'))
      const values: FormValues = { reason }
      const errors = reasonErrors(reason)
      if (errors.length > 0)
        return profilePage(ctx, lang, 422, found, { values, errors, problem: null })
      const problem = problemOf(login)
      if (problem !== null) return profilePage(ctx, lang, 409, found, { values, errors, problem })
      const [started] = await ctx.db.batch([
        actStartStatement(ctx.db, session.id, login.id, reason, ctx.now),
        audit(ctx, 'act_start', { login: login.id, fields: ['reason'], afterChange: true }),
        // The reason itself, with that line (change request act-reason-audit, migration 0004).
        actReasonStatement(ctx.db, reason),
      ])
      if (started?.meta.changes !== 1) {
        // Disabled or made an admin between the read and the write.
        return profilePage(ctx, lang, 409, found, { values, errors, problem: 'disabled' })
      }
      return seeOther(homeOf(login.role, lang))
    },
    'admin.act',
  )
  onlyMethods(routes, byId, true)

  // P13: "stop" ends the act, audited; without an act it changes nothing. Either way the admin's
  // home (/staff/ sends a non-admin to its own home).
  const stop = portalPaths.actStop(lang)
  routes.get(stop, () => Promise.resolve(seeOther(portalPaths.staff.home(lang))), 'signed-in')
  routes.post(
    stop,
    async ({ ctx }) => {
      const session = sessionOf(ctx)
      if (session.actingAs === null) return seeOther(homeOf(session.role, lang))
      await ctx.db.batch([
        actEndStatement(ctx.db, session.id),
        audit({ ...ctx, session: { ...session, actingAs: null } }, 'act_end', {
          login: session.actingAs,
          afterChange: true,
        }),
      ])
      return seeOther(portalPaths.admin.home(lang))
    },
    'signed-in',
  )
  onlyMethods(routes, stop, true)
}

export function registerAct(routes: RouteTable): void {
  for (const lang of LANGS) register(routes, lang)
}
