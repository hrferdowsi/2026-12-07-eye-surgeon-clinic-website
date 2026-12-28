// /request/, /abroad/request/ and the request outcome (openapi.yaml request paths; rule 16; R15,
// R15a, R17, R23, R25b, R28; D12; ported from backend/src/http/request.ts).
import {
  ALL_LANGS,
  CORE_LANGS,
  abroadForm,
  one,
  paths,
  requestForm,
  trapFilled,
  type FieldError,
  type FormBody,
  type FormValues,
  type Lang,
  type RequestDoneVM,
  type RequestFormVM,
  type SiteConfig,
} from '@clinic/shared/core'
import { requestByViewKey } from '../db/index.js'
import { isViewKey, submitRequest, type RequestInput } from '../diary/index.js'
import { limitWindows, takeAttempt } from '../limits.js'
import { freshToken } from './booking.js'
import { phoneOpens, rememberCountry, renewPrefs } from './preferences.js'
import { withCr8Reasons } from './reasons.js'
import { errorPage, html, seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'

type Kind = RequestInput['kind']

interface Refill {
  values: FormValues
  errors?: FieldError[]
  problem?: 'failed'
}

type Checked =
  | { ok: true; input: RequestInput; values: FormValues }
  | { ok: false; errors: FieldError[]; values: FormValues }

/** Rule 16 step 4 for either form. (cr-8-T17) `Reason` gains `routine` and `post-op`. (cr-11, Q5)
 *  With the optometrist the reason sent is ignored and the form rule stores `routine`. */
function check(config: SiteConfig, body: FormBody, kind: Kind): Checked {
  if (kind === 'call') {
    const r =
      one(body, 'whom') === 'optometrist'
        ? requestForm(config, body)
        : withCr8Reasons(body, (b) => requestForm(config, b))
    return r.ok ? { ok: true, input: { kind, data: r.data }, values: r.values } : r
  }
  const r = withCr8Reasons(body, (b) => abroadForm(config, b))
  return r.ok ? { ok: true, input: { kind, data: r.data }, values: r.values } : r
}

function form(ctx: Ctx, lang: Lang, kind: Kind, status: number, r: Refill): Response {
  const vm: RequestFormVM = {
    kind,
    // (cr-11, Q5) The one asked for, as chosen; `doctor` when the body names no other.
    ...(kind === 'call'
      ? {
          whom: r.values.whom === 'optometrist' ? ('optometrist' as const) : ('doctor' as const),
          phoneCountry: phoneOpens(ctx),
        }
      : {}),
    form: {
      token: freshToken(),
      values: r.values,
      errors: r.errors ?? [],
      problem: r.problem ?? null,
    },
  }
  // (cr-11, R23) The "ask to be called" page is not for search engines.
  return html(status, ctx.renderer.requestForm(vm, lang), kind === 'call')
}

async function post(ctx: Ctx, body: FormBody, lang: Lang, kind: Kind): Promise<Response> {
  const checked = check(ctx.config, body, kind)
  const values = checked.values
  // Rule 16: (2) per-client limit, (3) trap, (4) field rules, then the diary.
  const window = limitWindows(ctx.config).request
  if (!(await takeAttempt(ctx.db, ctx.now, 'request', await ctx.client(), window))) {
    return form(ctx, lang, kind, 429, { values, problem: 'failed' })
  }
  if (trapFilled(body)) return form(ctx, lang, kind, 422, { values, problem: 'failed' })
  if (!checked.ok) return form(ctx, lang, kind, 422, { values, errors: checked.errors })

  const result = await submitRequest(ctx.db, ctx.config, ctx.now, checked.input, lang)
  if (result.kind === 'ceiling') return form(ctx, lang, kind, 429, { values, problem: 'failed' })
  const stored = seeOther(paths.requestDone(lang, result.viewKey))
  // Q19: the built abroad form cannot show what is remembered, so without the tick it changes
  // nothing.
  return rememberCountry(ctx, body, stored, kind === 'call')
}

export function registerRequests(routes: RouteTable): void {
  // R43: the call request exists for Persian and English only; /ar/request/ and /tg/request/
  // are unregistered, so every method answers the unknown-path 404.
  for (const lang of CORE_LANGS) {
    routes.get(paths.request(lang), ({ ctx }) =>
      Promise.resolve(renewPrefs(ctx, form(ctx, lang, 'call', 200, { values: {} }))),
    )
    // (R20d) The same page with the optometrist chosen; only GET, the form posts to /request/.
    routes.get(`${paths.request(lang)}optometrist/`, ({ ctx }) =>
      Promise.resolve(
        renewPrefs(ctx, form(ctx, lang, 'call', 200, { values: { whom: 'optometrist' } })),
      ),
    )
    routes.post(paths.request(lang), ({ ctx, body }) => post(ctx, body, lang, 'call'))
  }

  for (const lang of ALL_LANGS) {
    // R15a: switched off, the address answers 404 to GET and POST alike.
    routes.get(paths.abroadRequest(lang), ({ ctx }) =>
      Promise.resolve(
        ctx.config.abroad.form_on
          ? seeOther(paths.abroad(lang))
          : errorPage(ctx.renderer, lang, 404),
      ),
    )
    routes.post(paths.abroadRequest(lang), ({ ctx, body }) =>
      ctx.config.abroad.form_on
        ? post(ctx, body, lang, 'abroad')
        : Promise.resolve(errorPage(ctx.renderer, lang, 404)),
    )

    routes.get(paths.requestDone(lang, ':viewKey'), async ({ ctx, params }) => {
      const noindex = { 'x-robots-tag': 'noindex' }
      const key = params.viewKey ?? ''
      const r = isViewKey(key) ? await requestByViewKey(ctx.db, key) : null
      if (r === null) return errorPage(ctx.renderer, lang, 404, noindex)
      // R43: the call request does not exist in Arabic or Tajik; its page is an unknown page there.
      if (r.kind === 'call' && !CORE_LANGS.some((l) => l === lang)) {
        return errorPage(ctx.renderer, lang, 404, noindex)
      }
      // R23: a number that is not Iranian is a request from abroad.
      const abroad = r.kind === 'abroad' || (r.phone !== null && !r.phone.startsWith('+98'))
      const vm: RequestDoneVM = {
        reference: r.reference,
        kind: r.kind,
        promise: abroad ? 'abroad_answer' : 'two_working_days',
      }
      return html(200, ctx.renderer.requestDone(vm, lang), true)
    })
  }
}
