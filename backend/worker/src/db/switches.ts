// The list of online services in D1 (cr-11-T106; openapi.yaml Q20, R26b, D58). `site_switch` holds
// a row for a service, place and language that was ever saved; no row means on. A guarded insert
// carries its own condition on the table; these reads choose the page.
import { SWITCH_ROWS, type SwitchChangeVM, type SwitchesOff } from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement } from '../bindings.js'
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

export interface SwitchStateRow {
  feature: string
  place: string
  lang: string
  is_on: number
  changed_at: number
  changed_by: number
  acting_admin: number | null
}

/** (cr-11-T111) Every row ever saved, with its last change: the staff's list and homes. */
export function switchStateStatement(db: D1Database): D1PreparedStatement {
  return db.prepare(
    'SELECT feature, place, lang, is_on, changed_at, changed_by, acting_admin FROM site_switch',
  )
}

export async function switchStates(db: D1Database): Promise<SwitchStateRow[]> {
  return (await switchStateStatement(db).all<SwitchStateRow>()).results
}

/** The asked states as rows of `?1`, a JSON list, with whether the table says otherwise now. */
const ASKED = `SELECT key AS at, value ->> 'f' AS feature, value ->> 'p' AS place,
    value ->> 'l' AS lang, value ->> 'on' AS is_on
  FROM json_each(?1)`
const CHANGES = `asked.is_on <> coalesce((SELECT s.is_on FROM site_switch s
    WHERE s.feature = asked.feature AND s.place = asked.place AND s.lang = asked.lang), 1)`

/** (cr-11-T111, Q20) One save, for the caller's batch(): first one `switches` line for each row
 *  that really changes, then the change, both from one list and both judged against the table as it
 *  is inside the batch. What is as asked already is passed over, so nothing else is touched. */
export function saveSwitchStatements(
  db: D1Database,
  asked: readonly SwitchChangeVM[],
  who: { now: number; actor: number; actingAdmin: number | null },
): [D1PreparedStatement, D1PreparedStatement] {
  const list = JSON.stringify(
    asked.flatMap((c) => {
      const row = SWITCH_ROWS.find((r) => r.key === c.row)
      return (row?.langs ?? []).flatMap((l) =>
        c.off.includes(l) || c.on.includes(l)
          ? [{ f: row?.feature, p: row?.place, l, on: c.on.includes(l) ? 1 : 0 }]
          : [],
      )
    }),
  )
  return [
    db
      .prepare(
        `INSERT INTO audit (at, actor, acting_admin, action, patient_id, target_login, fields)
         SELECT ?2, ?3, ?4, 'switches', NULL, NULL,
           feature || '.' || place || ':' || group_concat(lang || '=' || is_on, ',')
         FROM (SELECT * FROM (${ASKED}) AS asked WHERE ${CHANGES} ORDER BY at)
         GROUP BY feature, place ORDER BY min(at)`,
      )
      .bind(list, who.now, who.actor, who.actingAdmin),
    db
      .prepare(
        `INSERT INTO site_switch (feature, place, lang, is_on, changed_at, changed_by, acting_admin)
         SELECT feature, place, lang, is_on, ?2, ?3, ?4 FROM (${ASKED}) AS asked
         WHERE ${CHANGES}
         ON CONFLICT (feature, place, lang) DO UPDATE SET is_on = excluded.is_on,
           changed_at = excluded.changed_at, changed_by = excluded.changed_by,
           acting_admin = excluded.acting_admin`,
      )
      .bind(list, who.now, who.actor, who.actingAdmin),
  ]
}

export interface SwitchLineRow {
  at: number
  actor: number
  acting_admin: number | null
  fields: string
}

/** The newest `limit` changes of the list, newest first (index audit_action). */
export function switchLines(db: D1Database, limit: number): Promise<SwitchLineRow[]> {
  return all<SwitchLineRow>(
    db,
    `SELECT at, actor, acting_admin, fields FROM audit WHERE action = 'switches'
     ORDER BY at DESC, id DESC LIMIT ?1`,
    limit,
  )
}
