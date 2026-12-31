// Staff messages, the patient conversation and questions (cr-8-T31; R75 to R77; BA-69, BA-70;
// openapi.yaml /{plang}/staff/messages/, .../{tid}/, .../{mid}/{op}/,
// /{plang}/staff/patients/{pid}/messages/, .../talk/, /{plang}/staff/talk/{mid}/{op}/,
// /{plang}/portal/record/reply/; P9, P13, P14). The guard has checked the session, Origin, CSRF
// and the route's action. A thread the session may not read is 404 (P9); an edit or withdrawal
// by anyone but the author or the admin is 403. Every write is one batch with its audit line.
import {
  cleanText,
  entryEditForm,
  lengthOf,
  one,
  parseId,
  pickSent,
  portalPaths,
  staffMessageForm,
  toInstant,
  type CoreLang,
  type FieldError,
  type FormBody,
  type FormValues,
  type PatientMessageVM,
  type PatientSuggestionVM,
  type PickVM,
  type PersonRef,
  type StaffMessageVM,
  type StaffRef,
} from '@clinic/shared/core'
import type { PortalSession } from '../auth/sessions.js'
import { audit } from '../audit.js'
import { anyDeleted } from '../db/live.js'
import {
  loginsByIds,
  patientById,
  patientRefsByIds,
  type PatientRow,
  type PersonRow,
} from '../db/index.js'
import {
  answeredIds,
  editStatement,
  isStaffLogin,
  markRepliesRead,
  markThreadRead,
  messageVersions,
  newThreadStatement,
  patientMessageById,
  replyStatement,
  unreadStatement,
  staffLogins,
  staffMessageById,
  talkInsertStatement,
  talkOf,
  talkPageOf,
  threadOf,
  threadsFor,
  unreadReplies,
  versionStatement,
  withdrawStatement,
  type ListCursor,
  type PatientMessageRow,
  type Reader,
  type StaffMessageRow,
  type Writer,
} from '../notes/messages.js'
import { authorOf } from './admin.js'
import { conversationList, cursorOf, listPath, type ListFilter } from './conversations.js'
import { sharedVMs } from './notes.js'
import { isLive, recordOf, recordPage } from './patients.js'
import { emptyPick, patientPick } from './pick.js'
import { namesAnotherRecord, portalBase } from './portal.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import {
  actingAdminOf,
  actorOf,
  forbiddenIn,
  LANGS,
  noticeFor,
  notFoundIn,
  sessionOf,
} from './portal-staff.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { getRedirect, idOf, onlyMethods } from './staff-kit.js'

const instant = (seconds: number) => toInstant(new Date(seconds * 1000))

/** R77: a patient's reply is at most 1 000 code points. */
export const REPLY_MAX = 1000

const readerOf = (s: PortalSession): Reader => ({ login: actorOf(s), admin: s.role === 'admin' })
const writerOf = (ctx: Ctx): Writer => {
  const s = sessionOf(ctx)
  return { at: ctx.now, author: actorOf(s), actingAdmin: actingAdminOf(s) }
}

async function peopleOf(ctx: Ctx, ids: Iterable<number>): Promise<Map<number, PersonRow>> {
  const list = [...new Set(ids)]
  return new Map((list.length === 0 ? [] : await loginsByIds(ctx.db, list)).map((p) => [p.id, p]))
}

async function patientRefs(ctx: Ctx, ids: Iterable<number>): Promise<Map<number, PersonRef>> {
  const list = [...new Set(ids)]
  const rows = list.length === 0 ? [] : await patientRefsByIds(ctx.db, list)
  return new Map(
    rows.map((p) => [p.id, { id: p.id, number: p.number, first: p.first_name, last: p.last_name }]),
  )
}

function staffRef(people: ReadonlyMap<number, PersonRow>, lang: CoreLang, id: number): StaffRef {
  const ref = authorOf(people, lang, id, null).login
  return 'patient' in ref ? { id, name: ref.name, role: 'assistant', title: null } : ref
}

