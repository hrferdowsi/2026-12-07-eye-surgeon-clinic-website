// General and private notes on the staff pages, and the shared notes on the portal's "my records"
// (cr-8-T26; R73 to R75, R78; BA-66 to BA-68, BA-71; openapi.yaml /{plang}/staff/patients/{pid}/
// care/, .../private/, /{plang}/staff/notes/{nid}/{op}/, .../versions/, /{plang}/portal/record/;
// P9, P12, P13, P14). The guard has checked the session, Origin, CSRF and the action: writing is
// every staff role (`notes.write`); edit and withdraw are the author or the admin (`notes.edit`,
// the author rule here, 403); share and unshare are a doctor on their own general note or the
// admin (`notes.share`, an assistant 403 at the guard). A private note another login may not read
// answers 404 everywhere (P9). Every write is one batch with its audit line, written only when
// the write changed a row. There is no delete path (R75).
import {
  portalPaths,
  toInstant,
  type CoreLang,
  type EntryVM,
  type FieldError,
  type FormValues,
  type RecordSection,
  type SharedNoteVM,
  type StaffRef,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import { loginsByIds, type PatientRow, type PersonRow } from '../db/index.js'
import {
  noteEditStatement,
  noteForm,
  noteInsertStatement,
  noteShareStatement,
  notesOf,
  noteTextForm,
  noteVersions,
  noteVersionStatement,
  noteWithdrawStatement,
  readableNote,
  sharedNotesOf,
  type NoteKind,
  type NoteRow,
  type Reader,
  type Writer,
} from '../notes/index.js'
import { authorOf } from './admin.js'
import { portalConversation } from './messages.js'
import { recordOf, recordPage } from './patients.js'
import { portalBase } from './portal.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import {
  actingAdminOf,
  actorOf,
  forbiddenIn,
  freshToken,
  LANGS,
  noticeFor,
  notFoundIn,
  sessionOf,
} from './portal-staff.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { getRedirect, idOf, onlyMethods } from './staff-kit.js'

const instant = (seconds: number) => toInstant(new Date(seconds * 1000))

const SECTION: Record<NoteKind, 'care' | 'private'> = { general: 'care', private: 'private' }

function readerOf(ctx: Ctx): Reader {
  const s = sessionOf(ctx)
  return { login: actorOf(s), admin: s.role === 'admin' }
}

function writerOf(ctx: Ctx): Writer {
  const s = sessionOf(ctx)
  return { at: ctx.now, author: actorOf(s), actingAdmin: actingAdminOf(s) }
}

const headingsOf = (ctx: Ctx): string[] => ctx.config.portal.note_headings.map((h) => h.key)

async function peopleOf(ctx: Ctx, ids: Iterable<number>): Promise<Map<number, PersonRow>> {
  const list = [...new Set(ids)]
  return new Map((list.length === 0 ? [] : await loginsByIds(ctx.db, list)).map((p) => [p.id, p]))
}

/** EntryVM, with only the controls the session may use (R75, R78). */
function entryVM(
  n: NoteRow,
  r: Reader,
  role: string,
  people: ReadonlyMap<number, PersonRow>,
  lang: CoreLang,
): EntryVM {
  const mine = n.author === r.login
  const open = n.withdrawn_at === null
  return {
    id: n.id,
    at: instant(n.created_at),
    author: authorOf(people, lang, n.author, n.acting_admin),
    heading: n.heading,
    text: n.text,
    edited: n.edited_at !== null,
    withdrawn: !open,
    shared: n.shared_at !== null,
    can: {
      edit: open && (mine || r.admin),
      withdraw: open && (mine || r.admin),
      share: open && n.kind === 'general' && (r.admin || (role === 'doctor' && mine)),
      versions: n.edited_at !== null && (mine || r.admin),
    },
  }
}

/** The sealed record's page reads it too (cr-11-T45). */
export async function notesBody(
  ctx: Ctx,
  lang: CoreLang,
  p: Pick<PatientRow, 'id'>,
  kind: NoteKind,
  form: { values: FormValues; errors: FieldError[]; problem?: 'withdrawn' } = {
    values: {},
    errors: [],
  },
): Promise<RecordSection> {
  const r = readerOf(ctx)
  const notes = await notesOf(ctx.db, p.id, kind, r)
  const people = await peopleOf(
    ctx,
    notes.flatMap((n) => (n.acting_admin === null ? [n.author] : [n.author, n.acting_admin])),
  )
  const role = sessionOf(ctx).role
  const entries = notes.map((n) => entryVM(n, r, role, people, lang))
  const state = {
    token: '',
    values: form.values,
    errors: form.errors,
    problem: form.problem ?? null,
  }
  return kind === 'general'
    ? { section: 'care', entries, headings: headingsOf(ctx), form: state }
    : { section: 'private', entries, form: state }
}

/** The section a note is shown in, for its record. */
const backTo = (lang: CoreLang, n: NoteRow) =>
  portalPaths.staff.section(lang, n.patient_id, SECTION[n.kind])

