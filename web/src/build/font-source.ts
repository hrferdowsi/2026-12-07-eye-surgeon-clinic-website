// (cr-7-T1) The font files on disk, resolved from their packages only when the build reads them.
// Kept out of styles/fonts.ts so the renderer core loads no `node:` module.
// (cr-11-T6; architecture 3.10, "Fonts") The served file of each font: one variable file per
// family with the weights 400 to 800, the letters its languages need and the layout features the
// pages use, `tnum` (even-width digits) among them. Trimmed by subset-font at build time.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import subsetFont from 'subset-font'
import { FONTS, WEIGHTS, type FontFile } from '../styles/fonts.js'
import { woff2Cmap } from './font-check.js'
import { MEMO_VERSION, memoDir, memoised } from './memo.js'

const require = createRequire(import.meta.url)
const productRoot = fileURLToPath(new URL('../../../', import.meta.url))

/** The untrimmed file in its package. */
export function fontSource(font: FontFile): string {
  return require.resolve(font.file)
}

/** The characters of ranges such as "0621-063A", as in a `unicode-range` without its "U+". */
function chars(ranges: string): string {
  return ranges
    .trim()
    .split(/\s+/)
    .map((r) => {
      const [from = '', to = from] = r.split('-')
      const first = parseInt(from, 16)
      return String.fromCodePoint(
        ...Array.from({ length: parseInt(to, 16) - first + 1 }, (_, i) => first + i),
      )
    })
    .join('')
}

/** The letters kept of a file that has more than its languages need; the other files (English, and
 *  the Latin and Cyrillic files of Tajik) are kept whole, as names and addresses may use them. */
const KEEP: Partial<Record<string, string>> = {
  // Persian and Arabic letters, their marks and digits, and the five Kurdish letters (names in
  // Iran). Left out: Urdu, Uyghur and other letters, and the presentation forms (U+FBxx, U+FExx),
  // which no page writes: a letter's joined shapes come from the layout features.
  'vazirmatn-nl.woff2': chars(`
    0020-0021 0028-0029 002B 002D-002F 003A 003D 005B 005D 00A0 00AB 00BB 00D7 00F7
    060C 061B 061F 0621-063A 0640-0655 0660-066C 0670-0671 067E 0686 0695 0698 06A9 06AF
    06B5 06C0 06C6 06CC 06CE 06D5 06F0-06F9 200B-200F 2012-2014 202A-202E 2212 2215 25CC FDFC`),
  // The six Tajik letters, both cases (the file's unicode-range in styles/fonts.ts).
  'noto-sans-cyrillic-ext.woff2': 'ҒғҚқҲҳҶҷӢӣӮӯ',
}

/** The layout features kept. The stylistic sets of Vazirmatn are not used by any page. */
const FEATURES = [
  ...['ccmp', 'locl', 'init', 'medi', 'fina', 'isol', 'rlig', 'liga', 'calt', 'rclt'],
  ...['mark', 'mkmk', 'curs', 'kern', 'tnum', 'frac', 'numr', 'dnom'],
]

/** The bytes the site serves for a font. The same source and choices give the same bytes, so they
 *  are kept beside the encoded images (memo.ts). */
export function servedFont(font: FontFile): Promise<Buffer> {
  const source = readFileSync(fontSource(font))
  const text = KEEP[font.name] ?? String.fromCodePoint(...woff2Cmap(source))
  const axes = { wght: { ...WEIGHTS } }
  const key = createHash('sha256')
    .update(JSON.stringify([MEMO_VERSION, 'subset-font@2.10.0', text, FEATURES, axes]))
    .update(source)
    .digest('hex')
  return memoised(key, memoDir(productRoot), () =>
    subsetFont(source, text, {
      targetFormat: 'woff2',
      keepFeatures: FEATURES,
      variationAxes: axes,
    }),
  )
}

/** Every served font file by its name. */
export async function servedFonts(): Promise<Map<string, Buffer>> {
  return new Map(await Promise.all(FONTS.map(async (f) => [f.name, await servedFont(f)] as const)))
}