/** StaffMessageVM rows with their people, in two reads. */
async function staffMessageVMs(
  ctx: Ctx,
  lang: CoreLang,
  rows: readonly StaffMessageRow[],
): Promise<StaffMessageVM[]> {
  const session = sessionOf(ctx)
  const me = actorOf(session)
  const admin = session.role === 'admin'
  const logins = rows.flatMap((m) => [
    m.sender,
    ...(m.addressee === null ? [] : [m.addressee]),
    ...(m.acting_admin === null ? [] : [m.acting_admin]),
  ])
  const [people, patients] = await Promise.all([
    peopleOf(ctx, logins),
    patientRefs(
      ctx,
      rows.flatMap((m) => (m.patient_id === null ? [] : [m.patient_id])),
    ),
  ])
  return rows.map((m) => {
    const mine = m.sender === me || admin
    const live = m.withdrawn_at === null
    return {
      id: m.id,
      threadId: m.thread_id ?? m.id,
      at: instant(m.created_at),
      author: authorOf(people, lang, m.sender, m.acting_admin),
      to: m.addressee === null ? null : staffRef(people, lang, m.addressee),
      patient: m.patient_id === null ? null : (patients.get(m.patient_id) ?? null),
      // (1.18.0, bug cr-8-sit10-functional-2) A withdrawn one keeps its text, struck through, for
      // those who could read it (R75, DS-74).
      text: m.text,
      edited: m.edited_at !== null,
      withdrawn: !live,
      unread: m.unread === 1,
      can: { edit: mine && live, withdraw: mine && live, versions: mine },
    }
  })
}

/** PatientMessageVM rows of a conversation, for staff or for the patient's login. */
async function patientMessageVMs(
  ctx: Ctx,
  lang: CoreLang,
  rows: readonly PatientMessageRow[],
  repliedAfter = false,
): Promise<PatientMessageVM[]> {
  const session = sessionOf(ctx)
  const me = actorOf(session)
  // (1.18.0, bug cr-8-sit10-functional-2) Staff keep a withdrawn message's text (R75, DS-74);
  // the patient's own page shows only that it was withdrawn.
  const staff = session.role !== 'patient'
  const people = await peopleOf(
    ctx,
    rows.flatMap((m) => [m.author, ...(m.acting_admin === null ? [] : [m.acting_admin])]),
  )
  const answered = answeredIds(rows, repliedAfter)
  return rows.map((m) => ({
    id: m.id,
    at: instant(m.created_at),
    author: authorOf(people, lang, m.author, m.acting_admin, m.record_name),
    fromPatient: m.from_patient === 1,
    mine: m.author === me,
    isQuestion: m.is_question === 1,
    answered: answered.has(m.id),
    text: m.withdrawn_at === null || staff ? m.text : '',
    edited: m.edited_at !== null,
    withdrawn: m.withdrawn_at !== null,
  }))
}

/** The portal's conversation of the open record (PortalRecordVM.messages). */
export async function portalConversation(
  ctx: Ctx,
  lang: CoreLang,
  patient: number,
): Promise<PatientMessageVM[]> {
  return patientMessageVMs(ctx, lang, await talkOf(ctx.db, patient))
}

async function staffList(ctx: Ctx, lang: CoreLang): Promise<StaffRef[]> {
  const logins = await staffLogins(ctx.db)
  const people = await peopleOf(
    ctx,
    logins.map((l) => l.id),
  )
  return logins.map((l) => staffRef(people, lang, l.id))
}

/** R76: a new thread, with its unread marks, audit line and notice `sent`; its id. */
async function startThread(
  ctx: Ctx,
  message: { to: number | null; patient: number | null; text: string },
): Promise<number> {
  const w = writerOf(ctx)
  const [made] = await ctx.db.batch([
    newThreadStatement(ctx.db, message, w),
    audit(ctx, 'message_send', { patient: message.patient, afterChange: true }),
    unreadStatement(ctx.db, w),
  ])
  const id = (made?.results[0] as { id?: number } | undefined)?.id ?? 0
  if (id !== 0) await noticeFor(ctx, 'sent').run()
  return id
}

/** (cr-11-T81, Q16, R76) The page of a new message: the patient it is about is chosen with a
 *  look-up. It sends by the rules of the POST on the messages page and ends on the thread. */
