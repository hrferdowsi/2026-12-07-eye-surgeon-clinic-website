// /booking/, the ticket and the calendar file (openapi.yaml booking paths; rule 16; R20, R22,
// R22a, R25, R26, R26a, R13; D4, D5; ported from backend/src/http/booking.ts). Each refusal
// answers the page again with what was sent.
import {
  ALL_LANGS,
  bookingForm,
  paths,
  trapFilled,
  type BookingPageVM,
  type BookingProblem,
  type FieldError,
  type FormState,
  type FormValues,
  type Lang,
  type SlotVM,
} from '@clinic/shared/core'
import { randomBytes, toBase64Url } from '../bytes.js'
import { bookingByViewKey } from '../db/index.js'
import { book, calendar, isViewKey, ticketOf } from '../diary/index.js'
import { limitWindows, takeAttempt } from '../limits.js'
import { tell } from './notify.js'
import { errorPage, html, seeOther, answer } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'

interface Refill {
  values?: FormValues
  errors?: FieldError[]
  problem?: BookingProblem | null
  nearest?: SlotVM[]
  earlierViewKey?: string | null
}

/** Rule 12: 128 random bits, base64url. */
export const freshToken = (): string => toBase64Url(randomBytes(16))

export function emptyForm<P extends string>(token: string): FormState<P> {
  return { token, values: {}, errors: [], problem: null }
}

/** The booking page model: the diary now, a fresh token on each form (rule 12). */
export async function bookingPage(ctx: Ctx, refill: Refill = {}): Promise<BookingPageVM> {
  return {
    ...(await calendar(ctx.db, ctx.config, ctx.now)),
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

async function page(ctx: Ctx, lang: Lang, status: number, refill?: Refill): Promise<Response> {
  return html(status, ctx.renderer.booking(await bookingPage(ctx, refill), lang))
}

/** The booking a ticket address names, or null (rule 4). */
async function ticketBooking(ctx: Ctx, key: string | undefined) {
  return key !== undefined && isViewKey(key) ? bookingByViewKey(ctx.db, key) : null
}

export function registerBooking(routes: RouteTable): void {
  for (const lang of ALL_LANGS) {
    routes.get(paths.booking(lang), ({ ctx }) => page(ctx, lang, 200))

    routes.post(paths.booking(lang), async ({ ctx, body }) => {
      const form = bookingForm(ctx.config, body)
      const values = form.values
      // Rule 16: (2) per-client limit, (3) trap, (4) field rules, then the diary.
      const window = limitWindows(ctx.config).booking
      if (!(await takeAttempt(ctx.db, ctx.now, 'booking', await ctx.client(), window))) {
        return page(ctx, lang, 429, { values, problem: 'failed' })
      }
      if (trapFilled(body)) return page(ctx, lang, 422, { values, problem: 'failed' })
      if (!form.ok) return page(ctx, lang, 422, { values, errors: form.errors })

      const result = await book(ctx.db, ctx.config, ctx.now, form.data, lang)
      switch (result.kind) {
        case 'booked': {
          if (!result.repeat) {
            const made = await bookingByViewKey(ctx.db, result.viewKey)
            if (made) {
              const t = ticketOf(made)
              tell(ctx.log, () => {
                ctx.notify.bookingCreated({
                  bookingId: made.id,
                  reference: t.reference,
                  startsAt: t.startsAt,
                })
              })
            }
          }
          return seeOther(paths.bookingDone(lang, result.viewKey))
        }
        case 'token_reused':
          return page(ctx, lang, 409, {
            values,
            problem: 'token_reused',
            earlierViewKey: result.earlierViewKey,
          })
        case 'under_age':
          return page(ctx, lang, 422, { values, problem: 'under_age' })
        // R26a: the page leads with the request form (mode `request_first`, cause `paused`).
        case 'paused':
          return page(ctx, lang, 429, { values })
        case 'phone_limit':
          return page(ctx, lang, 422, { values, problem: 'phone_limit' })
        case 'taken':
          return page(ctx, lang, 409, { values, problem: 'taken', nearest: result.nearest })
      }
    })

    routes.get(paths.bookingDone(lang, ':viewKey'), async ({ ctx, params }) => {
      const b = await ticketBooking(ctx, params.viewKey)
      if (b === null) return errorPage(ctx.renderer, lang, 404, { 'x-robots-tag': 'noindex' })
      return html(200, ctx.renderer.ticket(ticketOf(b), lang), true)
    })

    routes.get(paths.visitIcs(lang, ':viewKey'), async ({ ctx, params }) => {
      const b = await ticketBooking(ctx, params.viewKey)
      if (b === null || b.status === 'cancelled') {
        return errorPage(ctx.renderer, lang, 404, { 'x-robots-tag': 'noindex' })
      }
      return answer(200, ctx.renderer.visitIcs(ticketOf(b), lang), {
        'content-type': 'text/calendar; charset=utf-8',
        'content-disposition': 'attachment; filename="visit.ics"',
        'x-robots-tag': 'noindex',
      })
    })
  }
}
