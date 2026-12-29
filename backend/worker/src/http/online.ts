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