function registerNewMessage(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.staff.newMessage(lang)
  const page = async (
    ctx: Ctx,
    status: number,
    patient: PickVM<PatientSuggestionVM>,
    form: {
      values?: Record<string, string>
      errors?: FieldError[]
      problem?: 'search_limited' | null
    } = {},
  ) => {
    const [chrome, staff] = await Promise.all([
      portalChrome(ctx, sessionOf(ctx), lang),
      staffList(ctx, lang),
    ])
    return portalPage(
      status,
      portalRenderer(ctx).staffPortal.newMessage({
        chrome,
        staff,
        patient,
        form: {
          token: '',
          values: form.values ?? {},
          errors: form.errors ?? [],
          problem: form.problem ?? null,
        },
      }),
    )
  }
  routes.get(path, ({ ctx }) => page(ctx, 200, emptyPick()), 'messages.send')
  routes.post(
    path,
    async ({ ctx, body }) => {
      const sent = pickSent(body, 'patient')
      const pid = sent.act === 'find' || sent.act === 'clear' ? null : parseId(sent.value)
      const row = pid === null ? null : await patientById(ctx.db, pid)
      const chosen = isLive(row) ? row : null
      const values: Record<string, string> = {}
      const to = one(body, 'to').trim()
      const text = cleanText(one(body, 'text'), true)
      if (to !== '') values.to = to
      if (text !== '') values.text = text
      if (chosen !== null) values.patient = String(chosen.id)

      // Q16: `find`, `pick` and `clear` save nothing and check no other field.
      if (sent.act !== null) {
        const { pick, limited } = await patientPick(ctx, sent, chosen, sent.act === 'find')
        if (limited) return page(ctx, 429, pick, { values, problem: 'search_limited' })
        return page(ctx, 200, pick, { values })
      }

      // The message's own fields; this page starts a thread and takes no other `patient`.
      const fields = Object.fromEntries(
        Object.entries(body).filter(([name]) => name !== 'thread' && name !== 'patient'),
      )
      const form = staffMessageForm(fields)
      const errors: FieldError[] = form.ok ? [] : [...form.errors]
      if (sent.error !== null) errors.push({ field: 'patient', code: sent.error })
      else if (sent.value !== '' && chosen === null) {
        errors.push({ field: 'patient', code: 'invalid' })
      }
      if (!form.ok || errors.length > 0) {
        const search = sent.error === 'choose'
        const { pick, limited } = await patientPick(ctx, sent, chosen, search)
        if (limited) return page(ctx, 429, pick, { values, problem: 'search_limited' })
        return page(ctx, 422, pick, { values, errors })
      }
      const addressee = form.data.to === 'all' ? null : form.data.to
      if (addressee !== null && !(await isStaffLogin(ctx.db, addressee))) {
        return notFoundIn(ctx, lang)
      }
      const patient = chosen?.id ?? null
      const id = await startThread(ctx, { to: addressee, patient, text: form.data.text })
      if (id === 0) return notFoundIn(ctx, lang)
      return seeOther(portalPaths.staff.thread(lang, id))
    },
    'messages.send',
  )
  onlyMethods(routes, path, true)
}

