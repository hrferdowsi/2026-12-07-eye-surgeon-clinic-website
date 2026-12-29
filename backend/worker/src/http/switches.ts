// The list of online services, staff's side (cr-11-T111; openapi.yaml Q20, /staff/switches/; R26b,
// BA-149, MK-88, D58). Every staff role sees it; admin and assistants change it. Which rows and
// languages exist is SWITCH_ROWS, what a sent form means is readSwitches, both of @clinic/shared.
import {
  one,
  portalPaths,
  readChange,
  readSwitches,
  SWITCH_ROWS,
  toInstant,
  writeWas,
  type AuthorVM,
  type CoreLang,
  type HomeServicesVM,
  type StaffSwitchesVM,
  type SwitchChangeVM,
  type SwitchesOff,
  type SwitchRowVM,
} from '@clinic/shared/core'
import { allows } from '../access.js'
import {
  loginsByIds,
  saveSwitchStatements,
  switchesOff,
  switchLines,
  switchStates,
  takeNotice,
  type SwitchLineRow,
  type SwitchStateRow,
} from '../db/index.js'
import { authorOf } from './admin.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import { actingAdminOf, actorOf, LANGS, noticeFor, sessionOf } from './portal-staff.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { onlyMethods } from './staff-kit.js'

const HISTORY = 20

const instant = (s: number) => toInstant(new Date(s * 1000))

type Signed = { actor: number; acting_admin: number | null }
type Author = (line: Signed) => AuthorVM

/** The names behind `lines`, in one read; none when there are no lines. */
async function authors(ctx: Ctx, lang: CoreLang, lines: readonly Signed[]): Promise<Author> {
  const ids = new Set(
    lines.flatMap((l) => (l.acting_admin === null ? [l.actor] : [l.actor, l.acting_admin])),
  )
  const people = ids.size === 0 ? [] : await loginsByIds(ctx.db, [...ids])
  const byId = new Map(people.map((p) => [p.id, p]))
  return (l) => authorOf(byId, lang, l.actor, l.acting_admin)
}

const signed = (r: SwitchStateRow): Signed => ({
  actor: r.changed_by,
  acting_admin: r.acting_admin,
})

/** Every row of the list as `states` has it; `last` while anything of the row is off (R26b). */
function rowsOf(states: readonly SwitchStateRow[], by: Author): SwitchRowVM[] {
  return SWITCH_ROWS.map((row) => {
    const own = states.filter((s) => s.feature === row.feature && s.place === row.place)
    const langs = row.langs.map((lang) => ({
      lang,
      on: !own.some((s) => s.lang === lang && s.is_on === 0),
    }))
    const [newest] = [...own].sort((a, b) => b.changed_at - a.changed_at)
    const off = langs.some((l) => !l.on)
    return {
      row: row.key,
      langs,
      last:
        off && newest !== undefined
          ? { at: instant(newest.changed_at), by: by(signed(newest)) }
          : null,
    }
  })
}

/** What the staff homes say (Q9, MK-88), from the rows their batch read: what is off by row, with
 *  that row's last change; nothing once all is on. */
export async function homeServices(
  ctx: Ctx,
  lang: CoreLang,
  states: readonly SwitchStateRow[],
): Promise<HomeServicesVM> {
  const by = await authors(ctx, lang, states.some((s) => s.is_on === 0) ? states.map(signed) : [])
  const rows = rowsOf(states, by)
  return {
    off: rows.filter((r) => r.langs.some((l) => !l.on)),
    allOff: rows.every((r) => r.langs.every((l) => !l.on)),
  }
}

/** A `switches` line is one row's change as `change` writes it (db/switches.ts). */
const changeOf = (line: SwitchLineRow): SwitchChangeVM[] => readChange(line.fields) ?? []

/** What the reader's own last save changed: their newest lines of one moment, a row once. */
function savedBy(lines: readonly SwitchLineRow[], who: Signed): SwitchChangeVM[] {
  const own = lines.filter((l) => l.actor === who.actor && l.acting_admin === who.acting_admin)
  const out: SwitchChangeVM[] = []
  for (const change of own.filter((l) => l.at === own[0]?.at).flatMap(changeOf)) {
    if (!out.some((c) => c.row === change.row)) out.push(change)
  }
  const order = (c: SwitchChangeVM) => SWITCH_ROWS.findIndex((r) => r.key === c.row)
  return out.sort((a, b) => order(a) - order(b))
}

async function list(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  problem: StaffSwitchesVM['problem'],
): Promise<Response> {
  const session = sessionOf(ctx)
  const [chrome, states, lines, taken] = await Promise.all([
    portalChrome(ctx, session, lang),
    switchStates(ctx.db),
    switchLines(ctx.db, HISTORY),
    // This list's own one-shot notice (P12): taken here, the only page that says it.
    ctx.request.method === 'GET'
      ? takeNotice(ctx.db, session.id, ['switches_saved'])
      : Promise.resolve(null),
  ])
  const by = await authors(ctx, lang, [...states.map(signed), ...lines])
  const rows = rowsOf(states, by)
  const off = Object.fromEntries(
    rows.map((r) => [r.row, r.langs.filter((l) => !l.on).map((l) => l.lang)]),
  ) as unknown as SwitchesOff
  const vm: StaffSwitchesVM = {
    chrome: taken === null ? chrome : { ...chrome, notice: taken },
    rows,
    canChange: allows(session.role, 'site.switches'),
    was: writeWas(off),
    saved:
      taken === null
        ? null
        : savedBy(lines, { actor: actorOf(session), acting_admin: actingAdminOf(session) }),
    history: lines.flatMap((line) =>
      changeOf(line).map((c) => ({ ...c, at: instant(line.at), by: by(line) })),
    ),
    problem,
  }
  return portalPage(status, portalRenderer(ctx).staffPortal.switches(vm))
}

function register(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.staff.switches(lang)
  routes.get(path, ({ ctx }) => list(ctx, lang, 200, null), 'calendar.view')
  routes.post(
    path,
    async ({ ctx, body }) => {
      const session = sessionOf(ctx)
      const answer = readSwitches(await switchesOff(ctx.db), body)
      if (answer.kind === 'refused') return list(ctx, lang, 422, 'not_saved')
      if (answer.kind === 'unchanged') return list(ctx, lang, 200, 'unchanged')
      if (answer.kind === 'ask') {
        // Nothing is saved: the question carries the change.
        const { changes, all, after, change } = answer
        const chrome = await portalChrome(ctx, session, lang)
        const vm = { chrome, changes, all, after, change }
        return portalPage(200, portalRenderer(ctx).staffPortal.switchConfirm(vm))
      }
      // The answered question names every language meant: all of them go to the statement, so that
      // one turned on a moment ago goes off too.
      const asked = body.change === undefined ? null : readChange(one(body, 'change'))
      const [, saved] = await ctx.db.batch(
        saveSwitchStatements(ctx.db, asked ?? answer.changes, {
          now: ctx.now,
          actor: actorOf(session),
          actingAdmin: actingAdminOf(session),
        }),
      )
      // Someone else made the same change a moment ago.
      if (saved?.meta.changes === 0) return list(ctx, lang, 200, 'unchanged')
      await noticeFor(ctx, 'switches_saved').run()
      return seeOther(path)
    },
    'site.switches',
  )
  onlyMethods(routes, path, true)
}

export function registerSwitches(routes: RouteTable): void {
  for (const lang of LANGS) register(routes, lang)
}
