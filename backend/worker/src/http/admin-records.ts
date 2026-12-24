// Merge, archive and restore by the admin (cr-8-T34; R63, R64; BA-55, BA-56; openapi.yaml
// /{plang}/staff/admin/merge/, .../compare/, .../confirm/, /{plang}/staff/admin/patients/{pid}/
// {op}/; P13, P14). Admin only (`admin.merge`, `admin.archive`; refused while acting, P13).
// `delete` is not served yet: see change request admin-delete-tombstone.
import {
  CHANGEABLE_FIELDS,
  cleanText,
  lengthOf,
  normaliseDigits,
  one,
  parseId,
  portalPaths,
  type CoreLang,
  type FieldError,
  type FormBody,
  type AdminMergeVM,
  type PortalFieldName,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import { patientById, patientIdByNumber, type PatientRow } from '../db/index.js'
import { detailsVM, rowVM } from '../records/index.js'
import {
  archiveStatement,
  mergeCounts,
  mergeStatements,
  requestDoneStatements,
} from '../records/merge.js'
import { isLive, recordPage } from './patients.js'
import { COLUMN_OF } from './portal-pages.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import {
  actingAdminOf,
  actorOf,
  formLists,
  LANGS,
  noticeFor,
  notFoundIn,
  sessionOf,
} from './portal-staff.js'
import { allows } from '../access.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { getRedirect, idOf, onlyMethods } from './staff-kit.js'

const REASON_MAX = 300
const EMPTY_MOVES: AdminMergeVM['moves'] = {
  visits: 0,
  notes: 0,
  messages: 0,
  payments: 0,
  links: 0,
}

type MergeProblem = 'same' | 'merged'

const side = (p: PatientRow) => ({ ...rowVM(p), details: detailsVM(p) })

/** The details that differ between the two records (R63: one row each). */
function differing(keep: PatientRow, other: PatientRow): (typeof CHANGEABLE_FIELDS)[number][] {
  return CHANGEABLE_FIELDS.filter((f) => {
    const column = COLUMN_OF[f]
    return (keep[column] ?? '') !== (other[column] ?? '')
  })
}

async function mergePage(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  vm: {
    keep?: PatientRow | null
    other?: PatientRow | null
    values?: Record<string, string>
    errors?: FieldError[]
    problem?: MergeProblem | null
  } = {},
): Promise<Response> {
  const keep = vm.keep ?? null
  const other = vm.other ?? null
  const both = keep !== null && other !== null && status !== 409
  const [chrome, moves] = await Promise.all([
    portalChrome(ctx, sessionOf(ctx), lang),
    both ? mergeCounts(ctx.db, other.id) : Promise.resolve(EMPTY_MOVES),
  ])
  return portalPage(
    status,
    portalRenderer(ctx).admin.merge({
      chrome,
      step: both ? 'compare' : 'choose',
      keep: keep === null ? null : side(keep),
      other: other === null ? null : side(other),
      differing: both ? (differing(keep, other) as PortalFieldName[]) : [],
      moves,
      form: {
        token: '',
        values: vm.values ?? {},
        errors: vm.errors ?? [],
        problem: vm.problem ?? null,
      },
    }),
  )
}

/** A patient number as typed (Persian digits and spaces allowed), to its record. */
async function recordByNumber(ctx: Ctx, typed: string): Promise<PatientRow | null> {
  const number = normaliseDigits(typed).replace(/\s/g, '')
  if (!/^[1-9]\d{6}$/.test(number)) return null
  const id = await patientIdByNumber(ctx.db, number)
  return id === null ? null : patientById(ctx.db, id)
}