function registerStaffMessages(routes: RouteTable, lang: CoreLang): void {
  const inbox = portalPaths.staff.messages(lang)
  const page = async (
    ctx: Ctx,
    status: number,
    errors: FieldError[] = [],
    values: Record<string, string> = {},
    list: ListFilter = 'all',
    before: ListCursor | null = null,
  ) => {
    const session = sessionOf(ctx)
    const [chrome, threads, replies, staff] = await Promise.all([
      portalChrome(ctx, session, lang),
      threadsFor(ctx.db, readerOf(session)),
      unreadReplies(ctx.db),
      staffList(ctx, lang),
    ])
    const [threadVMs, replyVMs, patients, conversations] = await Promise.all([
      staffMessageVMs(ctx, lang, threads),
      patientMessageVMs(ctx, lang, replies),
      patientRefs(
        ctx,
        replies.map((r) => r.patient_id),
      ),
      conversationList(ctx, lang, chrome, list, before),
    ])
    const patientReplies = replyVMs.flatMap((vm, i) => {
      const p = patients.get(replies[i]?.patient_id ?? 0)
      return p === undefined ? [] : [{ ...vm, patient: p }]
    })
    return portalPage(
      status,
      portalRenderer(ctx).staffPortal.messages({
        chrome,
        patientReplies,
        threads: threadVMs,
        conversations,
        staff,
        form: { token: '', values, errors, problem: null },
      }),
    )
  }
  routes.get(inbox, ({ ctx }) => page(ctx, 200), 'messages.read')

  // (cr-11-T36, BA-109) The list filtered, and its older pages. Fixed segments: registered before
  // the thread's `:tid`.
  for (const list of ['all', 'colleagues', 'patients'] as const) {
    const base = listPath(lang, list)
    if (list !== 'all') {
      routes.get(base, ({ ctx }) => page(ctx, 200, [], {}, list), 'messages.read')
      onlyMethods(routes, base, false)
    }
    const older = `${base}before/:cursor/`
    routes.get(
      older,
      async ({ ctx, params }) => {
        const before = cursorOf(params.cursor)
        return before === null ? notFoundIn(ctx, lang) : page(ctx, 200, [], {}, list, before)
      },
      'messages.read',
    )
    onlyMethods(routes, older, false)
  }

  // (cr-11-T36, R102) A patient's conversation beside the list: as the record's talk section, with
  // its audit line and its marking read.
  const patient = portalPaths.staff.patientThread(lang, 2).replace('/2/', '/:pid/')
  routes.get(
    patient,
    async ({ ctx, params }) => {
      const p = await recordOf(ctx, params.pid)
      if (p === null) return notFoundIn(ctx, lang)
      if (p.merged_into !== null) {
        return seeOther(portalPaths.staff.patientThread(lang, p.merged_into))
      }
      await markRepliesRead(ctx.db, p.id, ctx.now).run()
      return patientThreadPage(ctx, lang, p, 200)
    },
    'patients.open',
  )
  onlyMethods(routes, patient, false)

  /** (1.17.0, bugs cr-8-sit9-accessibility-1, -mobile-1) A refused send: from a record (`patient`
   *  names a live record) its messages section, else the messages page; the fields as sent. */
  const refused = async (ctx: Ctx, body: FormBody, errors: FieldError[]) => {
    // (1.20.0, bug cr-8-accessibility-p1-5) A refused reply answers its thread, never the list.
    const threadText = one(body, 'thread').trim()
    if (threadText !== '') {
      const tid = idOf(threadText)
      const values = { text: cleanText(one(body, 'text'), true) }
      const res = tid === null ? null : await threadPage(ctx, tid, 422, { values, errors })
      return res ?? notFoundIn(ctx, lang)
    }
    const values: Record<string, string> = {}
    for (const key of ['to', 'patient', 'text']) {
      const v = one(body, key)
      if (v !== '') values[key] = key === 'text' ? cleanText(v, true) : v.trim()
    }
    const pid = values.patient
    const p = pid === undefined ? null : await recordOf(ctx, pid)
    if (!isLive(p)) return page(ctx, 422, errors, values)
    return recordMessagesPage(ctx, lang, p, 422, errors, values)
  }

  // R76: a new thread (to one staff login or to all) or a reply in a thread the session reads.
  routes.post(
    inbox,
    async ({ ctx, body }) => {
      const session = sessionOf(ctx)
      const form = staffMessageForm(body)
      if (!form.ok) return refused(ctx, body, form.errors)
      const d = form.data
      const w = writerOf(ctx)
      if (d.thread !== null) {
        const root = await staffMessageById(ctx.db, d.thread, readerOf(session))
        if (root?.thread_id !== null) return notFoundIn(ctx, lang)
        const [reply] = await ctx.db.batch([
          replyStatement(ctx.db, root, d.text, w),
          audit(ctx, 'message_send', { patient: root.patient_id, afterChange: true }),
          unreadStatement(ctx.db, w),
        ])
        if (reply?.results.length !== 1) return notFoundIn(ctx, lang)
        await noticeFor(ctx, 'sent').run()
        return seeOther(portalPaths.staff.thread(lang, root.id))
      }
      const to = d.to === 'all' ? null : d.to
      if (to !== null && !(await isStaffLogin(ctx.db, to))) return notFoundIn(ctx, lang)
      if (d.patient !== null && !isLive(await patientById(ctx.db, d.patient))) {
        return notFoundIn(ctx, lang)
      }
      const id = await startThread(ctx, { to, patient: d.patient, text: d.text })
      if (id === 0) return notFoundIn(ctx, lang)
      return seeOther(
        d.patient === null
          ? portalPaths.staff.thread(lang, id)
          : portalPaths.staff.section(lang, d.patient, 'messages'),
      )
    },
    'messages.send',
  )
  onlyMethods(routes, inbox, true)

  // BA-69: one thread; opening it marks it read for the session's login.
  const thread = portalPaths.staff.thread(lang, 2).replace('/2/', '/:tid/')
  /** The thread page; null when the session may not read it. (1.18.0) `form` holds a refused edit. */
  const threadPage = async (
    ctx: Ctx,
    tid: number,
    status: number,
    form: { values: FormValues; errors: FieldError[] } = { values: {}, errors: [] },
  ): Promise<Response | null> => {
    const session = sessionOf(ctx)
    const rows = await threadOf(ctx.db, tid, readerOf(session))
    if (rows.length === 0) return null
    const [chrome, messages] = await Promise.all([
      portalChrome(ctx, session, lang),
      staffMessageVMs(ctx, lang, rows),
    ])
    const conversations = await conversationList(ctx, lang, chrome)
    if (status === 200) await ctx.db.batch(markThreadRead(ctx.db, tid, actorOf(session), ctx.now))
    return portalPage(
      status,
      portalRenderer(ctx).staffPortal.thread({
        chrome,
        messages,
        conversations,
        patient: null,
        form: { token: '', ...form, problem: null },
      }),
    )
  }
  routes.get(
    thread,
    async ({ ctx, params }) => {
      const tid = idOf(params.tid)
      const res = tid === null ? null : await threadPage(ctx, tid, 200)
      return res ?? notFoundIn(ctx, lang)
    },
    'messages.read',
  )
  onlyMethods(routes, thread, false)

  // R75: edit or withdraw, by the sender or the admin (403 otherwise).
  for (const op of ['edit', 'withdraw'] as const) {
    const path = portalPaths.staff.message(lang, 2, op).replace('/2/', '/:mid/')
    getRedirect(routes, path, inbox)
    routes.post(
      path,
      async ({ ctx, params, body }) => {
        const session = sessionOf(ctx)
        const mid = idOf(params.mid)
        const m = mid === null ? null : await staffMessageById(ctx.db, mid, readerOf(session))
        if (m === null) return notFoundIn(ctx, lang)
        const admin = session.role === 'admin'
        if (m.sender !== actorOf(session) && !admin) return forbiddenIn(ctx, lang)
        const tid = m.thread_id ?? m.id
        // (1.18.0, bug cr-8-sit10-functional-3) A blank or over-long edit is refused (422) with
        // the entry's edit form and its error: on the record's messages section when the message
        // is on a live record, else on its thread. Nothing is written.
        if (op === 'edit') {
          const form = entryEditForm(body)
          // A withdrawn message stays 403 to edit, whatever is sent.
          if (!form.ok && m.withdrawn_at !== null) return forbiddenIn(ctx, lang)
          if (!form.ok) {
            const values: FormValues = {
              edit: String(m.id),
              text: cleanText(one(body, 'text'), true),
            }
            const p = m.patient_id === null ? null : await recordOf(ctx, String(m.patient_id))
            if (isLive(p)) return recordMessagesPage(ctx, lang, p, 422, form.errors, values)
            const res = await threadPage(ctx, tid, 422, { values, errors: form.errors })
            return res ?? notFoundIn(ctx, lang)
          }
        }
        const back = portalPaths.staff.thread(lang, tid)
        return change(ctx, lang, 'staff_message', m.id, op, body, admin, back, m.patient_id)
      },
      'messages.edit',
    )
    onlyMethods(routes, path, true)
  }
}