function registerSections(routes: RouteTable, lang: CoreLang): void {
  for (const kind of ['general', 'private'] as const) {
    const path = portalPaths.staff.section(lang, 0, SECTION[kind]).replace('/0/', '/:pid/')
    routes.get(
      path,
      async ({ ctx, params }) => {
        const p = await recordOf(ctx, params.pid)
        if (p === null) return notFoundIn(ctx, lang)
        // R63: a merged record's pages are its kept record's.
        if (p.merged_into !== null) {
          return seeOther(portalPaths.staff.section(lang, p.merged_into, SECTION[kind]))
        }
        return recordPage(ctx, lang, p, await notesBody(ctx, lang, p, kind))
      },
      'patients.open',
    )
    routes.post(
      path,
      async ({ ctx, params, body }) => {
        const p = await recordOf(ctx, params.pid)
        if (p?.merged_into !== null) return notFoundIn(ctx, lang)
        const form = noteForm(body, headingsOf(ctx))
        if (!form.ok) {
          return recordPage(ctx, lang, p, await notesBody(ctx, lang, p, kind, form), 422)
        }
        // The heading is a general note's (the allergy mark, R73); a private note has none.
        const heading = kind === 'general' ? form.heading : ''
        const [made] = await ctx.db.batch([
          noteInsertStatement(
            ctx.db,
            { patient: p.id, kind, heading, text: form.text },
            writerOf(ctx),
          ),
          audit(ctx, 'note_create', {
            patient: p.id,
            fields: heading === '' ? ['text'] : ['heading', 'text'],
            afterChange: true,
          }),
        ])
        if (made?.meta.changes !== 1) return notFoundIn(ctx, lang)
        await noticeFor(ctx, 'saved').run()
        return seeOther(portalPaths.staff.section(lang, p.id, SECTION[kind]))
      },
      'notes.write',
    )
    onlyMethods(routes, path, true)
  }
}

type Op = 'edit' | 'withdraw' | 'share' | 'unshare'

const sharing = (op: Op) => op === 'share' || op === 'unshare'

