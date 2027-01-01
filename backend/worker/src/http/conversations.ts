// The one list of conversations (cr-11-T36; R102, BA-109, BA-69; openapi.yaml
// /{plang}/staff/messages/, .../{list}/, .../before/{at}-{id}/): threads with colleagues and
// patients' conversations, latest first. Two sorted reads of at most 51 rows each are merged; a
// thread the session may not read is never read at all.
import {
  portalPaths,
  tehranDate,
  toInstant,
  type ConversationListVM,
  type ConversationVM,
  type CoreLang,
  type PersonRef,
  type PortalChromeVM,
  type StaffRef,
} from '@clinic/shared/core'
import { allows } from '../access.js'
import { loginsByIds } from '../db/index.js'
import {
  MESSAGES_MAX,
  talkSummaries,
  threadSummaries,
  unreadReplyCount,
  type ListCursor,
  type TalkSummaryRow,
  type ThreadSummaryRow,
} from '../notes/messages.js'
import { authorOf } from './admin.js'
import { actorOf, sessionOf } from './portal-staff.js'
import type { Ctx } from './routes.js'

export type ListFilter = ConversationListVM['list']

/** A cursor as the address holds it: `{at}-{key}`, numbers only. */
export function cursorOf(text: string | undefined): ListCursor | null {
  const m = /^(\d{1,12})-(\d{1,15})$/.exec(text ?? '')
  return m === null ? null : { at: Number(m[1]), key: Number(m[2]) }
}

export const listPath = (lang: CoreLang, list: ListFilter): string =>
  list === 'all' ? portalPaths.staff.messages(lang) : portalPaths.staff.messageList(lang, list)

type Entry =
  | { at: number; key: number; thread: ThreadSummaryRow }
  | { at: number; key: number; talk: TalkSummaryRow }

export async function conversationList(
  ctx: Ctx,
  lang: CoreLang,
  chrome: PortalChromeVM,
  list: ListFilter = 'all',
  before: ListCursor | null = null,
): Promise<ConversationListVM> {
  const session = sessionOf(ctx)
  const me = actorOf(session)
  const reader = { login: me, admin: session.role === 'admin' }
  // One more than the page holds, to know whether an older one follows.
  const limit = MESSAGES_MAX + 1
  const [threads, talks, replies] = await Promise.all([
    list === 'patients' ? [] : threadSummaries(ctx.db, reader, before, limit),
    list === 'colleagues' ? [] : talkSummaries(ctx.db, before, limit),
    unreadReplyCount(ctx.db),
  ])
  const merged: Entry[] = [
    ...threads.map((t) => ({ at: t.last_at, key: t.id * 2, thread: t })),
    ...talks.map((t) => ({ at: t.last_at, key: t.id * 2 + 1, talk: t })),
  ].sort((a, b) => b.at - a.at || b.key - a.key)
  const page = merged.slice(0, MESSAGES_MAX)

  const ids = new Set(
    page.flatMap((e) =>
      'thread' in e
        ? [e.thread.root_sender, e.thread.root_addressee].filter(
            (id): id is number => id !== null && id !== me,
          )
        : [],
    ),
  )
  const people = new Map(
    (ids.size === 0 ? [] : await loginsByIds(ctx.db, [...ids])).map((p) => [p.id, p]),
  )
  const staffRef = (id: number): StaffRef => {
    const ref = authorOf(people, lang, id, null).login
    return 'patient' in ref ? { id, name: ref.name, role: 'assistant', title: null } : ref
  }
  const instant = (seconds: number) => toInstant(new Date(seconds * 1000))

  const opens = allows(session.role, 'patients.open')
  /** (1.27.7) The patient a colleagues' thread is about, for a reader who may open the record. */
  const aboutOf = (t: ThreadSummaryRow): PersonRef | null =>
    !opens || t.about_id === null
      ? null
      : {
          id: t.about_id,
          number: t.about_number ?? '',
          first: t.about_first ?? '',
          last: t.about_last ?? '',
          firstEn: t.about_first_en ?? '',
          lastEn: t.about_last_en ?? '',
        }
  const items: ConversationVM[] = page.map((e) => {
    if ('thread' in e) {
      const t = e.thread
      // The other people of the thread; to all staff, its writer.
      const others = [t.root_sender, t.root_addressee].filter(
        (id): id is number => id !== null && id !== me,
      )
      return {
        kind: 'colleague',
        id: t.id,
        with: others.map(staffRef),
        everyone: t.root_addressee === null,
        preview: t.preview,
        withdrawn: t.withdrawn === 1,
        mine: t.last_sender === me,
        at: instant(t.last_at),
        unread: t.unread === 1,
        about: aboutOf(t),
      }
    }
    const p = e.talk
    return {
      kind: 'patient',
      id: p.id,
      with: {
        id: p.id,
        number: p.number,
        first: p.first_name,
        last: p.last_name,
        firstEn: p.first_name_en,
        lastEn: p.last_name_en,
      },
      everyone: false,
      preview: p.preview,
      withdrawn: p.withdrawn === 1,
      mine: p.last_author === me,
      at: instant(p.last_at),
      unread: p.unread === 1,
      // The portal speaks Persian and English; a record's other language is not said.
      lang: p.lang === 'fa' || p.lang === 'en' ? p.lang : null,
    }
  })
  const last = page.at(-1)
  const total = chrome.counts?.unread ?? replies
  return {
    list,
    today: tehranDate(instant(ctx.now)),
    items,
    unread: { colleagues: Math.max(0, total - replies), patients: replies },
    earlier:
      merged.length > MESSAGES_MAX && last !== undefined
        ? `${listPath(lang, list)}before/${String(last.at)}-${String(last.key)}/`
        : null,
  }
}
