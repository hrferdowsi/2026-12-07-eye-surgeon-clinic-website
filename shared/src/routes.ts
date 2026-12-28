// One builder per route of openapi.yaml. No path is written by hand anywhere else.
// Public paths take the language: Persian has no prefix; English, Arabic and Tajik are under
// /en, /ar and /tg (cr-2-T2).
import type { Lang, TehranDate } from './types.js'

const PREFIX: Record<Lang, string> = { fa: '', en: '/en', ar: '/ar', tg: '/tg' }
const pre = (lang: Lang): string => PREFIX[lang]

export const paths = {
  home: (lang: Lang) => `${pre(lang)}/`,
  about: (lang: Lang) => `${pre(lang)}/about/`,
  office: (lang: Lang) => `${pre(lang)}/office/`,
  abroad: (lang: Lang) => `${pre(lang)}/abroad/`,
  privacy: (lang: Lang) => `${pre(lang)}/privacy/`,
  questions: (lang: Lang) => `${pre(lang)}/questions/`,
  articles: (lang: Lang) => `${pre(lang)}/articles/`,
  article: (lang: Lang, slug: string) => `${pre(lang)}/articles/${slug}/`,
  area: (lang: Lang, area: string) => `${pre(lang)}/${area}/`,
  topic: (lang: Lang, area: string, slug: string) => `${pre(lang)}/${area}/${slug}/`,
  /** A content path written without the language prefix, e.g. "/strabismus/children/". */
  site: (lang: Lang, path: string) => `${pre(lang)}${path}`,

  booking: (lang: Lang) => `${pre(lang)}/booking/`,
  bookingDone: (lang: Lang, viewKey: string) => `${pre(lang)}/booking/done/${viewKey}/`,
  visitIcs: (lang: Lang, viewKey: string) => `${pre(lang)}/booking/done/${viewKey}/visit.ics`,
  /** (cr-2) The call request is served for fa and en only; the routes decide that (cr-2-T9). */
  request: (lang: Lang) => `${pre(lang)}/request/`,
  abroadRequest: (lang: Lang) => `${pre(lang)}/abroad/request/`,
  requestDone: (lang: Lang, viewKey: string) => `${pre(lang)}/request/done/${viewKey}/`,
  check: (lang: Lang) => `${pre(lang)}/check/`,
  checkCancel: (lang: Lang) => `${pre(lang)}/check/cancel/`,

  /** (cr-11, Q18) The Persian home's own address. `home('fa')` becomes it in cr-11-T118. */
  homeFa: () => '/fa/',
  /** (cr-11, Q19) Language-free: site.js and account.js post here. */
  preferences: () => '/preferences/',

  healthz: () => '/healthz',
  sitemap: () => '/sitemap.xml',
  robots: () => '/robots.txt',

  staff: {
    home: () => '/staff/',
    signIn: () => '/staff/sign-in/',
    signOut: () => '/staff/sign-out/',
    today: () => '/staff/day/',
    day: (date: TehranDate) => `/staff/day/${date}/`,
    find: () => '/staff/find/',
    /** `time` is Tehran "HH:mm" or "HHmm"; the path holds "HHmm". */
    newBooking: (date: TehranDate, time: string) =>
      `/staff/bookings/new/${date}/${time.replace(':', '')}/`,
    bookRequest: (id: number) => `/staff/requests/${String(id)}/book/`,
    bookings: () => '/staff/bookings/',
    confirmBooking: (id: number) => `/staff/bookings/${String(id)}/confirm/`,
    cancelBooking: (id: number) => `/staff/bookings/${String(id)}/cancel/`,
    edit: (kind: 'bookings' | 'requests', id: number) => `/staff/${kind}/${String(id)}/edit/`,
    remove: (kind: 'bookings' | 'requests', id: number) => `/staff/${kind}/${String(id)}/delete/`,
    requests: () => '/staff/requests/',
    requestsPage: (n: number) => `/staff/requests/page/${String(n)}/`,
    markRequest: (id: number, mark: 'called' | 'closed') =>
      `/staff/requests/${String(id)}/${mark}/`,
    closures: () => '/staff/closures/',
    reopenClosure: (id: number) => `/staff/closures/${String(id)}/reopen/`,
    week: () => '/staff/week/',
    weekOf: (date: TehranDate) => `/staff/week/${date}/`,
  },
} as const

