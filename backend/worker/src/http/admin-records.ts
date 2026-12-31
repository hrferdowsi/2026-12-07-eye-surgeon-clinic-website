// Merge, archive and restore by the admin (cr-8-T34; R63, R64; BA-55, BA-56; openapi.yaml
// /{plang}/staff/admin/merge/, .../compare/, .../confirm/, /{plang}/staff/admin/patients/{pid}/
// {op}/; P13, P14). Admin only (`admin.merge`, `admin.archive`; refused while acting, P13).
// Delete erases the record in place (change request admin-delete-tombstone, contract 1.16.0).
import {
  CHANGEABLE_FIELDS,
  cleanText,
  lengthOf,
  nameKey,
  normaliseDigits,
  one,
  parseId,
  pickSent,
  portalPaths,
  type CoreLang,
  type FieldError,
  type FormBody,
  type AdminMergeVM,
  type PortalFieldName,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import { patientById, patientIdByNumber, type PatientRow } from '../db/index.js'
import { ownLoginIds } from '../records/email.js'
import { detailsVM, rowVM } from '../records/index.js'
import { selfLinkEmailStatements } from '../records/links.js'
import {
  archiveStatement,
  deleteStatements,
  isEmptyRecord,
  isEraseAsked,
  mergeCounts,
  mergeStatements,
  recordActionStatement,
  requestAnswers,
  requestDoneStatements,
} from '../records/merge.js'
import { requestById } from '../office/requests.js'
import { isLive, recordPage } from './patients.js'
import { emptyPick, patientPick, suggestionOf } from './pick.js'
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

type MergeProblem = 'same' | 'merged' | 'search_limited'
type MergePick = NonNullable<AdminMergeVM['pick']>

const side = (p: PatientRow) => ({ ...rowVM(p), details: detailsVM(p) })

/** (cr-11) The English pair is compared too; the emergency contact stays one row (`em_name`),
 *  which moves its split with it. */
const DIFFERING = [...CHANGEABLE_FIELDS, 'first_en', 'last_en'] as const

/** The details that differ between the two records (R63: one row each). */
function differing(keep: PatientRow, other: PatientRow): (typeof DIFFERING)[number][] {
  return DIFFERING.filter((f) => {
    const column = COLUMN_OF[f]
    return (keep[column] ?? '') !== (other[column] ?? '')
  })
}

/** (cr-11) The kept record's loose names once the picked names are its own, or null when no
 *  name is picked. */
function namesAfter(
  keep: PatientRow,
  other: PatientRow,
  picked: readonly string[],
): { name_key: string; name_key_en: string } | null {
  if (!picked.some((f) => ['first', 'last', 'first_en', 'last_en'].includes(f))) return null
  const from = (field: string) => (picked.includes(field) ? other : keep)
  return {
    name_key: nameKey(`${from('first').first_name}${from('last').last_name}`),
    name_key_en: nameKey(`${from('first_en').first_name_en}${from('last_en').last_name_en}`),
  }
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
    pick?: MergePick
  } = {},
): Promise<Response> {
  const keep = vm.keep ?? null
  const other = vm.other ?? null
  const both = keep !== null && other !== null && status !== 409
  // (1.24.0, Q16) The choose step's two look-ups, with the records already chosen.
  const chosen = (p: PatientRow | null) => emptyPick('', isLive(p) ? suggestionOf(p) : null)
  const pick = both ? null : (vm.pick ?? { keep: chosen(keep), other: chosen(other) })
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
      pick,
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
      const sent = { keep: pickSent(body, 'keep'), other: pickSent(body, 'other') }
      const values = { keep: one(body, 'keep'), other: one(body, 'other') }
      const [keep, other] = await Promise.all([
        recordByNumber(ctx, values.keep),
        recordByNumber(ctx, values.other),
      ])
      const records = { keep, other }
      /** The choose step: each field's rows are without the record chosen in the other, archived
       *  ones included (R63). `search` names the fields whose rows are shown. */
      const choose = async (
        status: number,
        search: readonly ('keep' | 'other')[],
        errors: FieldError[] = [],
      ) => {
        const field = (name: 'keep' | 'other', opposite: 'keep' | 'other') => {
          const searching = search.includes(name)
          const row = searching || sent[name].act === 'clear' ? null : records[name]
          return patientPick(ctx, sent[name], isLive(row) ? row : null, searching, {
            archived: true,
            except: records[opposite]?.id ?? null,
          })
        }
        // One after the other: each search is counted.
        const first = await field('keep', 'other')
        const second = await field('other', 'keep')
        const limited = first.limited || second.limited
        const pick = { keep: first.pick, other: second.pick }
        return mergePage(ctx, lang, limited ? 429 : status, {
          values,
          errors: limited ? [] : errors,
          problem: limited ? 'search_limited' : null,
          pick,
        })
      }
      // Q16: `find`, `pick` and `clear` compare nothing and check nothing.
      if (sent.keep.act !== null || sent.other.act !== null) {
        return choose(
          200,
          (['keep', 'other'] as const).filter((f) => sent[f].act === 'find'),
        )
      }
      // (1.20.0, bugs cr-8-accessibility-p1-3, cr-8-sit11-accessibility-2) An empty, malformed or
      // unknown number (a merged or deleted record counts as none) is the choose step again.
      if (!isLive(keep) || !isLive(other)) {
        const bad = (['keep', 'other'] as const).filter((f) => !isLive(records[f]))
        const errors: FieldError[] = bad.map((f) => ({
          field: f,
          code: sent[f].error ?? (values[f].trim() === '' ? 'required' : 'invalid'),
        }))
        return choose(
          422,
          bad.filter((f) => sent[f].error === 'choose'),
          errors,
        )
      }
      if (keep.id === other.id) {
        return mergePage(ctx, lang, 409, { keep, other, values, problem: 'same' })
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
      // (Bug cr-8-sit9-pen-01) `request` must be an open merge request for these two records.
      const requestId = await requestOf(ctx, body, { merge: { keep: keep.id, other: other.id } })
      if (requestId === undefined) {
        return mergePage(ctx, lang, 422, {
          keep,
          other,
          values: { ...values, sure: 'yes', request: one(body, 'request').trim() },
          errors: [{ field: 'request', code: 'invalid' }],
        })
      }
      const s = sessionOf(ctx)
      const w = { at: ctx.now, author: actorOf(s), actingAdmin: actingAdminOf(s) }
      // (cr-11-T67, Q13 a) The two sides meet: an empty email is filled from the other.
      const owners = await ownLoginIds(ctx.db, [keep.id, other.id])
      const merge = mergeStatements(
        ctx.db,
        keep.id,
        other.id,
        picked.map((f) => COLUMN_OF[f]),
        ctx.now,
        namesAfter(keep, other, picked),
      )
      // (cr-11-arch-7) The emails meet before the tombstone, under the merge's own guard.
      const tombstone = merge.length - 1
      const emails = owners.flatMap((login) =>
        selfLinkEmailStatements(ctx, login, keep.id, null, null, other.id),
      )
      const results = await ctx.db.batch([
        ...merge.slice(0, tombstone),
        ...emails,
        ...merge.slice(tombstone),
        // P14: the merge names both records (one line each, the fields copied on the kept one).
        // The first is written only when the tombstone before it was, the second only with it.
        audit(ctx, 'patient_merge', { patient: keep.id, fields: picked, afterChange: true }),
        audit(ctx, 'patient_merge', { patient: other.id, afterChange: true }),
        ...(requestId === null
          ? []
          : requestDoneStatements(
              ctx.db,
              requestId,
              w,
              { merged: { id: other.id, into: keep.id } },
              true,
            )),
      ])
      // (Bug cr-11-sit4-pen-03) The tombstone, the merge's last statement, changed nothing: one of
      // the two was merged or deleted meanwhile.
      if (results[tombstone + emails.length]?.meta.changes !== 1) {
        const [keptNow, otherNow] = await Promise.all([
          patientById(ctx.db, keep.id),
          patientById(ctx.db, other.id),
        ])
        return mergePage(ctx, lang, 409, {
          keep: keptNow,
          other: otherNow,
          values,
          problem: 'merged',
        })
      }
      await noticeFor(ctx, 'merged').run()
      return seeOther(portalPaths.staff.patient(lang, keep.id))
    },
    'admin.merge',
  )
  onlyMethods(routes, confirm, true)
}

