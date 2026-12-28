// The preview's rules (build.mjs applies them): which fixture stands at each address only the
// server answers, where each form leads, and the note every page carries. The paths are the
// contract's (contracts/openapi.yaml); build.mjs fails on a form or link that no rule covers.
import { VIEW_KEY } from '../../web/dist/fixtures/states.js'

/** The one path that exists only in the preview: the index, the fixture states, the script. */
export const STATES = 'preview'
export const INDEX = `/${STATES}/`
export const SCRIPT = `/${STATES}/preview.js`
const state = (id) => `/${STATES}/${id}/`

/** View keys of the two request confirmations (the booking's is the gallery's VIEW_KEY). */
const REQUEST_KEY = 'BBBBBBBBBBBBBBBBBBBBBB'
const ABROAD_KEY = 'CCCCCCCCCCCCCCCCCCCCCC'

// Paths below are written without the language prefix; public ones also exist under /en.

/** An address only the server answers, and the fixture it shows in the preview. */
export const ROUTES = [
  [/^\/booking\/$/, state('booking')],
  [/^\/booking\/routine\/$/, state('booking-routine')],
  [/^\/booking\/done\/[\w-]{22}\/$/, state('ticket')],
  [/^\/booking\/done\/[\w-]{22}\/visit\.ics$/, `/${STATES}/visit.ics`],
  [/^\/request\/$/, state('request')],
  [/^\/request\/optometrist\/$/, state('request-optometrist')],
  [new RegExp(`^/request/done/${REQUEST_KEY}/$`), state('request-done')],
  [new RegExp(`^/request/done/${ABROAD_KEY}/$`), state('abroad-done')],
  [/^\/check\/$/, state('check')],
  [/^\/staff\/sign-in\/$/, state('staff-signin')],
  // A dated day, week or page of requests shows the same fixture as the undated address.
  [/^\/staff\/day\/(\d{4}-\d\d-\d\d\/)?$/, state('staff-day')],
  [/^\/staff\/week\/(\d{4}-\d\d-\d\d\/)?$/, state('staff-week')],
  [/^\/staff\/requests\/(page\/\d+\/)?$/, state('staff-requests')],
  [/^\/staff\/closures\/$/, state('staff-closures')],
  [/^\/staff\/bookings\/new\/\d{4}-\d\d-\d\d\/\d{4}\/$/, state('staff-booking-new')],
  [/^\/staff\/requests\/\d+\/book\/$/, state('staff-booking-request')],
  [/^\/staff\/bookings\/\d+\/cancel\/$/, state('staff-cancel')],
  [/^\/staff\/bookings\/\d+\/edit\/$/, state('staff-edit-booking')],
  [/^\/staff\/requests\/\d+\/edit\/$/, state('staff-edit-request')],
  [/^\/staff\/bookings\/\d+\/delete\/$/, state('staff-delete-booking')],
  [/^\/staff\/requests\/\d+\/delete\/$/, state('staff-delete-request')],
]

/** (cr-8-T9) Addresses only the server answers that have no fixture state to show: the sign-in
 *  page, which every public footer links to (Arabic and Tajik footers to the English one, R50).
 *  build.mjs writes a page at each that says so. When the gallery gets sign-in states, an entry
 *  in ROUTES takes this one's place. */
export const STAND_INS = [
  [
    '/sign-in/',
    {
      fa: { title: 'ورود به حساب', text: 'صفحهٔ ورود در این پیش‌نمایش نیست.' },
      en: { title: 'Sign in', text: 'The sign-in page is not part of this preview.' },
    },
  ],
]

/** Addresses that take a POST only: where the server sends a GET (openapi.yaml, x-get-redirect;
 *  /staff/ without a session). A link to one goes straight to the target; the address itself
 *  holds a copy of the target page. */
export const REDIRECTS = [
  ['/abroad/request/', '/abroad/'],
  ['/check/cancel/', '/check/'],
  ['/staff/', '/staff/sign-in/'],
]

/** (cr-6-4) Pages that moved: [old path, new path]. The backend answers the old one with a 308;
 *  a static host cannot, so the preview holds a small page there that points to the new one.
 *  A later move is one more line. Made for each language in PREFIXES, where the new page is built. */
export const MOVED = [['/cataract-lasik-glaucoma/lasik-prk/', '/laser-vision/lasik-prk/']]

/** (cr-11-T118) `/` is no built page: the Worker answers it with one of the homes. A static host
 *  cannot choose, so the preview's `/` leads to the Persian one. */
export const ROOT_STUB = ['/', '/fa/']

/** A form's action, and the page its answer leads to (the contract's 303, or the fixture of
 *  the answer when the answer has no address of its own). */
export const NEXT = [
  [/^\/booking\/$/, () => `/booking/done/${VIEW_KEY}/`],
  [/^\/booking\/routine\/$/, () => `/booking/done/${VIEW_KEY}/`],
  [/^\/request\/$/, () => `/request/done/${REQUEST_KEY}/`],
  [/^\/abroad\/request\/$/, () => `/request/done/${ABROAD_KEY}/`],
  [/^\/check\/$/, () => state('check-result')],
  [
    /^\/check\/cancel\/$/,
    (form) => state(form.includes('name="confirm"') ? 'check-cancelled' : 'check-confirm'),
  ],
  [/^\/staff\/sign-in\/$/, () => '/staff/day/'],
  [/^\/staff\/sign-out\/$/, () => '/staff/sign-in/'],
  [/^\/staff\/find\/$/, () => state('staff-find')],
  [/^\/staff\/bookings\/$/, () => '/staff/day/'],
  [/^\/staff\/bookings\/\d+\/(confirm|cancel)\/$/, () => '/staff/day/'],
  [/^\/staff\/bookings\/\d+\/edit\/$/, () => state('staff-day-corrected')],
  [/^\/staff\/bookings\/\d+\/delete\/$/, () => state('staff-day-deleted')],
  [/^\/staff\/requests\/\d+\/(edit|called|closed)\/$/, () => '/staff/requests/'],
  [/^\/staff\/requests\/\d+\/delete\/$/, () => state('staff-requests-deleted')],
  [
    /^\/staff\/closures\/$/,
    (form) => (form.includes('name="back" value="day"') ? '/staff/day/' : '/staff/closures/'),
  ],
  [/^\/staff\/closures\/\d+\/reopen\/$/, () => '/staff/closures/'],
]

export const NOTE = {
  fa: {
    text: 'این یک پیش‌نمایش با داده‌های نمونه است؛ چیزی فرستاده یا ثبت نمی‌شود.',
    link: 'همهٔ صفحه‌ها و حالت‌ها',
  },
  en: {
    text: 'This is a preview with sample data. Nothing is sent or saved.',
    link: 'All pages and states',
  },
}
// The preview is for the client, who reads Persian and English: Arabic and Tajik pages carry
// the English note (cr-2).
NOTE.ar = NOTE.en
NOTE.tg = NOTE.en

/** An address the preview's service worker must not list: a /preview/ path, or one only the
 *  server answers (booking, a done page or ticket, check, request, staff, the calendar file). */
export const neverStored = (path) =>
  /(^|\/)(preview|booking|done|check|request|staff|sign-in)(\/|$)|visit\.ics$/.test(path)
