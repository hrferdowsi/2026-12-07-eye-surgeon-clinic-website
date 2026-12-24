// The admin acting as another user (cr-8-T16; R58, BA-48, BA-49; openapi.yaml
// /{plang}/staff/admin/act/, /{plang}/session/act/stop/, P8, P13; architecture section 7
// "Impersonation", D41). Acting lives in the admin's own session row (`acting_as`, reason, start);
// auth/sessions.ts then presents the acted-as login to every permission and query, and app.ts ends
// it after 30 minutes. Start and end are audited (the field name `reason`, never its text, R88).
import {
  cleanText,
  lengthOf,
  one,
  parseId,
  portalPaths,
  toInstant,
  type AdminActVM,
  type CoreLang,
  type FieldError,
  type FormValues,
  type UserRowVM,
} from '@clinic/shared/core'
import { homeOf } from '../access.js'
import { audit } from '../audit.js'
import {
  actableLogins,
  actReasonStatement,
  actEndStatement,
  actStartStatement,
  displayName,
  loginById,
  type ActableLoginRow,
} from '../db/index.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import { LANGS, notFoundIn, sessionOf } from './portal-staff.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { onlyMethods } from './staff-kit.js'

/** P15: the list shows at most this many logins. */
const LIST_MAX = 50
/** openapi 1.11.0 and R58: `reason` is 5 to 200 code points (cr-8-sit3-functional-3). */
const REASON_MIN = 5
const REASON_MAX = 200

const instant = (seconds: number) => toInstant(new Date(seconds * 1000))

function userRow(r: ActableLoginRow, lang: CoreLang): UserRowVM {
  return {
    id: r.id,
    // (cr-8-sit4-functional-2) Own name, else its own record's, else its sign-in.
    name: displayName(r, lang),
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

async function actPage(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  form: { values: FormValues; errors: FieldError[]; problem: AdminActVM['form']['problem'] },
): Promise<Response> {
  const [chrome, rows] = await Promise.all([
    portalChrome(ctx, sessionOf(ctx), lang),
    actableLogins(ctx.db, LIST_MAX),
  ])
  const vm: AdminActVM = {
    chrome,
    users: rows.map((r) => userRow(r, lang)),
    form: { token: '', ...form },
  }
  return portalPage(status, portalRenderer(ctx).admin.act(vm))
}

function reasonErrors(reason: string): FieldError[] {
  const length = lengthOf(reason)
  if (length === 0) return [{ field: 'reason', code: 'required' }]
  if (length < REASON_MIN) return [{ field: 'reason', code: 'too_short' }]
  if (length > REASON_MAX) return [{ field: 'reason', code: 'too_long' }]
  return []
}

function register(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.admin.act(lang)
  routes.get(
    path,
    ({ ctx }) => actPage(ctx, lang, 200, { values: {}, errors: [], problem: null }),
    'admin.act',
  )
  routes.post(
    path,
    async ({ ctx, body }) => {
      const session = sessionOf(ctx)
      const loginText = one(body, 'login')
      const reason = cleanText(one(body, 'reason'))
      const values: FormValues = { login: loginText, reason }
      // P11 step 7: the login named must exist (404, P9); then the field rules (422).
      const id = parseId(loginText)
      const login = id === null ? null : await loginById(ctx.db, id)
      if (login === null) return notFoundIn(ctx, lang)
      const errors = reasonErrors(reason)
      if (errors.length > 0) return actPage(ctx, lang, 422, { values, errors, problem: null })
      // R58: never as an admin (the admin's own login included); never as a disabled login.
      if (login.role === 'admin')
        return actPage(ctx, lang, 409, { values, errors, problem: 'admin' })
      if (login.status !== 'active') {
        return actPage(ctx, lang, 409, { values, errors, problem: 'disabled' })
      }
      const [started] = await ctx.db.batch([
        actStartStatement(ctx.db, session.id, login.id, reason, ctx.now),
        audit(ctx, 'act_start', { login: login.id, fields: ['reason'], afterChange: true }),
        // The reason itself, with that line (change request act-reason-audit, migration 0004).
        actReasonStatement(ctx.db, reason),
      ])
      if (started?.meta.changes !== 1) {
        // Disabled or made an admin between the read and the write.
        return actPage(ctx, lang, 409, { values, errors, problem: 'disabled' })
      }
      return seeOther(homeOf(login.role, lang))
    },
    'admin.act',
  )
  onlyMethods(routes, path, true)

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
