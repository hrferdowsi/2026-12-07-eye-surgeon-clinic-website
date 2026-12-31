// The sealed records (cr-11-T45; R103, BA-104; architecture 3.10, D51; openapi.yaml
// /{plang}/staff/admin/sealed/, .../page/{n}/, .../{pid}/). Admin only (`admin.erase`): the one
// reader of a record that every other path answers 404 for. Read only, and every opening of a
// record is audited. Its POST deletes the medical part too, while the office's switch allows it.
import { instantAt } from '@clinic/backend/pure'
import {
  one,
  portalPaths,
  toInstant,
  type CoreLang,
  type EntryVM,
  type FieldError,
  type FormValues,
  type StaffMessageVM,
  type StaffRef,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import { loginsByIds } from '../db/index.js'
import {
  SEALED_PER_PAGE,
  sealedById,
  sealedFollowUps,
  sealedPageOf,
  sealedStaffMessages,
  type SealedRow,
} from '../db/sealed.js'
import { intervalOf, pathwayEvents } from '../diary/pathway.js'
import { eraseMedical } from '../records/erase.js'
import { authorOf } from './admin.js'
import { numberError } from './erase.js'
import { portalConversation } from './messages.js'
import { notesBody } from './notes.js'
import { visitsBody } from './payments.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import { forbiddenIn, noticeFor, notFoundIn, sessionOf } from './portal-staff.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { idOf, onlyMethods } from './staff-kit.js'

const instant = (seconds: number) => toInstant(new Date(seconds * 1000))

async function sealedList(ctx: Ctx, lang: CoreLang, page: number): Promise<Response> {
  const [chrome, found] = await Promise.all([
    portalChrome(ctx, sessionOf(ctx), lang),
    sealedPageOf(ctx.db, page),
  ])
  const pages = Math.max(1, Math.ceil(found.total / SEALED_PER_PAGE))
  if (page > pages) return notFoundIn(ctx, lang)
  return portalPage(
    200,
    portalRenderer(ctx).admin.sealed({
      chrome,
      rows: found.rows.map((r) => ({
        id: r.id,
        number: r.number,
        first: r.first_name,
        last: r.last_name,
        sealedAt: instant(r.sealed_at),
      })),
      page,
      pages,
    }),
  )
}

/** The staff messages about the record, read only. */
async function staffMessagesOf(ctx: Ctx, lang: CoreLang, r: SealedRow): Promise<StaffMessageVM[]> {
  const messages = await sealedStaffMessages(ctx.db, r.id)
  const ids = [
    ...new Set(
      messages.flatMap((m) => [m.sender, m.addressee, m.acting_admin].filter((x) => x !== null)),
    ),
  ]
  const people = new Map(
    (ids.length === 0 ? [] : await loginsByIds(ctx.db, ids)).map((p) => [p.id, p]),
  )
  const staffRef = (id: number): StaffRef => {
    const ref = authorOf(people, lang, id, null).login
    return 'patient' in ref ? { id, name: ref.name, role: 'assistant', title: null } : ref
  }
  const person = { id: r.id, number: r.number, first: r.first_name, last: r.last_name }
  return messages.map((m) => ({
    id: m.id,
    threadId: m.thread_id ?? m.id,
    at: instant(m.created_at),
    author: authorOf(people, lang, m.sender, m.acting_admin),
    to: m.addressee === null ? null : staffRef(m.addressee),
    patient: person,
    text: m.text,
    edited: m.edited_at !== null,
    withdrawn: m.withdrawn_at !== null,
    unread: false,
    can: { edit: false, withdraw: false, versions: false },
  }))
}

/** The medical part of a sealed record, read only. Writes the `sealed_open` line first. */
async function sealedRecordPage(
  ctx: Ctx,
  lang: CoreLang,
  r: SealedRow,
  status = 200,
  form: { values: FormValues; errors: FieldError[] } = { values: {}, errors: [] },
): Promise<Response> {
  await audit(ctx, 'sealed_open', { patient: r.id }).run()
  const record = { id: r.id }
  const [chrome, visits, general, own, messages, staffMessages, events, followUps] =
    await Promise.all([
      portalChrome(ctx, sessionOf(ctx), lang),
      visitsBody(ctx, lang, record),
      notesBody(ctx, lang, record, 'general'),
      notesBody(ctx, lang, record, 'private'),
      portalConversation(ctx, lang, r.id),
      staffMessagesOf(ctx, lang, r),
      pathwayEvents(ctx.db, r.id),
      sealedFollowUps(ctx.db, r.id),
    ])
  const ids = [
    ...new Set(
      events.flatMap((e) => (e.acting_admin === null ? [e.author] : [e.author, e.acting_admin])),
    ),
  ]
  const people = new Map(
    (ids.length === 0 ? [] : await loginsByIds(ctx.db, ids)).map((p) => [p.id, p]),
  )
  const notes: EntryVM[] = [general, own]
    .flatMap((s) => ('entries' in s ? s.entries : []))
    .map((n) => ({ ...n, can: { edit: false, withdraw: false, share: false, versions: false } }))
    .sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id)
  return portalPage(
    status,
    portalRenderer(ctx).admin.sealedRecord({
      chrome,
      person: { id: r.id, number: r.number, first: r.first_name, last: r.last_name },
      father: r.father_name,
      birth: r.birth_date,
      sex: r.sex ?? '',
      sealedAt: instant(r.sealed_at),
      visits: ('visits' in visits ? visits.visits : []).map((v) => ({
        ...v,
        can: { payment: false, fee: false, state: false },
      })),
      notes,
      messages,
      staffMessages,
      pathway: events.map((e) => ({
        stage: e.stage,
        at: instantAt(e.at),
        by: authorOf(people, lang, e.author, e.acting_admin),
        surgeryDate: e.surgery_date,
        place: e.place_key,
        procedure: e.procedure,
      })),
      followUps: followUps.map((f) => ({
        dueOn: f.due_on,
        kind: f.kind,
        interval: intervalOf(f.operated_on, f.due_on),
        note: f.note,
        cleared: f.cleared === 1,
      })),
      mayDelete: ctx.config.portal.medical_records_may_be_deleted,
      form: { token: '', ...form, problem: null },
    }),
  )
}