/** R64, BA-56: archive and delete (each needs `sure=yes` and a reason) and restore (a reason
 *  optional). The reason goes to record_action in the same batch (change request
 *  admin-delete-tombstone). Delete erases the record in place and goes to the admin's home. */
function registerArchive(routes: RouteTable, lang: CoreLang): void {
  for (const op of ['archive', 'restore', 'delete'] as const) {
    const path = portalPaths.admin.patient(lang, 2, op).replace('/2/', '/:pid/')
    getRedirect(routes, path, portalPaths.admin.home(lang))
    routes.post(
      path,
      async ({ ctx, params, body }) => {
        const id = idOf(params.pid)
        const p = id === null ? null : await patientById(ctx.db, id)
        if (!isLive(p)) return notFoundIn(ctx, lang)
        const again = (
          status: number,
          errors: FieldError[],
          problem: 'already' | 'not_empty' | null = null,
          sent: Record<string, string> = {},
        ) =>
          recordPage(
            ctx,
            lang,
            p,
            {
              section: 'details',
              details: detailsVM(p),
              form: {
                token: '',
                // (1.18.0, change request admin-action-op) `op` from the path names the form.
                values: { op, sure: one(body, 'sure'), reason: one(body, 'reason'), ...sent },
                errors,
                problem,
              },
              canEdit: allows(sessionOf(ctx).role, 'patients.edit'),
              ...formLists(ctx),
            },
            status,
          )
        const reason = cleanText(one(body, 'reason'))
        const errors: FieldError[] = []
        if (op !== 'restore') {
          if (one(body, 'sure') !== 'yes') errors.push({ field: 'sure', code: 'required' })
          if (reason === '') errors.push({ field: 'reason', code: 'required' })
        }
        if (lengthOf(reason) > REASON_MAX) errors.push({ field: 'reason', code: 'too_long' })
        if (errors.length > 0) return again(422, errors)
        if (op === 'delete' && !(await isEmptyRecord(ctx.db, p.id))) {
          return again(409, [], 'not_empty')
        }
        const badRequest = () =>
          again(422, [{ field: 'request', code: 'invalid' }], null, {
            request: one(body, 'request').trim(),
          })
        // (1.27.9, R103) Not while the patient's erase request is open, cited or not.
        if (op === 'delete' && (await isEraseAsked(ctx.db, p.id))) return badRequest()
        // (Bug cr-8-sit9-pen-01) `request` must be an open request for this action and record.
        const requestId = await requestOf(ctx, body, { op, id: p.id })
        if (requestId === undefined) return badRequest()
        const s = sessionOf(ctx)
        const w = { at: ctx.now, author: actorOf(s), actingAdmin: actingAdminOf(s) }
        const [head, ...rest] =
          op === 'delete'
            ? deleteStatements(ctx.db, p.id, ctx.now)
            : [archiveStatement(ctx.db, p.id, op, ctx.now)]
        if (head === undefined) throw new Error('no statement')
        const [changed] = await ctx.db.batch([
          head,
          // Each of these two runs only when the one before it wrote its row.
          recordActionStatement(ctx.db, p.id, op, reason, w),
          audit(ctx, AUDIT_OF[op], { patient: p.id, afterChange: true }),
          // (1.20.0, bug cr-8-sit11-pen-01) Straight after that chain, so the request is done
          // only when this batch archived or deleted the record; a 409 writes nothing.
          ...(requestId === null || op === 'restore'
            ? []
            : requestDoneStatements(
                ctx.db,
                requestId,
                w,
                op === 'delete'
                  ? { deleted: { id: p.id, at: ctx.now } }
                  : { archived: { id: p.id, at: ctx.now } },
                true,
              )),
          ...rest,
        ])
        // Nothing written: already archived or restored (409 `already`), or (delete) an erase
        // request arrived meanwhile (422), or the record gained a visit, note, message or payment
        // (409 `not_empty`).
        if (changed?.meta.changes !== 1) {
          if (op === 'delete' && (await isEraseAsked(ctx.db, p.id))) return badRequest()
          return again(409, [], op === 'delete' ? 'not_empty' : 'already')
        }
        await noticeFor(ctx, NOTICE_OF[op]).run()
        return seeOther(
          op === 'delete' ? portalPaths.admin.home(lang) : portalPaths.staff.patient(lang, p.id),
        )
      },
      'admin.archive',
    )
    onlyMethods(routes, path, true)
  }
}

/** The `request` a merge, archive, restore or delete acts on: null when none was sent, its id
 *  when it is an open request for exactly this action (requestAnswers), else undefined (422). */
async function requestOf(
  ctx: Ctx,
  body: FormBody,
  action: Parameters<typeof requestAnswers>[1],
): Promise<number | null | undefined> {
  const raw = one(body, 'request').trim()
  if (raw === '') return null
  const id = parseId(raw)
  const req = id === null ? null : await requestById(ctx.db, id)
  return id !== null && requestAnswers(req, action) ? id : undefined
}

const AUDIT_OF = {
  archive: 'patient_archive',
  restore: 'patient_restore',
  delete: 'patient_delete',
} as const
const NOTICE_OF = { archive: 'archived', restore: 'restored', delete: 'deleted' } as const

export function registerAdminRecords(routes: RouteTable): void {
  for (const lang of LANGS) {
    registerMerge(routes, lang)
    registerArchive(routes, lang)
  }
}
