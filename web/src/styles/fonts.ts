// The two web fonts and their metric-adjusted fallback faces (standards section 9, "Fonts";
// architecture section 0, suggestion 2). The web font's own @font-face names our file only.
// Each fallback face takes a system font through local() and scales it to the web font's width,
// so a page drawn in it looks as much like the web font's as possible.
//
// (cr-11-T178, DS-203; bugs cr-11-sit10-performance-1, cr-11-sit5-mobile-2, cr-11-c16-tech-lead-1)
// `font-display: optional`: a font that is late never replaces the fallback on that page, so no line
// breaks anew under the reader. It is in the cache for the next page. A browser test that measures
// text in the web font loads the page, waits for the fonts and loads it again.
//
// Measured in W1 (Chromium 1255 on macOS arm64, canvas measureText at 100 px over the sample
// content): width of the web font divided by the width of the system font, at weight 400 for the
// regular face and the mean of weights 400 and 800 against the system bold for the bold face.
//
// (cr-11-T18) Linux and Android have none of those fonts, so their pages were set in an unmatched
// one and moved when the web font came (0.300 on the Tajik booking page). Added, with the source of
// each figure (the bold figure is the mean of the web font at 700 and at 800 over the system bold):
//  - Liberation Sans, Arimo: made with Arial's widths, so they share Arial's face. Checked in
//    @capsizecss/metrics (github.com/seek-oss/capsize, 89409a9, read 2026-12-28): Arimo and Arial
//    are both 913 of 2048 on average, 983 in bold.
//  - Noto Sans, and Arial and Helvetica Neue for Tajik: measured as above, on the Cyrillic text of
//    the Tajik pages.
//  - Roboto: Latin, regular, measured on fontverter's copy (0.998); the same table gives 0.998, and
//    the bold comes from it. For Tajik the table's Latin averages stand in for the Cyrillic ones
//    (for Arial the two differ by 1.5 %).
//  - Segoe UI: from the same table.
// Noto Naskh Arabic (Android's Persian and Arabic letters) has no figure for its Arabic letters
// anywhere we could read, so (cr-11-T178, DS-203) it is named at 100 %, not matched. The last Vazirmatn face holds Latin fonts only: it
// draws no Persian letter, but it gives every line Vazirmatn's height and baseline.
//
// (cr-7-T1) This module loads no `node:` module, so the renderer core can run in a Worker: a font
// names its file as a package specifier, and build/font-source.ts resolves it on disk.
import type { Lang } from '@clinic/shared/core'

export interface FontFile {
  /** Logical asset name, e.g. "vazirmatn-nl.woff2". */
  name: string
  family: string
  /** (cr-2) The `unicode-range` of a family split into files: the browser downloads a file only
   *  for a page that draws a character in its range (the Tajik face, D19). */
  unicodeRange?: string
  /** The font file as a package specifier. Only the build resolves it (build/font-source.ts),
   * so the renderer (which needs the name only) loads without the font packages, which are
   * devDependencies. */
  file: string
  weight: string
  /** The web font's own ascent and descent, as a fraction of the em (measured). */
  ascent: number
  descent: number
  fallbacks: readonly { family: string; regular: Fallback; bold: Fallback }[]
}

interface Fallback {
  local: readonly string[]
  sizeAdjust: number
}

/** (cr-11-T6) The weights the design uses, and so the only ones a served file holds. */
export const WEIGHTS = { min: 400, max: 800 } as const
const WEIGHT = `${String(WEIGHTS.min)} ${String(WEIGHTS.max)}`

/** Fontsource's unicode-range of each Noto Sans file (package index.css, 5.3.1). */
const NOTO_RANGES = {
  latin:
    'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  cyrillic: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116',
  // (cr-11-T6) only the six Tajik letters beyond the Cyrillic file, both cases: Ғ Қ Ҳ Ҷ Ӣ Ӯ
  'cyrillic-ext': 'U+0492-0493,U+049A-049B,U+04B2-04B3,U+04B6-04B7,U+04E2-04E3,U+04EE-04EF',
} as const

