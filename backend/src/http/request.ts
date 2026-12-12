// /request/, /abroad/request/ and the request outcome (openapi.yaml request paths; rule 16; R15,
// R15a, R17, R23, R25b, R28; D12).
import {
  ALL_LANGS,
  CORE_LANGS,
  abroadForm,
  paths,
  requestForm,
  trapFilled,
  type FieldError,
  type FormBody,
  type FormValues,
  type Lang,
  type RequestDoneVM,
  type SiteConfig,
} from '@clinic/shared'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { requestByViewKey } from '../db/index.js'
import { isViewKey, submitRequest, type RequestInput } from '../diary/index.js'
import { limitWindows, takeAttempt } from '../limits/index.js'
import { sendError } from './errors.js'
import {
  bodyOf,
  clientOf,
  freshToken,
  getRedirect,
  seeOther,
  sendHtml,
  type RouteDeps,
} from './forms.js'

type Kind = RequestInput['kind']

interface Refill {
  values: FormValues
  errors?: FieldError[]
  problem?: 'failed'
}

type Checked =
  | { ok: true; input: RequestInput; values: FormValues }
  | { ok: false; errors: FieldError[]; values: FormValues }

/** Rule 16 step 4 for either form. */
function check(config: SiteConfig, body: FormBody, kind: Kind): Checked {
  if (kind === 'call') {
    const r = requestForm(config, body)
    return r.ok ? { ok: true, input: { kind, data: r.data }, values: r.values } : r
  }
  const r = abroadForm(config, body)
  return r.ok ? { ok: true, input: { kind, data: r.data }, values: r.values } : r
}

export function registerRequests(app: FastifyInstance, deps: RouteDeps): void {
  const form = (reply: FastifyReply, lang: Lang, kind: Kind, status: number, r: Refill) =>
    sendHtml(
      reply,
      status,
      deps.renderer.requestForm(
        {
          kind,
          form: {
            token: freshToken(),
            values: r.values,
            errors: r.errors ?? [],
            problem: r.problem ?? null,
          },
        },
        lang,
      ),
    )

  const post = async (request: FastifyRequest, reply: FastifyReply, lang: Lang, kind: Kind) => {
    const body = bodyOf(request)
    const checked = check(deps.config, body, kind)
    const values = checked.values
    // Rule 16: (2) per-client limit, (3) trap, (4) field rules, then the diary.
    const window = limitWindows(deps.config).request
    if (!takeAttempt(deps.db, deps.clock, 'request', clientOf(request, deps), window)) {
      return form(reply, lang, kind, 429, { values, problem: 'failed' })
    }
    if (trapFilled(body)) return form(reply, lang, kind, 422, { values, problem: 'failed' })
    if (!checked.ok) return form(reply, lang, kind, 422, { values, errors: checked.errors })

    const result = submitRequest(deps.db, deps.config, deps.clock, checked.input, lang)
    if (result.kind === 'ceiling')
      return form(reply, lang, kind, 429, { values, problem: 'failed' })
    return seeOther(reply, paths.requestDone(lang, result.viewKey))
  }

  // R43: the call request exists for Persian and English only; /ar/request/ and /tg/request/
  // are unregistered, so every method answers the unknown-path 404.
  for (const lang of CORE_LANGS) {
    getRedirect(app, paths.request(lang), `${paths.booking(lang)}#request`)
    app.post(paths.request(lang), async (request, reply) => post(request, reply, lang, 'call'))
  }

  for (const lang of ALL_LANGS) {
    // R15a: switched off, the address answers 404 to GET and POST alike.
    app.get(paths.abroadRequest(lang), async (_request, reply) =>
      deps.config.abroad.form_on
        ? seeOther(reply, paths.abroad(lang))
        : sendError(reply, deps.renderer, lang, 404),
    )
    app.post(paths.abroadRequest(lang), async (request, reply) =>
      deps.config.abroad.form_on
        ? post(request, reply, lang, 'abroad')
        : sendError(reply, deps.renderer, lang, 404),
    )

    app.get(
      paths.requestDone(lang, ':viewKey'),
      async (request: FastifyRequest<{ Params: { viewKey: string } }>, reply) => {
        reply.header('x-robots-tag', 'noindex')
        const key = request.params.viewKey
        const r = isViewKey(key) ? requestByViewKey(deps.db, key) : undefined
        if (r === undefined) return sendError(reply, deps.renderer, lang, 404)
        // R43: the call request does not exist in Arabic or Tajik; its page is an unknown page there.
        if (r.kind === 'call' && !CORE_LANGS.some((l) => l === lang)) {
          return sendError(reply, deps.renderer, lang, 404)
        }
        // R23: a number that is not Iranian is a request from abroad.
        const abroad = r.kind === 'abroad' || (r.phone !== null && !r.phone.startsWith('+98'))
        const vm: RequestDoneVM = {
          reference: r.reference,
          kind: r.kind,
          promise: abroad ? 'abroad_answer' : 'two_working_days',
        }
        return sendHtml(reply, 200, deps.renderer.requestDone(vm, lang), true)
      },
    )
  }
}
