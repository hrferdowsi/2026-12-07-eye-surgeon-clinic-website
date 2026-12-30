// What every portal route shares (cr-8-T4; openapi.yaml P5, P10, P12; standards 11.5, 11.6, 13g):
// the one session cookie, the Origin rule, the session a request names, and the chrome of a
// portal page (PortalChromeVM, built here; rendered by web/, cr-8-T6).
import { windowAt } from '@clinic/backend/pure'
import type { AnyCr11Notice, CoreLang, PortalChromeVM, PortalNotice } from '@clinic/shared/core'
import { splitLang } from '../access.js'
import {
  ACT_SECONDS,
  idleSecondsOf,
  sessionOf,
  type PortalSession,
  type SessionLookup,
} from '../auth/sessions.js'
import { chromeCounts, doctorTitle, questionsWaitingFor, takeNotice } from '../db/index.js'
import { ceilingReached, requestCeilingReached } from '../diary/index.js'
import { readCookie } from './cookie.js'
import { html } from './respond.js'
import type { Ctx, PortalPagesRenderer } from './routes.js'

/** P5: `__Host-session` and `Secure` in production; `session` elsewhere, so browser tests work on
 *  http://127.0.0.1. HttpOnly, SameSite=Strict, Path=/, no Domain. The cr-7 cookie is not read. */
export const cookieName = (production: boolean): string =>
  production ? '__Host-session' : 'session'

const attributes = (production: boolean) =>
  `Path=/; HttpOnly; ${production ? 'Secure; ' : ''}SameSite=Strict`

export function setCookie(production: boolean, token: string): string {
  return `${cookieName(production)}=${token}; ${attributes(production)}`
}

export function clearCookie(production: boolean): string {
  return `${cookieName(production)}=; Max-Age=0; ${attributes(production).replace(
    'Path=/; ',
    'Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; ',
  )}`
}

export function withCookie(response: Response, cookie: string): Response {
  response.headers.append('set-cookie', cookie)
  return response
}

/** The value of the session cookie the request carries, or null. */
export function cookieOf(request: Request, production: boolean): string | null {
  return readCookie(request, cookieName(production))
}

/** The session the request's cookie names. */
export function sessionFor(
  ctx: Pick<Ctx, 'db' | 'now' | 'request' | 'production'>,
): Promise<SessionLookup> {
  return sessionOf(ctx.db, ctx.now, cookieOf(ctx.request, ctx.production))
}

/** Standards 11.6: `Origin` names this host, or, without `Origin`, the browser says same-origin.
 *  The host is the request's own, which on Workers is the Host the browser sent. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (origin === null) return request.headers.get('sec-fetch-site') === 'same-origin'
  try {
    return new URL(origin).host === new URL(request.url).host
  } catch {
    return false
  }
}

/** The language of the request's path (P1). */
export function langOfPath(ctx: Pick<Ctx, 'request'>): CoreLang {
  return splitLang(new URL(ctx.request.url).pathname).lang
}

/** A portal document: no-store and noindex (P2). */
export const portalPage = (status: number, document: string): Response =>
  html(status, document, true)

/** The portal render functions (cr-8-T6, T7). Without them a page that needs them is a fault
 *  (500), never a page made up here. */
export function portalRenderer(ctx: Ctx): PortalPagesRenderer {
  if (ctx.portal === null) throw new Error('portal renderer: not wired')
  return ctx.portal
}

/** The account render functions (cr-8-T7). */
export const accountRenderer = (ctx: Ctx): PortalPagesRenderer['account'] =>
  portalRenderer(ctx).account

const NOTICES: readonly (PortalNotice | AnyCr11Notice)[] = [
  'password_changed',
  'cancelled',
  'sent',
  'change_sent',
  'person_added',
  'booked',
  'thanks',
  'checked_in',
  'state_set',
  'payment_saved',
  'fee_saved',
  'saved',
  'verified',
  'linked',
  'unlinked',
  'request_sent',
  'decided',
  'merged',
  'archived',
  'restored',
  'deleted',
  'act_ended',
  'login_disabled',
  'login_enabled',
  'hours_saved',
  'account_linked',
  'email_set',
  'email_added',
  'email_record_only',
  'day_closed',
  'day_opened',
  'day_reopened',
  'opening_removed',
  'erase_asked',
  'erased',
  'visit_unlinked',
  'visit_relinked',
]

/** The chrome of a portal page (DS-53). On a GET it takes the session's one-shot notice (P12).
 *  (cr-8-T16, R58, P13, DS-59) While acting, `me` is the acted-as user and `acting` is the
 *  banner; the idle limit stays the admin's session's. */
export async function portalChrome(
  ctx: Pick<Ctx, 'request' | 'db' | 'config' | 'now'>,
  session: PortalSession,
  lang: CoreLang,
): Promise<PortalChromeVM> {
  const staff = session.role !== 'patient'
  const login = session.actingAs ?? session.loginId
  const path = new URL(ctx.request.url).pathname
  const { rest } = splitLang(path)
  const [title, counts, bookingsPaused, requestsPaused, notice, waiting] = await Promise.all([
    session.role === 'doctor' ? doctorTitle(ctx.db, login) : Promise.resolve(null),
    staff
      ? chromeCounts(ctx.db, login, windowAt(ctx.config, ctx.now).today, session.role)
      : Promise.resolve(null),
    staff ? ceilingReached(ctx.db, ctx.config, ctx.now) : Promise.resolve(false),
    staff ? requestCeilingReached(ctx.db, ctx.config, ctx.now) : Promise.resolve(false),
    ctx.request.method === 'GET' ? takeNotice(ctx.db, session.id, NOTICES) : Promise.resolve(null),
    // (1.20.0, DS-89) On every patient page: the open record's questions.
    staff ? Promise.resolve(null) : questionsWaitingFor(ctx.db, login, session.id),
  ])
  const name = (lang === 'fa' ? session.nameFa : session.nameEn) || session.signIn
  return {
    lang,
    otherLangPath: lang === 'fa' ? `/en${rest}` : rest,
    me: { role: session.role, name, title, signIn: session.signIn },
    csrf: session.csrf,
    idleSeconds: idleSecondsOf(session.admin === null ? session.role : 'admin'),
    acting:
      session.admin === null || session.actingSince === null
        ? null
        : {
            admin:
              (lang === 'fa' ? session.admin.nameFa : session.admin.nameEn) || session.admin.signIn,
            as: name,
            role: session.role,
            minutesLeft: Math.max(1, Math.ceil((session.actingSince + ACT_SECONDS - ctx.now) / 60)),
          },
    testNotice: ctx.config.portal.test_notice,
    notice,
    counts,
    ...(waiting === null ? {} : { questionsWaiting: waiting }),
    bookingsPaused,
    requestsPaused,
  }
}
