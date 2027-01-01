// (cr-11-T30) The budgets by page type of standards 13h and architecture section 8, and the
// judging of a measurement against them. No browser here: tools/test/perf-budgets.test.mjs.
// The limits are the tech lead's; only the tech lead changes a figure.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'

export const LANGS = ['fa', 'en', 'ar', 'tg']
export const prefix = (lang) => (lang === 'fa' ? '' : `/${lang}`)

/** Font budget of a language's pages, "as home" in the table. */
export const HOME_FONTS = { fa: 26_000, en: 34_000, ar: 60_000, tg: 65_000 }
export const PHONE_3X = { home: 200_000, homeTg: 180_000 }
export const TIMES = { lcpMs: 2500, cls: 0.1, slowFcpMs: 5000 }

const AS_HOME = 'as home'
/** `everything` without the images where the table says "plus photographs". */
export const TYPES = {
  home: { html: 25_000, scripts: 5000, fonts: AS_HOME, everything: 160_000 },
  content: { html: 25_000, scripts: 5000, fonts: AS_HOME, everything: 95_000, photosExtra: true },
  about: { html: 25_000, scripts: 5000, fonts: AS_HOME, everything: 180_000 },
  abroad: { html: 28_000, scripts: 9000, fonts: AS_HOME, everything: 180_000 },
  booking: { html: 32_000, scripts: 9000, fonts: AS_HOME, everything: 95_000 },
  form: { html: 28_000, scripts: 9000, fonts: AS_HOME, everything: 95_000 },
  confirmation: { html: 28_000, scripts: 9000, fonts: AS_HOME, everything: 95_000 },
  portal: {
    html: 28_000,
    scripts: 9000,
    fonts: { fa: 26_000, en: 34_000 },
    everything: 100_000,
  },
  // Standards 13h, from 2026-12-30: as a portal page, with HTML and scripts limits of its own.
  // Staff only, on the office's connection; the page grows with the free times of the month, and
  // all four scripts are used.
  phoneBooking: {
    html: 30_000,
    scripts: 11_000,
    fonts: { fa: 26_000, en: 34_000 },
    everything: 100_000,
  },
}

/** What the booking page must hold while it is measured, or its figure means nothing. A later
 *  task adds the list of weeks (cr-11-T30's description): give it its own line here. */
export const BOOKING_HOLDS = [
  { what: 'the full country list', selector: 'select[name="tel_country"] option', atLeast: 200 },
]

/** (cr-11-T149) The staff's phone booking form: the one page that has both the look-up and the
 *  phone and name script, so its scripts are the portal's heaviest. */
export const PHONE_BOOKING_HOLDS = [
  { what: 'the phone field', selector: 'input[name="tel"]', atLeast: 1 },
  { what: 'the look-up script', selector: 'script[src*="combo"]', atLeast: 1 },
  { what: 'the forms script', selector: 'script[src*="forms"]', atLeast: 1 },
  { what: 'the phone and name script', selector: 'script[src*="fields"]', atLeast: 1 },
]
/** A free time of the test week: the Wednesday after perf-types' fixed clock. The form without a
 *  fixed time lists the free times of the month from that day. */
const PHONE_BOOKING_PATH = '/staff/bookings/new/2026-12-16/1900/'
const PHONE_BOOKING_MONTH_PATH = '/staff/bookings/new/month/2026-12-16/1/'

export function limitsFor(type, lang) {
  const t = TYPES[type]
  if (!t) throw new Error(`perf: no page type "${type}"`)
  const fonts = t.fonts === AS_HOME ? HOME_FONTS[lang] : t.fonts[lang]
  return { ...t, fonts }
}

/** Bytes as the budgets count them: text compressed with Brotli at quality 4, the quality
 *  architecture section 8 names for pages compressed as they are sent; other files as they are. */
export function countedBytes(contentType, body) {
  if (!/^(text\/|application\/(javascript|json|xml|manifest)|image\/svg)/.test(contentType ?? ''))
    return body.length
  return brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }).length
}

// (cr-11-T135) Which face a device without the desktop fonts draws Arabic letters with is not
// known. Verdana, which stands for its Latin and Cyrillic face, has none, and a Mac then falls back
// to a narrow face of its own, so faults the runner found did not show there. So on a Mac the
// Arabic letters are drawn by a stand-in at several widths in turn (size-adjust). Latin and
// Cyrillic keep one width: Verdana is already a wide face. Elsewhere the stand-in's local() faces
// do not exist and the machine's own fonts are drawn, so one width is measured.
//
// A shift at a `judged` width fails the run; 105 % already shows the runner's record fault of
// cr-11 cycle 6. At the other widths it is printed only: they move pages that the runner's own
// fonts do not.
export const DEVICE_SIZES = { judged: [100, 105, 115], shown: [85, 95, 125, 135] }
const DEVICE = '"perf device"'
const ARABIC = 'U+0600-06FF,U+0750-077F,U+200C-200F,U+FB50-FDFF,U+FE70-FEFF'