/** An edit or withdrawal: the earlier text kept, the change, its audit line; one batch. */
async function change(
  ctx: Ctx,
  lang: CoreLang,
  table: 'staff_message' | 'patient_message',
  id: number,
  op: 'edit' | 'withdraw',
  body: FormBody,
  admin: boolean,
  back: string,
  patient: number | null,
): Promise<Response> {
  const w = writerOf(ctx)
  let write
  if (op === 'edit') {
    const form = entryEditForm(body)
    if (!form.ok) return seeOther(back)
    write = editStatement(ctx.db, table, id, form.data.text, w, admin)
  } else {
    write = withdrawStatement(ctx.db, table, id, w, admin)
  }
  const [kept] = await ctx.db.batch([
    versionStatement(ctx.db, table, id, w, admin),
    write,
    audit(ctx, op === 'edit' ? 'message_edit' : 'message_withdraw', {
      patient,
      fields: [table],
      afterChange: true,
    }),
  ])
  if (kept?.meta.changes !== 1) {
    // Deleted meanwhile (Q11 d): the message is gone, not forbidden.
    return (await anyDeleted(ctx.db, [patient])) ? notFoundIn(ctx, lang) : forbiddenIn(ctx, lang)
  }
  await noticeFor(ctx, 'saved').run()
  // (bug cr-11-sit8-accessibility-1) The edit form posts natively: #done takes the focus.
  return seeOther(op === 'edit' ? `${back}#done` : back)
}

