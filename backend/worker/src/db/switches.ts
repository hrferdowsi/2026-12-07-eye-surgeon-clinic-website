// The list of online services in D1 (cr-11-T106; openapi.yaml Q20, R26b, D58). `site_switch` holds
// a row for a service, place and language that was ever saved; no row means on. A guarded insert
// carries its own condition on the table; these reads choose the page.
import { SWITCH_ROWS, type SwitchesOff } from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import { all } from './run.js'

/** What is off now, row by row. */
export async function switchesOff(db: D1Database): Promise<SwitchesOff> {
  const rows = await all<{ feature: string; place: string; lang: string }>(
    db,
    'SELECT feature, place, lang FROM site_switch WHERE is_on = 0',
  )
  // Every key of SWITCH_ROWS is filled, which fromEntries cannot tell the compiler.
  return Object.fromEntries(
    SWITCH_ROWS.map((r) => [
      r.key,
      r.langs.filter((l) =>
        rows.some((x) => x.feature === r.feature && x.place === r.place && x.lang === l),
      ),
    ]),
  ) as unknown as SwitchesOff
}