function registerOps(routes: RouteTable, lang: CoreLang): void {
  const today = portalPaths.staff.today(lang)
  for (const op of ['edit', 'withdraw', 'share', 'unshare'] as const satisfies readonly Op[]) {
    const path = portalPaths.staff.note(lang, 0, op).replace('/0/', '/:nid/')
    getRedirect(routes, path, today)
    routes.post(
      path,
      async ({ ctx, params, body }) => {
        const id = idOf(params.nid)
        const r = readerOf(ctx)
        const n = id === null ? null : await readableNote(ctx.db, id, r)
        if (n === null) return notFoundIn(ctx, lang)
        const role = sessionOf(ctx).role
        const mine = n.author === r.login
        // R75: the author or the admin; R78: a doctor's own general note, or the admin.
        if (!mine && !r.admin) return forbiddenIn(ctx, lang)
        const isShare = op === 'share' || op === 'unshare'
        if (isShare && (n.kind !== 'general' || (!r.admin && role !== 'doctor'))) {
          return forbiddenIn(ctx, lang)
        }
        const p = await recordOf(ctx, String(n.patient_id))
        if (p === null) return notFoundIn(ctx, lang)
        // A withdrawn entry cannot be edited, withdrawn again or shared: 409 with problem
        // `withdrawn` on the care or private section (1.13.0, change request note-409-problem).
        const refused = async () =>
          // (Q11) Deleted between the read and the write: 404, not the record's section.
          (await recordOf(ctx, String(p.id))) === null
            ? notFoundIn(ctx, lang)
            : recordPage(
                ctx,
                lang,
                p,
                await notesBody(ctx, lang, p, n.kind, {
                  values: {},
                  errors: [],
                  problem: 'withdrawn',
                }),
                409,
              )
        if (n.withdrawn_at !== null) return refused()
        const w = writerOf(ctx)
        const target = { patient: n.patient_id, afterChange: true }
        let statements
        if (op === 'edit') {
          const form = noteTextForm(body)
          if (!form.ok) {
            // (1.17.0, bug cr-8-sit9-accessibility-2) `edit` names the entry, so the page opens
            // its edit form with the error, not the new-note box.
            const refusedEdit = {
              values: { edit: String(n.id), text: form.values.text ?? '' },
              errors: form.errors,
            }
            return recordPage(ctx, lang, p, await notesBody(ctx, lang, p, n.kind, refusedEdit), 422)
          }
          statements = [
            noteVersionStatement(ctx.db, n.id, w, r.admin),
            noteEditStatement(ctx.db, n.id, form.text, w, r.admin),
            audit(ctx, 'note_edit', { ...target, fields: ['text'] }),
          ]
        } else if (op === 'withdraw') {
          statements = [
            noteVersionStatement(ctx.db, n.id, w, r.admin),
            noteWithdrawStatement(ctx.db, n.id, w, r.admin),
            audit(ctx, 'note_withdraw', { ...target, fields: ['withdrawn'] }),
          ]
        } else {
          statements = [
            noteShareStatement(ctx.db, n.id, op === 'share', w, r.admin),
            audit(ctx, op === 'share' ? 'note_share' : 'note_unshare', {
              ...target,
              fields: ['shared'],
            }),
          ]
        }
        const results = await ctx.db.batch(statements)
        const changed = results[isShare ? 0 : 1]?.meta.changes === 1
        // Withdrawn between the read and the write: the same 409.
        if (!changed && !isShare) return refused()
        if (!changed) {
          // (Q11 d, bug cr-11-sit8-pen-01) Read again: the record is gone 404, the note withdrawn
          // 409. Else it is shared (or not) already: no error, and no word of saving.
          const now = await readableNote(ctx.db, n.id, r)
          if (now === null) return notFoundIn(ctx, lang)
          return now.withdrawn_at === null ? seeOther(backTo(lang, n)) : refused()
        }
        await noticeFor(ctx, 'saved').run()
        // (bug cr-11-sit8-accessibility-1) The edit form posts natively: #done takes the focus.
        return seeOther(op === 'edit' ? `${backTo(lang, n)}#done` : backTo(lang, n))
      },
      sharing(op) ? 'notes.share' : 'notes.edit',
    )
    onlyMethods(routes, path, true)
  }

  // R75, BA-67, BA-68: earlier versions, for the author and the admin; a private note another
  // login may not read is 404, another author's general note 403. Audited as a record read.
  const versions = portalPaths.staff.noteVersions(lang, 0).replace('/0/', '/:nid/')
  routes.get(
    versions,
    async ({ ctx, params }) => {
      const id = idOf(params.nid)
      const r = readerOf(ctx)
      const n = id === null ? null : await readableNote(ctx.db, id, r)
      if (n === null) return notFoundIn(ctx, lang)
      if (n.author !== r.login && !r.admin) return forbiddenIn(ctx, lang)
      const [chrome, rows] = await Promise.all([
        portalChrome(ctx, sessionOf(ctx), lang),
        noteVersions(ctx.db, n.id),
        audit(ctx, 'open', { patient: n.patient_id }).run(),
      ])
      const people = await peopleOf(
        ctx,
        rows.flatMap((v) => (v.acting_admin === null ? [v.editor] : [v.editor, v.acting_admin])),
      )
      return portalPage(
        200,
        portalRenderer(ctx).staffPortal.versions({
          chrome,
          kind: 'note',
          versions: rows.map((v) => ({
            version: v.version,
            at: instant(v.edited_at),
            editor: authorOf(people, lang, v.editor, v.acting_admin),
            text: v.text,
          })),
          back: backTo(lang, n),
        }),
      )
    },
    'notes.versions',
  )
  onlyMethods(routes, versions, false)
}

/** R78: what the patient sees of a record's notes, as SharedNoteVM (the portal's "my records"
 *  and, cr-8-T31, the staff talk section). */
export async function sharedVMs(
  ctx: Ctx,
  lang: CoreLang,
  patientId: number,
): Promise<SharedNoteVM[]> {
  const notes = await sharedNotesOf(ctx.db, patientId)
  const people = await peopleOf(
    ctx,
    notes.map((n) => n.author),
  )
  const ref = (id: number): StaffRef => {
    const a = authorOf(people, lang, id, null).login
    return 'patient' in a ? { id, name: a.name, role: 'doctor', title: null } : a
  }
  return notes.map((n) => ({
    id: n.id,
    at: instant(n.created_at),
    sharedAt: instant(n.shared_at),
    author: ref(n.author),
    heading: n.heading,
    text: n.text,
  }))
}

/** R78, BA-71: the portal's "my records" for the open record: the shared notes and (cr-8-T31,
 *  R77) the conversation. Reads nothing else of `note`; opening it sets nothing read for staff. */
function registerPortalRecord(routes: RouteTable, lang: CoreLang): void {
  routes.get(
    portalPaths.portal.record(lang),
    async ({ ctx }) => {
      const base = await portalBase(ctx, sessionOf(ctx), lang)
      const shared = base.open === null ? [] : await sharedVMs(ctx, lang, base.open.id)
      return portalPage(
        200,
        portalRenderer(ctx).portal.record({
          ...base,
          messages: base.open === null ? [] : await portalConversation(ctx, lang, base.open.id),
          shared,
          form: { token: freshToken(), values: {}, errors: [], problem: null },
        }),
      )
    },
    'portal.view',
  )
  onlyMethods(routes, portalPaths.portal.record(lang), false)
}

export function registerNotes(routes: RouteTable): void {
  for (const lang of LANGS) {
    registerSections(routes, lang)
    registerOps(routes, lang)
    registerPortalRecord(routes, lang)
  }
}