/** The record's messages section (R76): the threads on it the session may read. */
async function recordMessagesPage(
  ctx: Ctx,
  lang: CoreLang,
  p: PatientRow,
  status: number,
  errors: FieldError[] = [],
  values: FormValues = {},
): Promise<Response> {
  const rows = await threadsFor(ctx.db, readerOf(sessionOf(ctx)), p.id)
  const [vms, staff] = await Promise.all([staffMessageVMs(ctx, lang, rows), staffList(ctx, lang)])
  return recordPage(
    ctx,
    lang,
    p,
    {
      section: 'messages',
      messages: vms,
      staff,
      form: { token: '', values, errors, problem: null },
    },
    status,
  )
}

/** The record's conversation section (R77), with the patient's and staff's messages: the newest
 *  lines, or an earlier page (`upto`, DS-92). */
async function talkPage(
  ctx: Ctx,
  lang: CoreLang,
  p: PatientRow,
  status: number,
  errors: FieldError[] = [],
  values: FormValues = {},
  upto: Parameters<typeof talkPageOf>[2] = null,
): Promise<Response> {
  const [page, shared] = await Promise.all([
    talkPageOf(ctx.db, p.id, upto),
    sharedVMs(ctx, lang, p.id),
  ])
  const vms = await patientMessageVMs(ctx, lang, page.rows, page.repliedAfter)
  return recordPage(
    ctx,
    lang,
    p,
    {
      section: 'talk',
      messages: vms,
      shared,
      form: { token: '', values, errors, problem: null },
      earlier: page.older ? (page.rows[0]?.id ?? null) : null,
      older: upto !== null,
    },
    status,
  )
}

/** (cr-11-T36) The messages page with a patient's conversation open: the newest lines; older ones
 *  are on the record's talk section. */
async function patientThreadPage(
  ctx: Ctx,
  lang: CoreLang,
  p: PatientRow,
  status: number,
  form: { values: FormValues; errors: FieldError[] } = { values: {}, errors: [] },
): Promise<Response> {
  const session = sessionOf(ctx)
  const [chrome, talk] = await Promise.all([
    portalChrome(ctx, session, lang),
    talkPageOf(ctx.db, p.id, null),
    ctx.request.method === 'GET' ? audit(ctx, 'open', { patient: p.id }).run() : null,
  ])
  const [messages, conversations] = await Promise.all([
    patientMessageVMs(ctx, lang, talk.rows, talk.repliedAfter),
    conversationList(ctx, lang, chrome),
  ])
  const oldest = talk.rows[0]?.id
  return portalPage(
    status,
    portalRenderer(ctx).staffPortal.thread({
      chrome,
      messages: [],
      conversations,
      patient: {
        person: {
          id: p.id,
          number: p.number,
          first: p.first_name,
          last: p.last_name,
          firstEn: p.first_name_en,
          lastEn: p.last_name_en,
        },
        messages,
        earlier:
          talk.older && oldest !== undefined
            ? `${portalPaths.staff.section(lang, p.id, 'talk')}before/${String(oldest)}/`
            : null,
      },
      form: { token: '', ...form, problem: null },
    }),
  )
}