export function registerSealed(routes: RouteTable, lang: CoreLang): void {
  const list = portalPaths.admin.sealed(lang)
  routes.get(list, ({ ctx }) => sealedList(ctx, lang, 1), 'admin.erase')
  onlyMethods(routes, list, false)
  const paged = portalPaths.admin.sealedPage(lang, 2).replace('/2/', '/:n/')
  routes.get(
    paged,
    ({ ctx, params }) => {
      const n = idOf(params.n)
      return n === null ? Promise.resolve(notFoundIn(ctx, lang)) : sealedList(ctx, lang, n)
    },
    'admin.erase',
  )
  onlyMethods(routes, paged, false)

  const path = portalPaths.admin.sealedRecord(lang, 2).replace('/2/', '/:pid/')
  const recordOf = async (ctx: Ctx, pid: string | undefined) => {
    const id = idOf(pid)
    return id === null ? null : sealedById(ctx.db, id)
  }
  routes.get(
    path,
    async ({ ctx, params }) => {
      const r = await recordOf(ctx, params.pid)
      return r === null ? notFoundIn(ctx, lang) : sealedRecordPage(ctx, lang, r)
    },
    'admin.erase',
  )
  // The medical part too: only while the office's switch allows it.
  routes.post(
    path,
    async ({ ctx, params, body }) => {
      if (!ctx.config.portal.medical_records_may_be_deleted) return forbiddenIn(ctx, lang)
      const r = await recordOf(ctx, params.pid)
      if (r === null) return notFoundIn(ctx, lang)
      const errors: FieldError[] = [
        ...(one(body, 'sure') === 'yes' ? [] : [{ field: 'sure', code: 'required' } as const]),
        ...numberError(body, r.number),
      ]
      if (errors.length > 0) {
        return sealedRecordPage(ctx, lang, r, 422, {
          values: { sure: one(body, 'sure'), patient_no: one(body, 'patient_no') },
          errors,
        })
      }
      if (!(await eraseMedical(ctx, r.id))) return notFoundIn(ctx, lang)
      await noticeFor(ctx, 'erased').run()
      return seeOther(list)
    },
    'admin.erase',
  )
  onlyMethods(routes, path, true)
}