// A face's full name and its PostScript name are enough for local(); every page carries these names.
const LIBERATION = ['Liberation Sans', 'LiberationSans', 'Arimo']
const LIBERATION_BOLD = ['Liberation Sans Bold', 'LiberationSans-Bold', 'Arimo Bold']
const ROBOTO = ['Roboto', 'Roboto-Regular']
const ROBOTO_BOLD = ['Roboto Bold', 'Roboto-Bold']
const NOTO = ['Noto Sans', 'NotoSans-Regular']
const NOTO_BOLD = ['Noto Sans Bold', 'NotoSans-Bold']

// (cr-11-T178, DS-203) Android's face for Persian and Arabic letters.
const NASKH = ['Noto Naskh Arabic', 'NotoNaskhArabic-Regular']
const NASKH_BOLD = ['Noto Naskh Arabic Bold', 'NotoNaskhArabic-Bold']

const NOTO_FALLBACKS: FontFile['fallbacks'] = [
  {
    family: 'Noto fallback 1',
    regular: { local: ['Arial', 'ArialMT', ...LIBERATION], sizeAdjust: 1.048 },
    bold: { local: ['Arial Bold', 'Arial-BoldMT', ...LIBERATION_BOLD], sizeAdjust: 1.055 },
  },
  {
    family: 'Noto fallback 2',
    regular: { local: ROBOTO, sizeAdjust: 1.066 },
    bold: { local: ROBOTO_BOLD, sizeAdjust: 1.119 },
  },
]

export const FONTS: readonly FontFile[] = [
  {
    name: 'vazirmatn-nl.woff2',
    family: 'Vazirmatn',
    file: 'vazirmatn/misc/Non-Latin/fonts/webfonts/Vazirmatn-NL[wght].woff2',
    weight: WEIGHT,
    ascent: 1.03,
    descent: 0.54,
    fallbacks: [
      {
        family: 'Vazirmatn fallback 1',
        regular: { local: ['Geeza Pro', 'GeezaPro'], sizeAdjust: 1.074 },
        bold: { local: ['Geeza Pro Bold', 'GeezaPro-Bold'], sizeAdjust: 0.945 },
      },
      // Two faces of one family: the browser asks the later one first, so a device with Tahoma keeps
      // it, and Android, which has none, draws its own Arabic letters in this one.
      {
        family: 'Vazirmatn fallback 2',
        regular: { local: NASKH, sizeAdjust: 1 },
        bold: { local: NASKH_BOLD, sizeAdjust: 1 },
      },
      {
        family: 'Vazirmatn fallback 2',
        regular: { local: ['Tahoma'], sizeAdjust: 0.915 },
        bold: { local: ['Tahoma Bold', 'Tahoma-Bold'], sizeAdjust: 0.826 },
      },
      {
        family: 'Vazirmatn fallback 3',
        regular: { local: [...LIBERATION, ...ROBOTO, ...NOTO], sizeAdjust: 1.006 },
        bold: { local: [...LIBERATION_BOLD, ...ROBOTO_BOLD, ...NOTO_BOLD], sizeAdjust: 0.945 },
      },
    ],
  },
  {
    name: 'atkinson-hyperlegible-next.woff2',
    family: 'Atkinson Hyperlegible Next',
    file: '@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2',
    weight: WEIGHT,
    ascent: 0.98,
    descent: 0.32,
    fallbacks: [
      {
        family: 'Atkinson fallback 1',
        regular: { local: ['Helvetica Neue', 'HelveticaNeue'], sizeAdjust: 0.976 },
        bold: { local: ['Helvetica Neue Bold', 'HelveticaNeue-Bold'], sizeAdjust: 0.979 },
      },
      {
        family: 'Atkinson fallback 2',
        regular: { local: ['Arial', 'ArialMT', ...LIBERATION], sizeAdjust: 0.982 },
        bold: { local: ['Arial Bold', 'Arial-BoldMT', ...LIBERATION_BOLD], sizeAdjust: 0.975 },
      },
      {
        family: 'Atkinson fallback 3',
        regular: { local: [...ROBOTO, 'Segoe UI', 'SegoeUI'], sizeAdjust: 0.998 },
        bold: { local: ROBOTO_BOLD, sizeAdjust: 1.077 },
      },
      {
        family: 'Atkinson fallback 4',
        regular: { local: NOTO, sizeAdjust: 0.944 },
        bold: { local: NOTO_BOLD, sizeAdjust: 0.975 },
      },
    ],
  },
  // (cr-2, D19, DS-8) Tajik pages: Noto Sans from @fontsource-variable/noto-sans (OFL-1.1), its
  // stock latin, cyrillic and cyrillic-ext files behind their unicode-range, so no Persian,
  // English or Arabic page downloads them.
  ...(['latin', 'cyrillic', 'cyrillic-ext'] as const).map((subset): FontFile => ({
    name: `noto-sans-${subset}.woff2`,
    family: 'Noto Sans',
    unicodeRange: NOTO_RANGES[subset],
    file: `@fontsource-variable/noto-sans/files/noto-sans-${subset}-wght-normal.woff2`,
    weight: WEIGHT,
    ascent: 1.069,
    descent: 0.293,
    // One set of faces for the family, declared with its first file.
    fallbacks: subset === 'latin' ? NOTO_FALLBACKS : [],
  })),
]

