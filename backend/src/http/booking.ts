// /booking/, the ticket and the calendar file (openapi.yaml booking paths; rule 16; R20, R22,
// R22a, R25, R26, R26a, R13; D4, D5). Each refusal answers the page again with what was sent.
import {
  ALL_LANGS,
  bookingForm,
  paths,
  trapFilled,
  type BookingPageVM,
  type BookingProblem,
  type FieldError,
  type FormValues,
  type Lang,
  type SlotVM,
} from '@clinic/shared'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { bookingByViewKey } from '../db/index.js'
import { book, calendar, isViewKey, ticketOf } from '../diary/index.js'
import { limitWindows, takeAttempt } from '../limits/index.js'
import { sendError } from './errors.js'
import {
  bodyOf,
  clientOf,
  emptyForm,
  freshToken,
  seeOther,
  sendHtml,
  tell,
  type RouteDeps,
} from './forms.js'

interface Refill {
  values?: FormValues
  errors?: FieldError[]
  problem?: BookingProblem | null
  nearest?: SlotVM[]
  earlierViewKey?: string | null
}

/** The booking page model: the diary now, a fresh token on each form (rule 12). */
export function bookingPage(deps: RouteDeps, refill: Refill = {}): BookingPageVM {
  return {
    ...calendar(deps.db, deps.config, deps.clock),
    booking: {
      token: freshToken(),
      values: refill.values ?? {},
      errors: refill.errors ?? [],
      problem: refill.problem ?? null,
      nearest: refill.nearest ?? [],
      earlierViewKey: refill.earlierViewKey ?? null,
    },
    request: emptyForm(freshToken()),
  }
}

type ViewKeyRequest = FastifyRequest<{ Params: { viewKey: string } }>

export function registerBooking(app: FastifyInstance, deps: RouteDeps): void {
  const page = (reply: FastifyReply, lang: Lang, status: number, refill?: Refill) =>
    sendHtml(reply, status, deps.renderer.booking(bookingPage(deps, refill), lang))

  /** The booking a ticket address names, or null (rule 4). */
  const ticketBooking = (request: ViewKeyRequest) => {
    const key = request.params.viewKey
    return isViewKey(key) ? (bookingByViewKey(deps.db, key) ?? null) : null
  }

  for (const lang of ALL_LANGS) {
    app.get(paths.booking(lang), async (_request, reply) => page(reply, lang, 200))

    app.post(paths.booking(lang), async (request, reply) => {
      const body = bodyOf(request)
      const form = bookingForm(deps.config, body)
      const values = form.values
      // Rule 16: (2) per-client limit, (3) trap, (4) field rules, then the diary.
      const window = limitWindows(deps.config).booking
      if (!takeAttempt(deps.db, deps.clock, 'booking', clientOf(request, deps), window)) {
        return page(reply, lang, 429, { values, problem: 'failed' })
      }
      if (trapFilled(body)) return page(reply, lang, 422, { values, problem: 'failed' })
      if (!form.ok) return page(reply, lang, 422, { values, errors: form.errors })

      const result = book(deps.db, deps.config, deps.clock, form.data, lang)
      switch (result.kind) {
        case 'booked': {
          if (!result.repeat) {
            const made = bookingByViewKey(deps.db, result.viewKey)
            if (made) {
              const t = ticketOf(made)
              tell(request, () => {
                deps.notify.bookingCreated({
                  bookingId: made.id,
                  reference: t.reference,
                  startsAt: t.startsAt,
                })
              })
            }
          }
          return seeOther(reply, paths.bookingDone(lang, result.viewKey))
        }
        case 'token_reused':
          return page(reply, lang, 409, {
            values,
            problem: 'token_reused',
            earlierViewKey: result.earlierViewKey,
          })
        case 'under_age':
          return page(reply, lang, 422, { values, problem: 'under_age' })
        // R26a: the page leads with the request form (mode `request_first`, cause `paused`).
        case 'paused':
          return page(reply, lang, 429, { values })
        case 'phone_limit':
          return page(reply, lang, 422, { values, problem: 'phone_limit' })
        case 'taken':
          return page(reply, lang, 409, { values, problem: 'taken', nearest: result.nearest })
      }
    })

    app.get(paths.bookingDone(lang, ':viewKey'), async (request: ViewKeyRequest, reply) => {
      reply.header('x-robots-tag', 'noindex')
      const b = ticketBooking(request)
      if (b === null) return sendError(reply, deps.renderer, lang, 404)
      return sendHtml(reply, 200, deps.renderer.ticket(ticketOf(b), lang), true)
    })

    app.get(paths.visitIcs(lang, ':viewKey'), async (request: ViewKeyRequest, reply) => {
      reply.header('x-robots-tag', 'noindex')
      const b = ticketBooking(request)
      if (b === null || b.status === 'cancelled') {
        return sendError(reply, deps.renderer, lang, 404)
      }
      return reply
        .code(200)
        .type('text/calendar; charset=utf-8')
        .header('content-disposition', 'attachment; filename="visit.ics"')
        .send(deps.renderer.visitIcs(ticketOf(b), lang))
    })
  }
}