/** The stand-in's @font-face rules: the later rule wins for the Arabic letters. */
export function deviceFaces(size) {
  const face = (names, weight, more = '') =>
    `@font-face{font-family:${DEVICE};src:${names.map((n) => `local("${n}")`).join(',')};` +
    `font-weight:${weight}${more}}`
  const arabic = `;size-adjust:${size}%;unicode-range:${ARABIC}`
  return [
    face(['Verdana'], '100 549'),
    face(['Verdana Bold', 'Verdana-Bold'], '550 900'),
    face(['Geeza Pro', 'GeezaPro'], '100 549', arabic),
    face(['Geeza Pro Bold', 'GeezaPro-Bold'], '550 900', arabic),
  ].join('')
}

/** The widths one page is measured at, each with whether it is judged. Only Persian and Arabic
 *  pages change with them, and at 1280 px one is enough: a desktop without the desktop faces is
 *  rare. */
export function deviceWidths(lang, phone, platform) {
  if (!phone || platform !== 'darwin' || (lang !== 'fa' && lang !== 'ar'))
    return [{ size: 100, judged: true }]
  return [
    ...DEVICE_SIZES.judged.map((size) => ({ size, judged: true })),
    ...DEVICE_SIZES.shown.map((size) => ({ size, judged: false })),
  ]
}

// Faces that macOS and Windows have and Android and Linux do not: named by the fallback
// @font-face rules (`local()`) and at the end of the font stacks.
const DESKTOP_LOCAL =
  /local\(\s*["']?(Geeza ?Pro[^"')]*|Tahoma[^"')]*|Helvetica ?Neue[^"')]*|Arial[^"')]*|Segoe[^"')]*)["']?\s*\)/g
const DESKTOP_STACK =
  /(?<=[:,]\s*)(system-ui|-apple-system|["']Segoe UI["']|["']?Geeza ?Pro["']?|["']Noto Sans Arabic["']|Helvetica|Arial|Tahoma)(?=\s*[,;}!])/g

/** The CSS as a device without those faces reads it, the stand-in at `size` per cent where the
 *  stacks name one of them. */
export const withoutDesktopFonts = (css, size = 100) =>
  css.replace(DESKTOP_LOCAL, 'local("no-such-face")').replace(DESKTOP_STACK, DEVICE) +
  deviceFaces(size)

/** The same for a page: only what stands in its <style> elements is changed. */
export const pageWithoutDesktopFonts = (html, size) =>
  html.replace(
    /(<style[^>]*>)([\s\S]*?)(<\/style>)/g,
    (_, open, css, close) => open + withoutDesktopFonts(css, size) + close,
  )

/** The sums of one page load from its responses: `{ kind, bytes }`. */
export function sums(responses) {
  const of = (...kinds) =>
    responses.filter((r) => kinds.includes(r.kind)).reduce((n, r) => n + r.bytes, 0)
  return {
    html: of('document', 'stylesheet'),
    scripts: of('script'),
    fonts: of('font'),
    images: of('image'),
    everything: responses.reduce((n, r) => n + r.bytes, 0),
  }
}

const kB = (bytes) => (bytes / 1000).toFixed(1)

/** The reasons one row fails: an empty list when it is within every limit. */
export function failuresOf(row) {
  const limit = limitsFor(row.type, row.lang)
  const out = []
  for (const key of ['html', 'scripts', 'fonts', 'everything']) {
    const counted =
      key === 'everything' && limit.photosExtra ? row.everything - row.images : row[key]
    if (counted > limit[key])
      out.push(`${key === 'html' ? 'HTML with CSS' : key} ${kB(counted)} kB over ${kB(limit[key])}`)
  }
  if (!(row.lcpMs <= TIMES.lcpMs))
    out.push(`largest paint ${(row.lcpMs / 1000).toFixed(2)} s over 2.5`)
  if (!(row.shift <= TIMES.cls))
    out.push(`layout shift ${row.shift.toFixed(3)} over 0.1 (${row.shiftAt})`)
  return out
}

/** The table, one line a row, `now / main / limit` in each column. */
export function table(rows, baseline) {
  const head = [
    'page type',
    'page',
    'lang',
    'HTML+CSS kB',
    'scripts kB',
    'fonts kB',
    'everything kB',
    'paint s',
    'shift',
    'result',
  ]
  const cells = rows.map((row) => {
    const limit = limitsFor(row.type, row.lang)
    const before = baseline?.rows?.[row.key]
    const three = (now, was, max) => `${now} / ${was ?? '-'} / ${max}`
    const bytes = (key, max = limit[key]) => three(kB(row[key]), before && kB(before[key]), kB(max))
    const everything =
      bytes('everything') +
      (limit.photosExtra ? ` (+${kB(row.images)} photographs, not counted)` : '')
    return [
      row.type,
      row.name,
      row.lang,
      bytes('html'),
      bytes('scripts'),
      bytes('fonts'),
      everything,
      three(
        (row.lcpMs / 1000).toFixed(2),
        before && (before.lcpMs / 1000).toFixed(2),
        TIMES.lcpMs / 1000,
      ),
      three(row.shift.toFixed(3), before && before.shift.toFixed(3), TIMES.cls),
      failuresOf(row).length === 0 ? 'ok' : 'OVER',
    ]
  })
  return [head, head.map(() => '---'), ...cells].map((c) => `| ${c.join(' | ')} |`).join('\n')
}