function registerMerge(routes: RouteTable, lang: CoreLang): void {
  const choose = portalPaths.admin.merge(lang)
  routes.get(choose, ({ ctx }) => mergePage(ctx, lang, 200), 'admin.merge')
  onlyMethods(routes, choose, false)

  // R63, DS-64: side by side, the details that differ and what moves.
  const compare = portalPaths.admin.mergeCompare(lang)
  getRedirect(routes, compare, choose)
  routes.post(
    compare,
    async ({ ctx, body }) => {
      const values = { keep: one(body, 'keep'), other: one(body, 'other') }
      const [keep, other] = await Promise.all([
        recordByNumber(ctx, values.keep),
        recordByNumber(ctx, values.other),
      ])
      if (keep === null || other === null) return notFoundIn(ctx, lang)
      if (keep.id === other.id) {
        return mergePage(ctx, lang, 409, { keep, other, values, problem: 'same' })
      }
      if (!isLive(keep) || !isLive(other)) {
        return mergePage(ctx, lang, 409, { keep, other, values, problem: 'merged' })
      }
      return mergePage(ctx, lang, 200, { keep, other, values })
    },
    'admin.merge',
  )
  onlyMethods(routes, compare, true)

  // One batch (architecture 3.9); notice `merged`; to the kept record.
  const confirm = portalPaths.admin.mergeConfirm(lang)
  getRedirect(routes, confirm, choose)
  routes.post(
    confirm,
    async ({ ctx, body }) => {
      const keepId = parseId(one(body, 'keep'))
      const otherId = parseId(one(body, 'other'))
      const [keep, other] = await Promise.all([
        keepId === null ? null : patientById(ctx.db, keepId),
        otherId === null ? null : patientById(ctx.db, otherId),
      ])
      if (keep === null || other === null) return notFoundIn(ctx, lang)
      const values: Record<string, string> = { keep: keep.number, other: other.number }
      if (keep.id === other.id) {
        return mergePage(ctx, lang, 409, { keep, other, values, problem: 'same' })
      }
      if (!isLive(keep) || !isLive(other)) {
        return mergePage(ctx, lang, 409, { keep, other, values, problem: 'merged' })
      }
      const fields = differing(keep, other)
      const picked = fields.filter((f) => one(body, `pick_${f}`) === 'other')
      for (const f of picked) values[`pick_${f}`] = 'other'
      if (one(body, 'sure') !== 'yes') {
        return mergePage(ctx, lang, 422, {
          keep,
          other,
          values,
          errors: [{ field: 'sure', code: 'required' }],
        })
      }
      const requestId = parseId(one(body, 'request'))
      const s = sessionOf(ctx)
      const w = { at: ctx.now, author: actorOf(s), actingAdmin: actingAdminOf(s) }
      await ctx.db.batch([
        ...mergeStatements(
          ctx.db,
          keep.id,
          other.id,
          picked.map((f) => COLUMN_OF[f]),
          ctx.now,
        ),
        // P14: the merge names both records (one line each, the fields copied on the kept one).
        audit(ctx, 'patient_merge', { patient: keep.id, fields: picked, afterChange: true }),
        audit(ctx, 'patient_merge', { patient: other.id }),
        ...(requestId === null
          ? []
          : requestDoneStatements(ctx.db, requestId, w, {
              merged: { id: other.id, into: keep.id },
            })),
        noticeFor(ctx, 'merged'),
      ])
      return seeOther(portalPaths.staff.patient(lang, keep.id))
    },
    'admin.merge',
  )
  onlyMethods(routes, confirm, true)
}

/** R64, BA-56: archive (needs `sure=yes` and a reason) and restore. */
function registerArchive(routes: RouteTable, lang: CoreLang): void {
  for (const op of ['archive', 'restore'] as const) {
    const path = portalPaths.admin.patient(lang, 2, op).replace('/2/', '/:pid/')
    getRedirect(routes, path, portalPaths.admin.home(lang))
    routes.post(
      path,
      async ({ ctx, params, body }) => {
        const id = idOf(params.pid)
        const p = id === null ? null : await patientById(ctx.db, id)
        if (!isLive(p)) return notFoundIn(ctx, lang)
        const again = (status: number, errors: FieldError[], form: FormBody = {}) =>
          recordPage(
            ctx,
            lang,
            p,
            {
              section: 'details',
              details: detailsVM(p),
              form: {
                token: '',
                values: { sure: one(form, 'sure'), reason: one(form, 'reason') },
                errors,
                problem: null,
              },
              canEdit: allows(sessionOf(ctx).role, 'patients.edit'),
              ...formLists(ctx),
            },
            status,
          )
        if (op === 'archive') {
          const reason = cleanText(one(body, 'reason'))
          const errors: FieldError[] = []
          if (one(body, 'sure') !== 'yes') errors.push({ field: 'sure', code: 'required' })
          if (reason === '') errors.push({ field: 'reason', code: 'required' })
          else if (lengthOf(reason) > REASON_MAX) errors.push({ field: 'reason', code: 'too_long' })
          if (errors.length > 0) return again(422, errors, body)
        }
        const requestId = parseId(one(body, 'request'))
        const s = sessionOf(ctx)
        const w = { at: ctx.now, author: actorOf(s), actingAdmin: actingAdminOf(s) }
        const [changed] = await ctx.db.batch([
          archiveStatement(ctx.db, p.id, op, ctx.now),
          audit(ctx, op === 'archive' ? 'patient_archive' : 'patient_restore', {
            patient: p.id,
            afterChange: true,
          }),
          ...(requestId === null
            ? []
            : requestDoneStatements(ctx.db, requestId, w, {
                archived: { id: p.id, at: op === 'archive' ? ctx.now : null },
              })),
        ])
        // Already archived (or already restored): 409 `already`, nothing written.
        if (changed?.meta.changes !== 1) return again(409, [])
        await noticeFor(ctx, op === 'archive' ? 'archived' : 'restored').run()
        return seeOther(portalPaths.staff.patient(lang, p.id))
      },
      'admin.archive',
    )
    onlyMethods(routes, path, true)
  }
}

export function registerAdminRecords(routes: RouteTable): void {
  for (const lang of LANGS) {
    registerMerge(routes, lang)
    registerArchive(routes, lang)
  }
}
