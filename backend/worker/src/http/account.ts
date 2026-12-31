// The account paths (cr-8-T4; openapi.yaml /{plang}/sign-in/, /{plang}/sign-out/, /{plang}/password/,
// /session/keep/, the 308s of /staff/sign-in/ and /staff/sign-out/; P4 to P7, P10 to P14; R50 to
// R55). The guard in app.ts has already checked, for a signed-in POST, the session, Origin, the
// body, the CSRF value, the forced change and the access (P11 steps 1 to 6); sign-in has only its
// Origin and body checked. Pages are rendered by web/'s account functions (cr-8-T7).
import {
  cleanText,
  LIMITS,
  normaliseDigits,
  normaliseOneTimePassword,
  normalisePatientNumber,
  one,
  passwordForm,
  portalPaths,
  signInForm,
  type AccountProblem,
  type CoreLang,
  type FieldError,
  type FormBody,
  type FormValues,
} from '@clinic/shared/core'
import { homeOf } from '../access.js'
import { audit } from '../audit.js'
import { checkPassword, officeWords } from '../auth/check-password.js'
import { newSession, type PortalSession } from '../auth/sessions.js'
import { PAUSE_SECONDS, signIn } from '../auth/sign-in.js'
import {
  deleteAttemptStatement,
  endSessionsStatements,
  loginById,
  noticeStatement,
  ownNames,
  selfRecordWithoutAgreement,
  setPasswordStatement,
  signedInStatement,
  takeSignInPlace,
  wrongSignInStatements,
  firstSignInAgreementStatement,
} from '../db/index.js'
import { limitWindows, SIGN_IN_PAUSE } from '../limits.js'
import { hashPassword, verifyPassword } from '../password.js'
import { addCookie, carries, dropCookie, NUMBER_SECONDS, rememberedNumber } from './cookie.js'
import { renewPrefs } from './preferences.js'
import {
  accountRenderer,
  clearCookie,
  portalChrome,
  portalPage,
  sessionFor,
  setCookie,
  withCookie,
} from './portal-kit.js'
import { answer, errorPage, seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'

const LANGS: readonly CoreLang[] = ['fa', 'en']

/** Where a signed-in login goes (P7, R50): the password page while it must change it, else home. */
const landingOf = (s: { mustChange: boolean; role: PortalSession['role'] }, lang: CoreLang) =>
  s.mustChange ? portalPaths.password(lang) : homeOf(s.role, lang)

function signInPage(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  problem: AccountProblem | null,
  user: string,
  /** Q6: the number the field opens with, its tick on. */
  remembered = rememberedNumber(ctx.request, ctx.production),
): Response {
  const vm = { lang, testNotice: ctx.config.portal.test_notice, problem, user, remembered }
  return portalPage(status, accountRenderer(ctx).signIn(vm))
}

/** Q6, BA-151: what a sign-in does to `__Host-number`. Only a patient's successful sign-in with
 *  the tick sets or renews it (`signedIn`); any sign-in sent without the tick clears it; a
 *  patient with another number clears it and theirs is not kept this time. */
function rememberNumber(
  ctx: Ctx,
  remember: boolean,
  response: Response,
  signedIn: string | null = null,
): Response {
  const before = rememberedNumber(ctx.request, ctx.production)
  const other = signedIn !== null && before !== null && before !== signedIn
  if (!other && remember && signedIn !== null) {
    return addCookie(response, ctx.production, 'number', signedIn, NUMBER_SECONDS)
  }
  return (other || !remember) && carries(ctx.request, ctx.production, 'number')
    ? dropCookie(response, ctx.production, 'number')
    : response
}

async function passwordPage(
  ctx: Ctx,
  session: PortalSession,
  lang: CoreLang,
  status: number,
  form: { values: FormValues; errors: FieldError[]; problem: 'locked' | null },
): Promise<Response> {
  const vm = {
    askAgreement: await asksAgreement(ctx, session),
    chrome: await portalChrome(ctx, session, lang),
    first: session.mustChange,
    staff: session.role !== 'patient',
    form: { token: '', ...form },
  }
  return portalPage(status, accountRenderer(ctx).password(vm))
}

/** Q8, BA-110: a patient choosing their first password, whose own record has no agreement. */
async function asksAgreement(ctx: Ctx, session: PortalSession): Promise<boolean> {
  return (
    session.mustChange &&
    session.role === 'patient' &&
    selfRecordWithoutAgreement(ctx.db, session.loginId)
  )
}

/** The new password as sign-in will compare it: NFC and Latin digits (PortalFields.secret). */
const typedNew = (body: FormBody): string => normaliseDigits(one(body, 'new').normalize('NFC'))

function sessionOfCtx(ctx: Ctx): PortalSession {
  if (ctx.session === null) throw new Error('account route reached without a session')
  return ctx.session
}

/** Every value of the form but the passwords, to fill it again (P4). */
const SECRETS: ReadonlySet<string> = new Set(['pass', 'current', 'new', 'again'])

function refill(values: FormValues): FormValues {
  return Object.fromEntries(Object.entries(values).filter(([name]) => !SECRETS.has(name)))
}

function registerSignIn(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.signIn(lang)

  routes.get(
    path,
    async ({ ctx }) => {
      const found = await sessionFor(ctx)
      if (found.kind === 'ok') return seeOther(landingOf(found.session, lang))
      if (found.kind === 'ended') {
        // P5: the cookie is cleared, so `ended` shows once.
        const page = signInPage(ctx, lang, 200, 'ended', '')
        return renewPrefs(ctx, withCookie(page, clearCookie(ctx.production)))
      }
      return renewPrefs(ctx, signInPage(ctx, lang, 200, null, ''))
    },
    'public',
  )

  routes.post(
    path,
    async ({ ctx, body }) => {
      const user = cleanText(one(body, 'user')).slice(0, LIMITS.emailMax)
      const remember = one(body, 'remember') === 'on'
      // Every refusal: the field keeps the number only while the tick is on (Q6).
      const refused = (status: number, problem: AccountProblem): Response => {
        const kept = remember ? rememberedNumber(ctx.request, ctx.production) : null
        return rememberNumber(ctx, remember, signInPage(ctx, lang, status, problem, user, kept))
      }
      const form = signInForm(body)
      // Empty, absent or over-long: wrong, not counted, nothing written.
      if (form === null) return refused(401, 'wrong')
      const result = await signIn(ctx.db, ctx.config, ctx.now, ctx.staffKey, {
        user: form.user,
        pass: form.pass,
        subjects: (subject) => ctx.signInSubjects(subject),
      })
      if (result.kind === 'no_key') ctx.log.error({}, 'staff key missing')
      if (result.kind === 'wrong' || result.kind === 'no_key') {
        return refused(401, 'wrong')
      }
      if (result.kind === 'expired') return refused(401, 'expired')
      if (result.kind === 'locked') return refused(429, 'locked')

      // A new session id on every sign-in; an earlier one from this browser ends. One batch: the
      // place given back, the sign-in time, the session and its audit line.
      const { login } = result
      const earlier = await sessionFor(ctx)
      const fresh = await newSession(ctx.db, ctx.now, login.id)
      const writes = [
        ...(earlier.kind === 'ok'
          ? endSessionsStatements(ctx.db, ctx.now, 'id = ?1', earlier.session.id)
          : []),
        deleteAttemptStatement(ctx.db, result.place),
        signedInStatement(ctx.db, login.id, ctx.now),
        fresh.statement,
      ]
      const results = await ctx.db.batch([
        ...writes,
        // Straight after the session: a login removed meanwhile gets neither (Q11 (d)).
        audit({ db: ctx.db, now: ctx.now, session: null }, 'sign_in', {
          actor: login.id,
          login: login.id,
          afterChange: true,
        }),
      ])
      // (cr-11-arch-3) The same answer as the next attempt of a removed login gets.
      if (results[writes.length - 1]?.meta.changes !== 1) return refused(401, 'wrong')
      const to = landingOf({ mustChange: login.must_change === 1, role: login.role }, lang)
      // Never for staff, and never while acting.
      const acting = earlier.kind === 'ok' && earlier.session.actingAs !== null
      const patient = login.role === 'patient' && !acting
      const number = patient ? normalisePatientNumber(login.sign_in) : null
      const signedIn = withCookie(seeOther(to), setCookie(ctx.production, fresh.token))
      return rememberNumber(ctx, remember, signedIn, number)
    },
    'public',
  )
}

function registerSignOut(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.signOut(lang)
  routes.get(path, () => Promise.resolve(seeOther(portalPaths.signIn(lang))), 'signed-in')
  routes.post(
    path,
    async ({ ctx }) => {
      const session = sessionOfCtx(ctx)
      // P13: an act in progress ends with the session, and is audited; the admin signs out.
      const own = { ...ctx, session: { ...session, actingAs: null } }
      await ctx.db.batch([
        ...endSessionsStatements(ctx.db, ctx.now, 'id = ?1', session.id),
        audit(own, 'sign_out', { login: session.loginId }),
      ])
      const response = seeOther(portalPaths.signIn(lang))
      return withCookie(response, clearCookie(ctx.production))
    },
    'signed-in',
  )
}

function registerPassword(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.password(lang)

  routes.get(
    path,
    ({ ctx }) => {
      const session = sessionOfCtx(ctx)
      // P13 (1.11.0, BA-48; cr-8-sit3-regression-2): the admin cannot open it while acting.
      if (session.actingAs !== null) return Promise.resolve(errorPage(ctx.renderer, lang, 403))
      return passwordPage(ctx, session, lang, 200, { values: {}, errors: [], problem: null })
    },
    'signed-in',
  )

  routes.post(
    path,
    async ({ ctx, body }) => {
      const session = sessionOfCtx(ctx)
      // P13: never while acting as another user.
      if (session.actingAs !== null) return errorPage(ctx.renderer, lang, 403)
      const login = await loginById(ctx.db, session.loginId)
      if (login === null) throw new Error('password: the session names no login')
      // The shared form reads the fields; the rule on `new`, and `again` beside it, are Q7's.
      const form = passwordForm(body, {
        role: 'patient',
        mustChange: session.mustChange,
        avoid: [],
      })
      const agreed = one(body, 'agree') === 'on'
      const again = (errors: FieldError[], status = 422, problem: 'locked' | null = null) =>
        passwordPage(ctx, session, lang, status, {
          values: { ...refill(form.values), ...(agreed ? { agree: 'on' } : {}) },
          errors,
          problem,
        })
      const next = typedNew(body)
      const repeated = normaliseDigits(one(body, 'again').normalize('NFC'))
      const errors: FieldError[] = (form.ok ? [] : form.errors).filter(
        (e) =>
          (e.field !== 'new' || e.code === 'required') &&
          !(e.field === 'again' && e.code === 'mismatch'),
      )
      if (next !== '') {
        const refusal = checkPassword(next, {
          signIn: login.sign_in,
          email: login.email,
          names: await ownNames(ctx.db, login.id),
          office: officeWords(ctx.config),
        })
        if (refusal !== null) errors.push({ field: 'new', code: refusal })
        else if (repeated !== '' && repeated !== next)
          errors.push({ field: 'again', code: 'mismatch' })
      }
      const askAgreement = await asksAgreement(ctx, session)
      if (askAgreement && !agreed) errors.push({ field: 'agree', code: 'required' })
      if (errors.length > 0) return again(errors)
      const current = one(body, 'current')

      let place: number | null = null
      if (session.mustChange) {
        // R53: not the one-time password itself (compared as one-time passwords are).
        const typed = normaliseOneTimePassword(next)
        if (await verifyPassword(typed, login.password_hash, ctx.staffKey)) {
          return again([{ field: 'new', code: 'personal' }])
        }
      } else {
        // The current password counts against R55's limits as a sign-in does.
        const subjects = await ctx.signInSubjects(`login:${String(login.id)}`)
        const window = limitWindows(ctx.config)['sign-in']
        place = await takeSignInPlace(ctx.db, subjects, {
          at: ctx.now,
          since: ctx.now - window.seconds,
          max: window.max,
          pausedSince: ctx.now - PAUSE_SECONDS,
        })
        if (place === null) return again([], 429, 'locked')
        const right = await verifyPassword(
          normaliseDigits(current.normalize('NFC')),
          login.password_hash,
          ctx.staffKey,
        )
        if (!right) {
          await ctx.db.batch(
            wrongSignInStatements(
              ctx.db,
              subjects.all,
              { at: ctx.now, since: ctx.now - SIGN_IN_PAUSE.seconds, max: SIGN_IN_PAUSE.max },
              login.id,
            ),
          )
          return again([{ field: 'current', code: 'invalid' }])
        }
      }

      // Saved in one batch: the new hash (always the PBKDF2 form, so a cr-7 hash is rewritten),
      // every other session ended, the notice, the audit line.
      const hash = await hashPassword(next, ctx.staffKey)
      const [saved] = await ctx.db.batch([
        setPasswordStatement(ctx.db, login.id, hash),
        // Straight after the write: a login removed meanwhile gets no history line (Q11 (d)).
        audit(ctx, 'password_change', {
          login: login.id,
          fields: askAgreement ? ['password', 'agree'] : ['password'],
          afterChange: true,
        }),
        ...(askAgreement ? [firstSignInAgreementStatement(ctx.db, login.id, ctx.now)] : []),
        // R53: every other session of the login ends.
        ...endSessionsStatements(
          ctx.db,
          ctx.now,
          'account_id = ?1 AND id <> ?2',
          login.id,
          session.id,
        ),
        ...(place === null ? [] : [deleteAttemptStatement(ctx.db, place)]),
        noticeStatement(ctx.db, session.id, 'password_changed'),
      ])
      // The notice needs the session, which the removal ended.
      if (saved?.meta.changes !== 1) return errorPage(ctx.renderer, lang, 404)
      // The home shows the notice; the address puts focus on it.
      return seeOther(`${homeOf(login.role, lang)}#done`)
    },
    'own.password',
  )
}

export function registerAccount(routes: RouteTable): void {
  for (const lang of LANGS) {
    registerSignIn(routes, lang)
    registerSignOut(routes, lang)
    registerPassword(routes, lang)
  }
  // The idle warning's "stay signed in" (session.js): the guard restarted the idle clock.
  const keep = portalPaths.sessionKeep()
  routes.get(keep, () => Promise.resolve(seeOther(portalPaths.signIn('fa'))), 'signed-in')
  routes.post(keep, () => Promise.resolve(answer(204, null)), 'signed-in')
}

/** cr-7's staff sign-in and sign-out moved to the portal's (308 keeps the method and the body). */
export const MOVED_ACCOUNT_PATHS: ReadonlyMap<string, string> = new Map([
  ['/staff/sign-in/', portalPaths.signIn('fa')],
  ['/staff/sign-out/', portalPaths.signOut('fa')],
])