function htmlFiles(dir, path = '/') {
  const out = []
  for (const name of readdirSync(join(dir, path))) {
    const inner = `${path}${name}`
    if (statSync(join(dir, inner)).isDirectory()) out.push(...htmlFiles(dir, `${inner}/`))
    else if (name === 'index.html') out.push(path)
  }
  return out
}

const AREAS = [
  'strabismus',
  'eyelids',
  'tear-ducts',
  'orbit',
  'cataract-lasik-glaucoma',
  'laser-vision',
]

/** Of the built pages of one language, the largest of each content kind (by compressed HTML). */
export function largestContentPages(publicDir, lang) {
  const root = prefix(lang)
  if (!existsSync(join(publicDir, root, 'index.html'))) return {}
  const found = {}
  for (const path of htmlFiles(publicDir, `${root}/`)) {
    const parts = path.slice(root.length).split('/').filter(Boolean)
    const kind =
      parts[0] === 'questions'
        ? 'questions'
        : parts[0] === 'articles' && parts.length === 2
          ? 'article'
          : AREAS.includes(parts[0])
            ? parts.length === 1
              ? 'area'
              : 'topic'
            : null
    if (!kind) continue
    const size = countedBytes('text/html', readFileSync(join(publicDir, path, 'index.html')))
    if (!found[kind] || size > found[kind].size) found[kind] = { path, size }
  }
  return Object.fromEntries(Object.entries(found).map(([kind, f]) => [kind, f.path]))
}

/** A country whose visitors get each language at `/` (config/site.yaml, first_language). */
export const COUNTRIES = { fa: 'IR', en: 'US', ar: 'IQ', tg: 'TJ' }

/** Every page measured, apart from the confirmations (their addresses are made by sending a
 *  form). `name` with the language is the row's key, the same on `main`. `slow`: also on slow 3G,
 *  the seven pages of architecture section 8. `who`: signed in as whom. */
export function pageList(publicDir) {
  const pages = []
  const add = (type, name, lang, path, more = {}) =>
    pages.push({
      type,
      name,
      lang,
      path: `${prefix(lang)}${path}`,
      key: `${name} ${lang}`,
      ...more,
    })
  for (const lang of LANGS) {
    // The Persian home's own address is /fa/; `/` answers with a home by the visitor's country.
    add('home', 'home', lang, lang === 'fa' ? '/fa/' : '/', { slow: true })
    for (const [kind, path] of Object.entries(largestContentPages(publicDir, lang)))
      pages.push({
        type: 'content',
        name: kind,
        lang,
        path,
        key: `${kind} ${lang}`,
        slow: kind === 'topic',
      })
    add('about', 'about', lang, '/about/')
    add('about', 'office', lang, '/office/', { slow: true })
    // The abroad form is part of this page: /abroad/request/ sends a GET back to it.
    add('abroad', 'abroad', lang, '/abroad/')
    add('booking', 'booking', lang, '/booking/', { slow: true, holds: BOOKING_HOLDS })
    add('form', 'check', lang, '/check/')
  }
  // (cr-11-T135) `/` itself, as each language's country gets it.
  for (const [lang, country] of Object.entries(COUNTRIES))
    pages.push({ type: 'home', name: 'home at /', lang, path: '/', key: `root ${lang}`, country })
  for (const lang of ['fa', 'en']) {
    add('booking', 'booking-routine', lang, '/booking/routine/', { holds: BOOKING_HOLDS })
    add('form', 'request', lang, '/request/', { slow: true })
    add('form', 'sign-in', lang, '/sign-in/', { slow: true })
    add('form', 'sign-up', lang, '/sign-up/')
    for (const [name, path] of [
      ['portal home', '/portal/'],
      ['portal visits', '/portal/visits/'],
      ['portal record', '/portal/record/'],
      ['portal details', '/portal/details/'],
      ['portal book', '/portal/book/'],
    ])
      add('portal', name, lang, path, { who: 'patient' })
    for (const [name, path] of [
      ['staff day', '/staff/day/'],
      ['staff find', '/staff/find/'],
      ['staff patient', '/staff/patients/2001/details/'],
      ['staff messages', '/staff/messages/'],
    ])
      add('portal', name, lang, path, { who: 'staff' })
    add('portal', 'staff closures', lang, '/staff/closures/', { who: 'admin' })
    add('phoneBooking', 'staff phone booking', lang, PHONE_BOOKING_PATH, {
      who: 'admin',
      holds: PHONE_BOOKING_HOLDS,
    })
    add('phoneBooking', 'staff phone booking month', lang, PHONE_BOOKING_MONTH_PATH, {
      who: 'admin',
      holds: [
        ...PHONE_BOOKING_HOLDS,
        {
          what: 'the free times of the month',
          selector: 'input[type="radio"][name="slot"]',
          atLeast: 10,
        },
      ],
    })
  }
  return pages
}
