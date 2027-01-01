// Patient self sign-up (cr-8-T12; openapi.yaml /{plang}/sign-up/, /{plang}/sign-up/done/; P6,
// P10, P12; R52; BA-41). Order: Origin and the body (app.ts); the per-client limit (kind signup,
// as R26) 429; the trap 422 `failed`; field rules 422; a repeated token 409 `token_reused` (also
// ahead of "email taken"); the daily ceiling 429 `failed`. One batch makes the record (unverified, numbered), the login (its
// sign-in is the record's number, holding a one-time password) and the self link. The answer is
// the same whether or not the phone, email or name matches a record: a match only sets
// `possible_duplicate`, which staff see (R61). A sign-in email must be unique (R52), so an email
// another login uses is refused beside the field.
import { windowAt } from '@clinic/backend/pure'
import {
  nameKey,
  portalPaths,
  signUpForm,
  trapFilled,
  type CoreLang,
  type FieldError,
  type FormValues,
} from '@clinic/shared/core'
import { homeOf } from '../access.js'
import { audit } from '../audit.js'
import {
  changes,
  first,
  formTokenTaken,
  linkStatement,
  takeFormToken,
  type PatientFields,
} from '../db/index.js'
import { limitWindows, takeAttempt } from '../limits.js'
import { createPatient, similarTo } from '../records/index.js'
import { newLoginWithOtp, newOneTime } from '../records/links.js'
import { portalPage, portalRenderer, sessionFor } from './portal-kit.js'
import { phoneOpens, rememberCountry, renewPrefs } from './preferences.js'
import { freshToken, LANGS, oneTimePage } from './portal-staff.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'

function page(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  form: { values: FormValues; errors?: FieldError[]; problem?: 'failed' | 'token_reused' | null },
): Response {
  // P4: nothing secret is refilled; the trap is never refilled (rule 11).
  const values = Object.fromEntries(
    Object.entries(form.values).filter(([k]) => k !== 'company_site'),
  )
  return portalPage(
    status,
    portalRenderer(ctx).account.signUp({
      lang,
      testNotice: ctx.config.portal.test_notice,
      form: {
        token: freshToken(),
        values,
        errors: form.errors ?? [],
        problem: form.problem ?? null,
      },
      phoneCountry: phoneOpens(ctx),
    }),
  )
}

/** R52: the daily ceiling across the site, one guarded place per sign-up on the Tehran day. */
async function takeCeilingPlace(ctx: Ctx): Promise<boolean> {
  const day = windowAt(ctx.config, ctx.now).today
  const n = await changes(
    ctx.db,
    `INSERT INTO attempt (kind, subject, at) SELECT 'signup', ?1, ?2
     WHERE (SELECT count(*) FROM attempt WHERE kind = 'signup' AND subject = ?1) < ?3`,
    `day|${day}`,
    ctx.now,
    ctx.config.portal.signup_daily_ceiling,
  )
  return n === 1
}

function register(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.signUp(lang)
  routes.get(
    path,
    async ({ ctx }) => {
      const found = await sessionFor(ctx)
      if (found.kind === 'ok') return seeOther(homeOf(found.session.role, lang))
      // MK-96, Q19: opening the form renews a remembered preference.
      return renewPrefs(ctx, page(ctx, lang, 200, { values: {} }))
    },
    'public',
  )

  routes.post(
    path,
    async ({ ctx, body }) => {
      const form = signUpForm(body, ctx.config)
      const values = form.values
      const window = limitWindows(ctx.config).signup
      if (!(await takeAttempt(ctx.db, ctx.now, 'signup', await ctx.client(), window))) {
        return page(ctx, lang, 429, { values, problem: 'failed' })
      }
      if (trapFilled(body)) return page(ctx, lang, 422, { values, problem: 'failed' })
      if (!form.ok) return page(ctx, lang, 422, { values, errors: form.errors })
      const d = form.data
      if (d.email !== null) {
        const used = await first<{ id: number }>(
          ctx.db,
          'SELECT id FROM login WHERE email = ?1',
          d.email,
        )
        if (used !== null) {
          // A form sent again finds the login it made itself (bug cr-11-sit9-functional-2-01), and
          // took its token before making it: the token answers, not the email. Read only, so a
          // refused email leaves the token unused.
          if (d.token !== null && (await formTokenTaken(ctx.db, d.token))) {
            return page(ctx, lang, 409, { values, problem: 'token_reused' })
          }
          return page(ctx, lang, 422, { values, errors: [{ field: 'email', code: 'taken' }] })
        }
      }
      if (d.token !== null && !(await takeFormToken(ctx.db, d.token, ctx.now))) {
        return page(ctx, lang, 409, { values, problem: 'token_reused' })
      }
      if (!(await takeCeilingPlace(ctx))) return page(ctx, lang, 429, { values, problem: 'failed' })

      // The record's fields, built once: the similar check reads them and the record is made
      // from them.
      const fields: PatientFields = {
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
        birth_date: null,
        sex: null,
        mobile: d.phone?.e164 ?? null,
        landline: null,
        email: d.email,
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
        lang,
        referral_source: null,
        referral_name: '',
      }
      const similar = await similarTo(ctx.db, fields)
      const otp = await newOneTime(ctx.now, ctx.staffKey)
      const made = await createPatient(
        ctx.db,
        {
          ...fields,
          verified: 0,
          possible_duplicate: similar.length > 0 ? 1 : 0,
          // R89, Art. 58: the agreement tick is the consent; the person consented for themselves.
          consent_at: ctx.now,
          consent_by: null,
          consent_source: 'sign_up',
          created_at: ctx.now,
          created_by: null,
          acting_admin: null,
        },
        (number) => [
          newLoginWithOtp(ctx.db, otp, {
            signIn: number,
            email: d.email,
            role: 'patient',
            nameFa: '',
            nameEn: '',
            at: ctx.now,
            by: null,
          }),
          linkStatement(ctx.db, {
            login: { signIn: number },
            patient: { number },
            relationship: 'self',
            at: ctx.now,
            by: null,
            actingAdmin: null,
          }),
          audit({ db: ctx.db, now: ctx.now, session: null }, 'sign_up', {
            patient: { number },
            login: { signIn: number },
          }),
        ],
      )
      const shown = await oneTimePage(ctx, lang, 'signup', made.number, otp, null)
      return rememberCountry(ctx, body, shown)
    },
    'public',
  )

  // P12: the once-only page is never shown by GET.
  routes.get(portalPaths.signUpDone(lang), () => Promise.resolve(seeOther(path)), 'public')
}

export function registerSignUp(routes: RouteTable): void {
  for (const lang of LANGS) register(routes, lang)
}
