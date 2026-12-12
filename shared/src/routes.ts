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
