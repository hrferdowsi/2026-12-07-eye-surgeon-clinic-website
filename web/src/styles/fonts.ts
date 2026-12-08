// The two web fonts and their metric-adjusted fallback faces (standards section 9, "Fonts";
// architecture section 0, suggestion 2). The web font's own @font-face names our file only.
// Each fallback face takes a system font through local() and scales it to the web font's width,
// so the swap at font arrival re-wraps as little as possible.
//
// Measured in W1 (Chromium 1255 on macOS arm64, canvas measureText at 100 px over the sample
// content): width of the web font divided by the width of the system font, at weight 400 for the
// regular face and the mean of weights 400 and 800 against the system bold for the bold face.
// Segoe UI, Noto Naskh Arabic and Roboto are not installed on the build machine and could not be
// measured; they are left out rather than guessed (standards section 8, "Not verifiable").
import { createRequire } from 'node:module'
import type { Lang } from '@clinic/shared'

const require = createRequire(import.meta.url)

export interface FontFile {
  /** Logical asset name, e.g. "vazirmatn-nl.woff2". */
  name: string
  family: string
  lang: Lang
  /** Path of the font file in its package. A getter, resolved only when the build reads it, so
   * the renderer (which needs the name only) loads without the font packages, which are
   * devDependencies. */
  readonly source: string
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

export const FONTS: readonly FontFile[] = [
  {
    name: 'vazirmatn-nl.woff2',
    family: 'Vazirmatn',
    lang: 'fa',
    get source() {
      return require.resolve('vazirmatn/misc/Non-Latin/fonts/webfonts/Vazirmatn-NL[wght].woff2')
    },
    weight: '100 900',
    ascent: 1.03,
    descent: 0.54,
    fallbacks: [
      {
        family: 'Vazirmatn fallback 1',
        regular: { local: ['Geeza Pro', 'GeezaPro'], sizeAdjust: 1.074 },
        bold: { local: ['Geeza Pro Bold', 'GeezaPro-Bold'], sizeAdjust: 0.945 },
      },
      {
        family: 'Vazirmatn fallback 2',
        regular: { local: ['Tahoma'], sizeAdjust: 0.915 },
        bold: { local: ['Tahoma Bold', 'Tahoma-Bold'], sizeAdjust: 0.826 },
      },
    ],
  },
  {
    name: 'atkinson-hyperlegible-next.woff2',
    family: 'Atkinson Hyperlegible Next',
    lang: 'en',
    get source() {
      return require.resolve('@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2')
    },
    weight: '200 800',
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
        regular: { local: ['Arial', 'ArialMT'], sizeAdjust: 0.982 },
        bold: { local: ['Arial Bold', 'Arial-BoldMT'], sizeAdjust: 0.975 },
      },
    ],
  },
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
    const own =
      `@font-face{font-family:"${font.family}";src:url("${served(font.name)}") format("woff2");` +
      `font-weight:${font.weight};font-display:swap}`
    const fallbacks = font.fallbacks.flatMap((f) => [
      fallbackFace(font, f.family, f.regular, '100 549'),
      fallbackFace(font, f.family, f.bold, '550 900'),
    ])
    return [own, ...fallbacks].join('\n')
  }).join('\n')
}

export function fontFor(lang: Lang): FontFile {
  const font = FONTS.find((f) => f.lang === lang)
  if (font === undefined) throw new Error(`no font for ${lang}`)
  return font
}
