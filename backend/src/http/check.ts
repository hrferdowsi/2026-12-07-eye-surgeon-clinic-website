// /check/ and /check/cancel/ (openapi.yaml check paths; rule 16; R27). Every answer is this
// POST's own page: never a redirect, never the reference or phone in an address, always noindex.
import {
  ALL_LANGS,
  checkForm,
  paths,
  type CheckData,
  type CheckVM,
  type FieldError,
  type FormValues,
  type Lang,
} from '@clinic/shared'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { nowSeconds } from '../clock.js'
import { bookingByReference, immediate, type BookingRecord } from '../db/index.js'
import { bookingOfPair, canCancel, cancelByPatient, ticketOf } from '../diary/index.js'
import { isLimited, limitWindows, phoneSubject, recordAttempt } from '../limits/index.js'
import { bodyOf, clientOf, getRedirect, sendHtml, tell, type RouteDeps } from './forms.js'

/** The check form carries no `form_token` (CheckForm), so its token is empty. */
function formStep(
  values: FormValues,
  errors: FieldError[],
  problem: 'not_found' | 'limited' | null,
): CheckVM {
  return { step: 'form', form: { token: '', values, errors, problem } }
}

function shown(step: 'result' | 'confirm' | 'cancelled', b: BookingRecord, can: boolean): CheckVM {
  return {
    step,
    ticket: ticketOf(b),
    canCancel: can,
    // The hidden fields of the cancel form: the pair, as stored.
    form: { token: '', values: { ref: b.reference, tel: b.phone }, errors: [], problem: null },
  }
}

export function registerCheck(app: FastifyInstance, deps: RouteDeps): void {
  const send = (reply: FastifyReply, lang: Lang, status: number, vm: CheckVM) =>
    sendHtml(reply, status, deps.renderer.check(vm, lang), true)

  /** Field rules, the wrong-try limit, then the pair (rule 16). A wrong pair counts for the
   *  client and for the phone number, in the same transaction as the check of the limit. */
  const lookUp = (
    request: FastifyRequest,
  ): { vm: CheckVM; status: number } | { data: CheckData; booking: BookingRecord } => {
    const form = checkForm(bodyOf(request))
    if (!form.ok) return { status: 422, vm: formStep(form.values, form.errors, null) }
    const window = limitWindows(deps.config).check
    const client = clientOf(request, deps)
    const phone = phoneSubject(deps.clientHashKey, form.data.phone.e164)
    return immediate(deps.db, () => {
      const limited = [client, phone].some((s) =>
        isLimited(deps.db, deps.clock, 'check', s, window),
      )
      if (limited) return { status: 429, vm: formStep(form.values, [], 'limited') }
      const b = bookingOfPair(deps.db, form.data.ref, form.data.phone.e164)
      if (b !== null) return { data: form.data, booking: b }
      recordAttempt(deps.db, deps.clock, 'check', client)
      recordAttempt(deps.db, deps.clock, 'check', phone)
      return { status: 404, vm: formStep(form.values, [], 'not_found') }
    })
  }

  for (const lang of ALL_LANGS) {
    app.get(paths.check(lang), async (_request, reply) =>
      send(reply, lang, 200, formStep({}, [], null)),
    )

    app.post(paths.check(lang), async (request, reply) => {
      const found = lookUp(request)
      if ('vm' in found) return send(reply, lang, found.status, found.vm)
      const now = nowSeconds(deps.clock)
      return send(
        reply,
        lang,
        200,
        shown('result', found.booking, canCancel(deps.config, now, found.booking)),
      )
    })

    getRedirect(app, paths.checkCancel(lang), paths.check(lang))
    app.post(paths.checkCancel(lang), async (request, reply) => {
      const found = lookUp(request)
      if ('vm' in found) return send(reply, lang, found.status, found.vm)
      const b = found.booking
      if (b.status === 'cancelled') return send(reply, lang, 200, shown('cancelled', b, false))
      const now = nowSeconds(deps.clock)
      if (!canCancel(deps.config, now, b)) return send(reply, lang, 409, shown('result', b, false))
      if (!found.data.confirm) return send(reply, lang, 200, shown('confirm', b, true))

      const outcome = cancelByPatient(deps.db, deps.config, deps.clock, b)
      if (outcome === 'too_late') return send(reply, lang, 409, shown('result', b, false))
      if (outcome === 'cancelled') {
        const t = ticketOf(b)
        tell(request, () => {
          deps.notify.bookingCancelled({
            bookingId: b.id,
            reference: t.reference,
            startsAt: t.startsAt,
            by: 'patient',
          })
        })
      }
      const after = bookingByReference(deps.db, b.reference) ?? b
      return send(reply, lang, 200, shown('cancelled', after, false))
    })
  }
}
