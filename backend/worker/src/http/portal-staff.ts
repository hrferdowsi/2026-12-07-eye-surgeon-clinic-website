// What the cr-8 staff and admin routes share (cr-8-T10 to T12; openapi.yaml P8, P12, P13): the
// session the guard set, who acts (the acted-as login while acting, R58), the once-only page of a
// one-time password, the record forms' lists and the one-shot notice.
import { takeSearch } from '../limits.js'
import { searchLimitStatement } from '../db/index.js'
import type { CoreLang, OneTimePasswordVM } from '@clinic/shared/core'
import type { PortalSession } from '../auth/sessions.js'
import type { D1PreparedStatement } from '../bindings.js'
import { randomBytes, toBase64Url } from '../bytes.js'
import { noticeStatement, type Notice } from '../db/index.js'
import type { OneTime } from '../records/links.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import { errorPage } from './respond.js'
import type { Ctx } from './routes.js'

export const LANGS: readonly CoreLang[] = ['fa', 'en']

export function sessionOf(ctx: Ctx): PortalSession {
  if (ctx.session === null) throw new Error('portal route reached without a session')
  return ctx.session
}

/** The login that acts: the acted-as one while acting (R58, P13). */
export const actorOf = (s: PortalSession): number => s.actingAs ?? s.loginId
/** The admin, while acting; else null. */
export const actingAdminOf = (s: PortalSession): number | null =>
  s.actingAs === null ? null : s.loginId

/** A fresh value for a once-only form's hidden `form_token` (P12). */
export const freshToken = (): string => toBase64Url(randomBytes(16))

export const notFoundIn = (ctx: Ctx, lang: CoreLang): Response => errorPage(ctx.renderer, lang, 404)

export const forbiddenIn = (ctx: Ctx, lang: CoreLang): Response =>
  errorPage(ctx.renderer, lang, 403)

/** The configured insurers and provinces a record form lists. */
export function formLists(ctx: Ctx): {
  insurers: { basic: string[]; supplementary: string[] }
  provinces: string[]
} {
  return {
    insurers: {
      basic: ctx.config.portal.insurers.basic.map((i) => i.key),
      supplementary: ctx.config.portal.insurers.supplementary.map((i) => i.key),
    },
    provinces: ctx.config.portal.provinces.map((i) => i.key),
  }
}

/** The session's next page shows `notice` once (P12). */
export function noticeFor(ctx: Ctx, notice: Notice): D1PreparedStatement {
  return noticeStatement(ctx.db, sessionOf(ctx).id, notice)
}

/** A once-only page with a one-time password (P12, DS-57): the 200 answer to the POST itself. */
export async function oneTimePage(
  ctx: Ctx,
  lang: CoreLang,
  kind: OneTimePasswordVM['kind'],
  signIn: string,
  otp: OneTime,
  back: string | null,
  /** A staff login's name in the page's language, for the `h1`; nothing for a patient. */
  owner?: string,
): Promise<Response> {
  const vm: OneTimePasswordVM = {
    chrome: ctx.session === null ? null : await portalChrome(ctx, ctx.session, lang),
    lang,
    kind,
    signIn,
    password: otp.password,
    expiresAt: otp.expiresAt,
    back,
    ...(owner === undefined ? {} : { owner }),
  }
  const render = portalRenderer(ctx)
  const html =
    kind === 'signup' ? render.account.oneTimePassword(vm) : render.staffPortal.oneTimePassword(vm)
  return portalPage(200, html)
}

/** (cr-11-T78, Q17) May this signed-in login make one more plain search? When not, the audit log
 *  says so, at most once a minute. */
export async function searchAllowed(ctx: Ctx): Promise<boolean> {
  const session = sessionOf(ctx)
  if (await takeSearch(ctx.db, ctx.now, session.loginId)) return true
  await searchLimitStatement(ctx.db, ctx.now, actorOf(session), actingAdminOf(session)).run()
  return false
}