// (cr-8) The portal's paths (openapi.yaml P1): Persian at the root, English under /en. Ids are
// internal record, login, note and message ids, never a patient number (P9).
import type { CalendarWho } from './cr11-types.js'
import type { CoreLang } from './types.js'

const plang = (lang: CoreLang): string => (lang === 'en' ? '/en' : '')
const id = (n: number): string => String(n)

export type NoteOp = 'edit' | 'withdraw' | 'share' | 'unshare'
export type EntryOp = 'edit' | 'withdraw'
export type RecordSectionPath =
  'details' | 'visits' | 'care' | 'private' | 'messages' | 'talk' | 'path' | 'links'

export const portalPaths = {
  signIn: (lang: CoreLang) => `${plang(lang)}/sign-in/`,
  signOut: (lang: CoreLang) => `${plang(lang)}/sign-out/`,
  signUp: (lang: CoreLang) => `${plang(lang)}/sign-up/`,
  signUpDone: (lang: CoreLang) => `${plang(lang)}/sign-up/done/`,
  password: (lang: CoreLang) => `${plang(lang)}/password/`,
  /** Language-free: session.js posts here from either language. */
  sessionKeep: () => '/session/keep/',
  actStop: (lang: CoreLang) => `${plang(lang)}/session/act/stop/`,
  /** (cr-8) The public routine booking page, fa and en only. */
  bookingRoutine: (lang: CoreLang) => `${plang(lang)}/booking/routine/`,

  portal: {
    home: (lang: CoreLang) => `${plang(lang)}/portal/`,
    switchPerson: (lang: CoreLang) => `${plang(lang)}/portal/switch/`,
    visits: (lang: CoreLang) => `${plang(lang)}/portal/visits/`,
    cancel: (lang: CoreLang) => `${plang(lang)}/portal/visits/cancel/`,
    record: (lang: CoreLang) => `${plang(lang)}/portal/record/`,
    reply: (lang: CoreLang) => `${plang(lang)}/portal/record/reply/`,
    details: (lang: CoreLang) => `${plang(lang)}/portal/details/`,
    change: (lang: CoreLang) => `${plang(lang)}/portal/details/change/`,
    addPerson: (lang: CoreLang) => `${plang(lang)}/portal/people/new/`,
    book: (lang: CoreLang) => `${plang(lang)}/portal/book/`,
    bookConfirm: (lang: CoreLang) => `${plang(lang)}/portal/book/confirm/`,
    bookDone: (lang: CoreLang) => `${plang(lang)}/portal/book/done/`,
    /** (cr-11, R99, R103) */
    profile: (lang: CoreLang) => `${plang(lang)}/portal/profile/`,
    erase: (lang: CoreLang) => `${plang(lang)}/portal/erase/`,
    satisfaction: (lang: CoreLang) => `${plang(lang)}/portal/satisfaction/`,
  },

  staff: {
    home: (lang: CoreLang) => `${plang(lang)}/staff/`,
    today: (lang: CoreLang) => `${plang(lang)}/staff/day/`,
    day: (lang: CoreLang, date: TehranDate) => `${plang(lang)}/staff/day/${date}/`,
    doctorDay: (lang: CoreLang, date: TehranDate, doctor: number) =>
      `${plang(lang)}/staff/day/${date}/${id(doctor)}/`,
    dayGo: (lang: CoreLang) => `${plang(lang)}/staff/day/go/`,
    find: (lang: CoreLang) => `${plang(lang)}/staff/find/`,
    /** `time` is Tehran "HH:mm" or "HHmm"; doctor 1 when `doctor` is omitted. */
    newBooking: (lang: CoreLang, date: TehranDate, time: string, doctor?: number) =>
      `${plang(lang)}/staff/bookings/new/${date}/${time.replace(':', '')}/${doctor === undefined ? '' : `${id(doctor)}/`}`,
    checkIn: (lang: CoreLang, booking: number) =>
      `${plang(lang)}/staff/bookings/${id(booking)}/check-in/`,
    /** (openapi 1.9.0, change request booking-move-path) */
    move: (lang: CoreLang, booking: number) => `${plang(lang)}/staff/bookings/${id(booking)}/move/`,
    link: (lang: CoreLang, booking: number) => `${plang(lang)}/staff/bookings/${id(booking)}/link/`,
    newPatientAtDesk: (lang: CoreLang, booking: number) =>
      `${plang(lang)}/staff/bookings/${id(booking)}/new-patient/`,
    visitState: (lang: CoreLang, booking: number) =>
      `${plang(lang)}/staff/bookings/${id(booking)}/state/`,
    payment: (lang: CoreLang, booking: number) =>
      `${plang(lang)}/staff/bookings/${id(booking)}/payment/`,
    fee: (lang: CoreLang, booking: number) => `${plang(lang)}/staff/bookings/${id(booking)}/fee/`,
    newPatient: (lang: CoreLang) => `${plang(lang)}/staff/patients/new/`,
    patient: (lang: CoreLang, pid: number) => `${plang(lang)}/staff/patients/${id(pid)}/`,
    section: (lang: CoreLang, pid: number, section: RecordSectionPath) =>
      `${plang(lang)}/staff/patients/${id(pid)}/${section}/`,
    verify: (lang: CoreLang, pid: number) =>
      `${plang(lang)}/staff/patients/${id(pid)}/details/verify/`,
    nextStep: (lang: CoreLang, pid: number) =>
      `${plang(lang)}/staff/patients/${id(pid)}/path/next-step/`,
    loginPassword: (lang: CoreLang, lid: number) =>
      `${plang(lang)}/staff/logins/${id(lid)}/password/`,
    note: (lang: CoreLang, nid: number, op: NoteOp) =>
      `${plang(lang)}/staff/notes/${id(nid)}/${op}/`,
    noteVersions: (lang: CoreLang, nid: number) =>
      `${plang(lang)}/staff/notes/${id(nid)}/versions/`,
    talk: (lang: CoreLang, mid: number, op: EntryOp) =>
      `${plang(lang)}/staff/talk/${id(mid)}/${op}/`,
    messages: (lang: CoreLang) => `${plang(lang)}/staff/messages/`,
    thread: (lang: CoreLang, tid: number) => `${plang(lang)}/staff/messages/${id(tid)}/`,
    message: (lang: CoreLang, mid: number, op: EntryOp) =>
      `${plang(lang)}/staff/messages/${id(mid)}/${op}/`,
    followUps: (lang: CoreLang) => `${plang(lang)}/staff/follow-ups/`,
    doctors: (lang: CoreLang) => `${plang(lang)}/staff/doctors/`,
    hours: (lang: CoreLang, did: number) => `${plang(lang)}/staff/doctors/${id(did)}/hours/`,
    adminRequests: (lang: CoreLang) => `${plang(lang)}/staff/admin-requests/`,
    adminRequestsFilter: (lang: CoreLang) => `${plang(lang)}/staff/admin-requests/filter/`,
    decide: (lang: CoreLang, rid: number) =>
      `${plang(lang)}/staff/admin-requests/${id(rid)}/decide/`,
    changeRequests: (lang: CoreLang) => `${plang(lang)}/staff/change-requests/`,
    /** (cr-8 cycle 2) The landing page of the "Requests" section: the call requests, with tabs to
     *  the change requests and the requests to the admin (staff.fa.html#requests). */
    requests: (lang: CoreLang) => `${plang(lang)}/staff/requests/`,

    // ---------- (cr-11) ----------
    profile: (lang: CoreLang) => `${plang(lang)}/staff/profile/`,
    /** Q15: the look-up that suggests, POST only. */
    suggest: (lang: CoreLang, kind: 'patients' | 'logins' | 'users') =>
      `${plang(lang)}/staff/suggest/${kind}/`,
    linkLogin: (lang: CoreLang, pid: number) =>
      `${plang(lang)}/staff/patients/${id(pid)}/links/new/`,
    /** Q13: settle the record's and the account's email. */
    recordEmail: (lang: CoreLang, pid: number) =>
      `${plang(lang)}/staff/patients/${id(pid)}/details/email/`,
    newMessage: (lang: CoreLang) => `${plang(lang)}/staff/messages/new/`,
    messageList: (lang: CoreLang, list: 'colleagues' | 'patients') =>
      `${plang(lang)}/staff/messages/${list}/`,
    patientThread: (lang: CoreLang, pid: number) =>
      `${plang(lang)}/staff/messages/patient/${id(pid)}/`,
    /** Q24: the form of a new booking on the month that holds `date`. */
    newBookingMonth: (lang: CoreLang, date: TehranDate, doctor: number) =>
      `${plang(lang)}/staff/bookings/new/month/${date}/${id(doctor)}/`,
    unlink: (lang: CoreLang, booking: number) =>
      `${plang(lang)}/staff/bookings/${id(booking)}/unlink/`,
    /** Q22: move a visit to another time. */
    time: (lang: CoreLang, booking: number) => `${plang(lang)}/staff/bookings/${id(booking)}/time/`,
    /** Q21: working days. `days` is also where a closure is sent. */
    days: (lang: CoreLang) => `${plang(lang)}/staff/closures/`,
    daysOf: (lang: CoreLang, date: TehranDate, who: CalendarWho) =>
      `${plang(lang)}/staff/closures/${date}/${String(who)}/`,
    daysGo: (lang: CoreLang) => `${plang(lang)}/staff/closures/go/`,
    dayForm: (lang: CoreLang, date: TehranDate, who: CalendarWho, op: 'close' | 'open') =>
      `${plang(lang)}/staff/closures/${date}/${String(who)}/${op}/`,
    openings: (lang: CoreLang) => `${plang(lang)}/staff/closures/openings/`,
    deleteOpening: (lang: CoreLang, opening: number) =>
      `${plang(lang)}/staff/closures/openings/${id(opening)}/delete/`,
    reopenDay: (lang: CoreLang, closure: number) =>
      `${plang(lang)}/staff/closures/${id(closure)}/reopen/`,
    /** Q20: the list of online services. */
    switches: (lang: CoreLang) => `${plang(lang)}/staff/switches/`,
  },

  admin: {
    home: (lang: CoreLang) => `${plang(lang)}/staff/admin/`,
    users: (lang: CoreLang) => `${plang(lang)}/staff/admin/users/`,
    export: (lang: CoreLang) => `${plang(lang)}/staff/admin/users/export/`,
    newUser: (lang: CoreLang) => `${plang(lang)}/staff/admin/users/new/`,
    user: (lang: CoreLang, lid: number, op: 'disable' | 'enable') =>
      `${plang(lang)}/staff/admin/users/${id(lid)}/${op}/`,
    act: (lang: CoreLang) => `${plang(lang)}/staff/admin/act/`,
    /** (cr-11, R58) One login's profile, where acting as it starts. */
    actLogin: (lang: CoreLang, lid: number) => `${plang(lang)}/staff/admin/act/${id(lid)}/`,
    /** (cr-11, R103) */
    erase: (lang: CoreLang, pid: number) => `${plang(lang)}/staff/admin/patients/${id(pid)}/erase/`,
    sealed: (lang: CoreLang) => `${plang(lang)}/staff/admin/sealed/`,
    sealedPage: (lang: CoreLang, n: number) => `${plang(lang)}/staff/admin/sealed/page/${id(n)}/`,
    sealedRecord: (lang: CoreLang, pid: number) => `${plang(lang)}/staff/admin/sealed/${id(pid)}/`,
    merge: (lang: CoreLang) => `${plang(lang)}/staff/admin/merge/`,
    mergeCompare: (lang: CoreLang) => `${plang(lang)}/staff/admin/merge/compare/`,
    mergeConfirm: (lang: CoreLang) => `${plang(lang)}/staff/admin/merge/confirm/`,
    patient: (lang: CoreLang, pid: number, op: 'archive' | 'restore' | 'delete') =>
      `${plang(lang)}/staff/admin/patients/${id(pid)}/${op}/`,
    audit: (lang: CoreLang) => `${plang(lang)}/staff/admin/audit/`,
    figures: (lang: CoreLang) => `${plang(lang)}/staff/admin/figures/`,
  },
} as const