function registerTalk(routes: RouteTable, lang: CoreLang): void {
  // The record's messages section (R76): the threads on it the session may read.
  const messages = portalPaths.staff.section(lang, 0, 'messages').replace('/0/', '/:pid/')
  routes.get(
    messages,
    async ({ ctx, params }) => {
      const p = await recordOf(ctx, params.pid)
      if (p === null) return notFoundIn(ctx, lang)
      if (p.merged_into !== null) {
        return seeOther(portalPaths.staff.section(lang, p.merged_into, 'messages'))
      }
      return recordMessagesPage(ctx, lang, p, 200)
    },
    'patients.open',
  )
  onlyMethods(routes, messages, false)

  // R77: the conversation; opening it marks the patients' replies read.
  const talk = portalPaths.staff.section(lang, 0, 'talk').replace('/0/', '/:pid/')
  routes.get(
    talk,
    async ({ ctx, params }) => {
      const p = await recordOf(ctx, params.pid)
      if (p === null) return notFoundIn(ctx, lang)
      if (p.merged_into !== null) {
        return seeOther(portalPaths.staff.section(lang, p.merged_into, 'talk'))
      }
      await markRepliesRead(ctx.db, p.id, ctx.now).run()
      return talkPage(ctx, lang, p, 200)
    },
    'patients.open',
  )
  routes.post(
    talk,
    async ({ ctx, params, body }) => {
      const p = await recordOf(ctx, params.pid)
      if (!isLive(p)) return notFoundIn(ctx, lang)
      const text = cleanText(one(body, 'text'), true)
      const question = one(body, 'question') === 'yes'
      const errors: FieldError[] =
        text === ''
          ? [{ field: 'text', code: 'required' }]
          : lengthOf(text) > 4000
            ? [{ field: 'text', code: 'too_long' }]
            : []
      // (cr-11-T36) A reply sent from the messages page answers there.
      const beside = one(body, 'from') === 'messages'
      if (errors.length > 0) {
        return beside
          ? patientThreadPage(ctx, lang, p, 422, { values: { text }, errors })
          : talkPage(ctx, lang, p, 422, errors, { text })
      }
      const [written] = await ctx.db.batch([
        talkInsertStatement(ctx.db, { patient: p.id, text, question }, writerOf(ctx)),
        audit(ctx, 'talk_write', { patient: p.id, afterChange: true }),
      ])
      // Deleted meanwhile (Q11 d): nothing was written.
      if (written?.results.length !== 1) return notFoundIn(ctx, lang)
      await noticeFor(ctx, 'sent').run()
      return seeOther(
        beside
          ? portalPaths.staff.patientThread(lang, p.id)
          : portalPaths.staff.section(lang, p.id, 'talk'),
      )
    },
    'talk.write',
  )
  onlyMethods(routes, talk, true)

  // (1.20.0, D43, DS-92) The lines before line `mid`; it marks nothing read.
  const before = `${talk}before/:mid/`
  routes.get(
    before,
    async ({ ctx, params }) => {
      const p = await recordOf(ctx, params.pid)
      if (p === null) return notFoundIn(ctx, lang)
      if (p.merged_into !== null) {
        return seeOther(portalPaths.staff.section(lang, p.merged_into, 'talk'))
      }
      const mid = idOf(params.mid)
      const line = mid === null ? null : await patientMessageById(ctx.db, mid)
      if (line?.patient_id !== p.id) return notFoundIn(ctx, lang)
      return talkPage(ctx, lang, p, 200, [], {}, { line, including: false })
    },
    'patients.open',
  )
  onlyMethods(routes, before, false)

  for (const op of ['edit', 'withdraw'] as const) {
    const path = portalPaths.staff.talk(lang, 2, op).replace('/2/', '/:mid/')
    getRedirect(routes, path, portalPaths.staff.messages(lang))
    routes.post(
      path,
      async ({ ctx, params, body }) => {
        const session = sessionOf(ctx)
        const mid = idOf(params.mid)
        const m = mid === null ? null : await patientMessageById(ctx.db, mid)
        if (m === null) return notFoundIn(ctx, lang)
        const admin = session.role === 'admin'
        if (m.author !== actorOf(session) && !admin) return forbiddenIn(ctx, lang)
        // (1.27.7) Sent by the messages page's conversation: the 303 and a refusal go there.
        const beside = one(body, 'from') === 'messages'
        // (1.17.0, bug cr-8-sit9-accessibility-2) A refused edit is the talk section again with
        // the entry's edit form and its error; nothing changes. Never a silent 303.
        if (op === 'edit') {
          const form = entryEditForm(body)
          const p = form.ok ? null : await patientById(ctx.db, m.patient_id)
          if (!form.ok && p !== null) {
            const values = { edit: String(m.id), text: cleanText(one(body, 'text'), true) }
            if (beside) {
              return patientThreadPage(ctx, lang, p, 422, { values, errors: form.errors })
            }
            // A line older than the newest page is shown on the page that ends with it.
            const newest = await talkPageOf(ctx.db, p.id, null)
            const upto = newest.rows.some((r) => r.id === m.id)
              ? null
              : { line: m, including: true }
            return talkPage(ctx, lang, p, 422, form.errors, values, upto)
          }
        }
        const back = beside
          ? portalPaths.staff.patientThread(lang, m.patient_id)
          : portalPaths.staff.section(lang, m.patient_id, 'talk')
        return change(ctx, lang, 'patient_message', m.id, op, body, admin, back, m.patient_id)
      },
      'talk.edit',
    )
    onlyMethods(routes, path, true)
  }
}

