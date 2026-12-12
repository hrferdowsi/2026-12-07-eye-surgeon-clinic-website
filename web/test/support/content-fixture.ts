// The test content set (test/fixtures/content): a small, fixed set of test-fixture text, so unit
// and browser tests do not depend on the real content in product/content, which marketing
// changes. `fixtureContent` copies it into a directory the test owns, so a test may add or break
// a file without touching the repository. REAL_CONTENT is the real set, which one build test
// loads and builds as it is.
// cr-1 (standards 13a): the configuration decides how many areas there are. Every configured area
// without a fixture file gets one, written here in both languages, so the set never falls behind.
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ALL_LANGS, type Lang } from '@clinic/shared'
import { testConfig } from '@clinic/shared/fixtures'

const web = fileURLToPath(new URL('../../', import.meta.url))
export const FIXTURE_CONTENT = join(web, 'test', 'fixtures', 'content')
export const REAL_CONTENT = join(web, '..', 'content')

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const faDigits = (n: number) => String(n).replace(/\d/g, (d) => FA_DIGITS[Number(d)] ?? d)

/** (cr-2) Test-fixture words of a generated area file in each language. */
const AREA: Record<
  Lang,
  { name: (n: number) => string; line: string; description: (n: string) => string }
> = {
  fa: {
    name: (n) => `حوزهٔ آزمون ${faDigits(n)}`,
    line: 'سطر دوم حوزهٔ آزمون',
    description: (n) => `(نمونهٔ آزمون) حوزه‌ای که پیکربندی دارد، ${n}.`,
  },
  en: {
    name: (n) => `Test area ${String(n)}`,
    line: 'The second line of a test area',
    description: (n) => `(Test fixture) An area the configuration lists, ${n}.`,
  },
  ar: {
    name: (n) => `مجال الاختبار ${String(n)}`,
    line: 'السطر الثاني لمجال الاختبار',
    description: (n) => `(نموذج اختبار) مجال في الإعدادات، ${n}.`,
  },
  tg: {
    name: (n) => `Соҳаи санҷишӣ ${String(n)}`,
    line: 'Сатри дуюми соҳаи санҷишӣ',
    description: (n) => `(Намунаи санҷишӣ) Соҳае, ки дар танзимот ҳаст, ${n}.`,
  },
}

function areaFile(lang: Lang, order: number): string {
  const name = AREA[lang].name(order)
  const { line } = AREA[lang]
  const description = AREA[lang].description(lang === 'fa' ? faDigits(order) : String(order))
  return [
    '---',
    `title: ${name}`,
    `description: ${description}`,
    `heading: ${name}`,
    `name: ${name}`,
    `line: ${line}`,
    `order: ${String(order)}`,
    '---',
    '',
    `${line}.`,
    '',
  ].join('\n')
}

/** Writes the fixture content set into `dir` (emptied first) and returns `dir`. `areas` are the
 *  configured area ids, in order; the default is the sample configuration's. */
export function fixtureContent(
  dir: string,
  areas: readonly string[] = testConfig('sample').areas.list.map((a) => a.id),
): string {
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  cpSync(FIXTURE_CONTENT, dir, { recursive: true })
  areas.forEach((id, i) => {
    for (const lang of ALL_LANGS) {
      const file = join(dir, lang, 'areas', `${id}.md`)
      mkdirSync(join(dir, lang, 'areas'), { recursive: true })
      if (!existsSync(file)) writeFileSync(file, areaFile(lang, i + 1))
    }
  })
  return dir
}

/** The fixture content set for the sample configuration's areas, in a new temporary directory. */
export function sampleFixtureContent(): string {
  return fixtureContent(join(mkdtempSync(join(tmpdir(), 'web-content-')), 'content'))
}
