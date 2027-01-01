// /check/ and /check/cancel/ (openapi.yaml check paths; rule 16; R27; ported from
// backend/src/http/check.ts). Every answer is this POST's own page: never a redirect, never the
// reference or phone in an address, always noindex.
import {
  ALL_LANGS,
  checkForm,
  paths,
  type CheckData,
  type CheckVM,
  type FieldError,
  type FormBody,
  type FormValues,
  type Lang,
} from '@clinic/shared/core'
import { bookingByReference, bookingMustChange, type BookingRecord } from '../db/index.js'
import { bookingOfPair, canCancel, cancelByPatient, detailsOf, ticketOf } from '../diary/index.js'
import { limitWindows, takeCheckPlace } from '../limits.js'
import { tell } from './notify.js'
import { phoneOpens, renewPrefs } from './preferences.js'
import { html, seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'

/** The check form carries no `form_token` (CheckForm), so its token is empty. */
function formStep(
  values: FormValues,
  errors: FieldError[],
  problem: 'not_found' | 'limited' | null,
  ctx: Ctx,
): CheckVM {
  return {
    step: 'form',
    form: { token: '', values, errors, problem },
    phoneCountry: phoneOpens(ctx),
  }
}

/** Every step after the pair matched shows the details, the email masked (R27, BA-101). */
async function shown(
  ctx: Ctx,
  step: 'result' | 'confirm' | 'cancelled',
  b: BookingRecord,
  can: boolean,
): Promise<CheckVM> {
  return {
    step,
    ticket: {
      ...ticketOf(ctx.config, b),
      details: detailsOf(b, true),
      mustChange: await bookingMustChange(ctx.db, b.id),
    },
    canCancel: can,
    // The hidden fields of the cancel form: the pair, as stored.
    form: { token: '', values: { ref: b.reference, tel: b.phone }, errors: [], problem: null },
  }
}

const send = (ctx: Ctx, lang: Lang, status: number, vm: CheckVM) =>
  html(status, ctx.renderer.check(vm, lang), true)

type Looked = { vm: CheckVM; status: number } | { data: CheckData; booking: BookingRecord }

/** Field rules, the wrong-try limit, then the pair (rule 16). Before the lookup a place is taken
 *  for the client and for the phone number together, inside the limit; a wrong pair keeps both
 *  (a wrong try for each), a right pair gives them back. */
async function lookUp(ctx: Ctx, body: FormBody): Promise<Looked> {
  const form = checkForm(body)
  if (!form.ok) return { status: 422, vm: formStep(form.values, form.errors, null, ctx) }
  const window = limitWindows(ctx.config).check
  const [client, phone] = await Promise.all([ctx.client(), ctx.phone(form.data.phone.e164)])
  const place = await takeCheckPlace(ctx.db, ctx.now, client, phone, window)
  if (place === null) return { status: 429, vm: formStep(form.values, [], 'limited', ctx) }
  const b = await bookingOfPair(ctx.db, form.data.ref, form.data.phone.e164)
  if (b === null) return { status: 404, vm: formStep(form.values, [], 'not_found', ctx) }
  await place.release()
  return { data: form.data, booking: b }
}

export function registerCheck(routes: RouteTable): void {
  for (const lang of ALL_LANGS) {
    routes.get(paths.check(lang), ({ ctx }) =>
      Promise.resolve(renewPrefs(ctx, send(ctx, lang, 200, formStep({}, [], null, ctx)))),
    )

    routes.post(paths.check(lang), async ({ ctx, body }) => {
      const found = await lookUp(ctx, body)
      if ('vm' in found) return send(ctx, lang, found.status, found.vm)
      const can = canCancel(ctx.config, ctx.now, found.booking)
      return send(ctx, lang, 200, await shown(ctx, 'result', found.booking, can))
    })

    routes.get(paths.checkCancel(lang), () => Promise.resolve(seeOther(paths.check(lang))))
    routes.post(paths.checkCancel(lang), async ({ ctx, body }) => {
      const found = await lookUp(ctx, body)
      if ('vm' in found) return send(ctx, lang, found.status, found.vm)
      const b = found.booking
      if (b.status === 'cancelled')
        return send(ctx, lang, 200, await shown(ctx, 'cancelled', b, false))
      if (!canCancel(ctx.config, ctx.now, b))
        return send(ctx, lang, 409, await shown(ctx, 'result', b, false))
      if (!found.data.confirm) return send(ctx, lang, 200, await shown(ctx, 'confirm', b, true))

      const outcome = await cancelByPatient(ctx.db, ctx.config, ctx.now, b)
      if (outcome === 'too_late') return send(ctx, lang, 409, await shown(ctx, 'result', b, false))
      if (outcome === 'cancelled') {
        const t = ticketOf(ctx.config, b)
        tell(ctx.log, () => {
          ctx.notify.bookingCancelled({
            bookingId: b.id,
            reference: t.reference,
            startsAt: t.startsAt,
            by: 'patient',
          })
        })
      }
      const after = (await bookingByReference(ctx.db, b.reference)) ?? b
      return send(ctx, lang, 200, await shown(ctx, 'cancelled', after, false))
    })
  }
}
