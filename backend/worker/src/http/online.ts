// What a page says about its online services (cr-11-T106, T110; openapi.yaml
// Q20; BA-148, BA-159, BA-160). The address decides: the language of its prefix, and the portal as
// its place. Nothing the visitor sends is looked at.
import {
  SWITCH_ROWS,
  type Lang,
  type SwitchesOff,
  type SwitchesVM,
  type SwitchFeature,
  type SwitchPlace,
  type SwitchState,
} from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import { switchesOff } from '../db/index.js'
import { errorFields } from './log.js'
import type { Ctx } from './routes.js'

export interface Services {
  switches: SwitchesVM
  /** The list could not be read: the page is a 503 that says to call the office, never "on". */
  unknown: boolean
}

/** The row's state in this language; null where there is no such row. */
function stateOf(
  feature: SwitchFeature,
  place: SwitchPlace,
  lang: Lang,
  off: SwitchesOff | null,
): SwitchState | null {
  const row = SWITCH_ROWS.find((r) => r.feature === feature && r.place === place)
  if (!row?.langs.includes(lang)) return null
  if (off === null) return 'unknown'
  return off[row.key].includes(lang) ? 'off' : 'on'
}

/** What a page of this language and place says; `off` null when the list could not be read. */
export function switchesVM(place: SwitchPlace, lang: Lang, off: SwitchesOff | null): SwitchesVM {
  return {
    booking: stateOf('booking', place, lang, off) ?? 'on',
    call: stateOf('call', place, lang, off),
    abroad: stateOf('abroad', place, lang, off),
  }
}

export async function servicesOf(ctx: Ctx, place: SwitchPlace, lang: Lang): Promise<Services> {
  let off: SwitchesOff | null = null
  try {
    off = await switchesOff(ctx.db)
  } catch (err) {
    ctx.log.error(errorFields(err), 'switches.unreadable')
  }
  return { switches: switchesVM(place, lang, off), unknown: off === null }
}

/** (Q20 1.27.11, bugs cr-11-sit4-functional-2-01, -2-04) A form whose token was already accepted
 *  is answered as the same repeat while the service is on. What to draw it with then; null when
 *  the service is on anyway, or the token was not accepted. */
export async function servicesForRepeat(
  ctx: Ctx,
  { switches, unknown }: Services,
  feature: SwitchFeature,
  token: string | null,
  find: (db: D1Database, token: string) => Promise<object | null>,
): Promise<Services | null> {
  if (switches[feature] === 'on' || token === null) return null
  try {
    if ((await find(ctx.db, token)) === null) return null
  } catch (err) {
    // With the list unreadable the database may be down altogether: the 503 stands.
    if (!unknown) throw err
    ctx.log.error(errorFields(err), 'switches.token_unreadable')
    return null
  }
  return { switches: { ...switches, [feature]: 'on' }, unknown: false }
}