function registerPortalReply(routes: RouteTable, lang: CoreLang): void {
  const record = portalPaths.portal.record(lang)
  const reply = portalPaths.portal.reply(lang)
  getRedirect(routes, reply, record)
  routes.post(
    reply,
    async ({ ctx, body }) => {
      const session = sessionOf(ctx)
      const base = await portalBase(ctx, session, lang)
      // (Q11 d, bug cr-11-sit7-pen-02) The open record is gone: nothing was sent.
      if (base.open === null) return notFoundIn(ctx, lang)
      const text = cleanText(one(body, 'text'), true)
      const open = base.open.id
      // Another record was opened meanwhile (a second tab): nothing is written, the text stays.
      const other = namesAnotherRecord(body, open)
      const errors: FieldError[] = other
        ? []
        : text === ''
          ? [{ field: 'text', code: 'required' }]
          : lengthOf(text) > REPLY_MAX
            ? [{ field: 'text', code: 'too_long' }]
            : []
      if (other || errors.length > 0) {
        const [messages, shared] = await Promise.all([
          portalConversation(ctx, lang, open),
          sharedVMs(ctx, lang, open),
        ])
        return portalPage(
          other ? 409 : 422,
          portalRenderer(ctx).portal.record({
            ...base,
            messages,
            shared,
            form: {
              token: '',
              values: { text },
              errors,
              problem: other ? 'other_record' : null,
            },
          }),
        )
      }
      const [written] = await ctx.db.batch([
        talkInsertStatement(ctx.db, { patient: open, text, question: false }, writerOf(ctx)),
        audit(ctx, 'talk_write', { patient: open, afterChange: true }),
      ])
      if (written?.results.length !== 1) return notFoundIn(ctx, lang)
      await noticeFor(ctx, 'sent').run()
      return seeOther(record)
    },
    'portal.reply',
  )
  onlyMethods(routes, reply, true)
}

/** R75, BA-68: every earlier version of a staff message (`/staff/messages/{mid}/versions/`) or a
 *  patient message (`/staff/talk/{mid}/versions/`): the author and the admin only (403), a
 *  message the session may not read 404 (P9). Reading one on a record is audited (`open`). */
function registerMessageVersions(routes: RouteTable, lang: CoreLang): void {
  const pages = [
    {
      table: 'staff_message',
      path: portalPaths.staff.message(lang, 2, 'edit').replace('/2/edit/', '/:mid/versions/'),
    },
    {
      table: 'patient_message',
      path: portalPaths.staff.talk(lang, 2, 'edit').replace('/2/edit/', '/:mid/versions/'),
    },
  ] as const
  for (const { table, path } of pages) {
    routes.get(
      path,
      async ({ ctx, params }) => {
        const session = sessionOf(ctx)
        const mid = idOf(params.mid)
        let found: { id: number; author: number; patient: number | null; back: string } | null =
          null
        if (mid !== null && table === 'staff_message') {
          const m = await staffMessageById(ctx.db, mid, readerOf(session))
          if (m !== null) {
            const back = portalPaths.staff.thread(lang, m.thread_id ?? m.id)
            found = { id: m.id, author: m.sender, patient: m.patient_id, back }
          }
        } else if (mid !== null) {
          const m = await patientMessageById(ctx.db, mid)
          if (m !== null) {
            const back = portalPaths.staff.section(lang, m.patient_id, 'talk')
            found = { id: m.id, author: m.author, patient: m.patient_id, back }
          }
        }
        if (found === null) return notFoundIn(ctx, lang)
        if (found.author !== actorOf(session) && session.role !== 'admin') {
          return forbiddenIn(ctx, lang)
        }
        const [chrome, rows] = await Promise.all([
          portalChrome(ctx, session, lang),
          messageVersions(ctx.db, table, found.id),
          found.patient === null
            ? Promise.resolve(null)
            : audit(ctx, 'open', { patient: found.patient }).run(),
        ])
        const people = await peopleOf(
          ctx,
          rows.flatMap((v) => (v.acting_admin === null ? [v.editor] : [v.editor, v.acting_admin])),
        )
        return portalPage(
          200,
          portalRenderer(ctx).staffPortal.versions({
            chrome,
            kind: table,
            versions: rows.map((v) => ({
              version: v.version,
              at: instant(v.edited_at),
              editor: authorOf(people, lang, v.editor, v.acting_admin),
              text: v.text,
            })),
            back: found.back,
          }),
        )
      },
      'notes.versions',
    )
    onlyMethods(routes, path, false)
  }
}

export function registerMessages(routes: RouteTable): void {
  for (const lang of LANGS) {
    registerMessageVersions(routes, lang)
    // A fixed segment: before the thread's `:tid`.
    registerNewMessage(routes, lang)
    registerStaffMessages(routes, lang)
    registerTalk(routes, lang)
    registerPortalReply(routes, lang)
  }
}