const pct = (n: number) => `${(n * 100).toFixed(1)}%`

function fallbackFace(font: FontFile, family: string, face: Fallback, weight: string): string {
  const src = face.local.map((l) => `local("${l}")`).join(',')
  return (
    `@font-face{font-family:"${family}";src:${src};font-weight:${weight};` +
    `size-adjust:${pct(face.sizeAdjust)};ascent-override:${pct(font.ascent / face.sizeAdjust)};` +
    `descent-override:${pct(font.descent / face.sizeAdjust)};line-gap-override:0%}`
  )
}

/** The @font-face rules for every font, given the served path of each file. */
export function fontFaces(served: (name: string) => string): string {
  return FONTS.map((font) => {
    const range = font.unicodeRange === undefined ? '' : `;unicode-range:${font.unicodeRange}`
    const own =
      `@font-face{font-family:"${font.family}";src:url("${served(font.name)}") format("woff2");` +
      `font-weight:${font.weight};font-display:optional${range}}`
    const fallbacks = font.fallbacks.flatMap((f) => [
      fallbackFace(font, f.family, f.regular, '100 549'),
      fallbackFace(font, f.family, f.bold, '550 900'),
    ])
    return [own, ...fallbacks].join('\n')
  }).join('\n')
}

function font(name: string): FontFile {
  const found = FONTS.find((f) => f.name === name)
  if (found === undefined) throw new Error(`no font ${name}`)
  return found
}

/** (cr-2, D19) The font files a page in each language draws with: Persian one file; English one;
 *  Arabic the Persian file, and its Latin digits from the English one; Tajik the Noto Sans files.
 *  (cr-11-c18-tech-lead-1) The page preloads them all: with `font-display: optional` a file that is
 *  asked for only when the page is laid out comes too late to be drawn on a first visit. */
export const PAGE_FONTS: Record<Lang, readonly string[]> = {
  fa: ['vazirmatn-nl.woff2'],
  en: ['atkinson-hyperlegible-next.woff2'],
  ar: ['vazirmatn-nl.woff2', 'atkinson-hyperlegible-next.woff2'],
  tg: ['noto-sans-cyrillic.woff2', 'noto-sans-latin.woff2', 'noto-sans-cyrillic-ext.woff2'],
}

/** The main font file of a page: the first of its language's. */
export function fontFor(lang: Lang): FontFile {
  return font(PAGE_FONTS[lang][0] ?? '')
}

/** Every font file a page in `lang` may load. */
export function fontsOf(lang: Lang): FontFile[] {
  return PAGE_FONTS[lang].map(font)
}

/** (cr-11-c18-tech-lead-1) The served paths of every font file a page in `lang` draws with, read
 *  from the @font-face rules of its own stylesheet (a served name is `<name>.<hash>.woff2`), so the
 *  page preloads exactly the files its text asks for. */
export function fontPathsIn(css: string, lang: Lang): string[] {
  const urls = [...css.matchAll(/url\("?([^")]+\.woff2)"?\)/g)].map((m) => m[1] ?? '')
  return PAGE_FONTS[lang].flatMap((name) => {
    const stem = `/${name.slice(0, -'woff2'.length)}`
    return urls.find((url) => url.includes(stem)) ?? []
  })
}
