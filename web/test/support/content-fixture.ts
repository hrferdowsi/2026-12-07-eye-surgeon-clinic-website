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
import { testConfig } from '@clinic/shared/fixtures'

const web = fileURLToPath(new URL('../../', import.meta.url))
export const FIXTURE_CONTENT = join(web, 'test', 'fixtures', 'content')
export const REAL_CONTENT = join(web, '..', 'content')

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const faDigits = (n: number) => String(n).replace(/\d/g, (d) => FA_DIGITS[Number(d)] ?? d)

function areaFile(lang: 'fa' | 'en', order: number): string {
  const name = lang === 'fa' ? `حوزهٔ آزمون ${faDigits(order)}` : `Test area ${String(order)}`
  const line = lang === 'fa' ? 'سطر دوم حوزهٔ آزمون' : 'The second line of a test area'
  const description =
    lang === 'fa'
      ? '(نمونهٔ آزمون) حوزه‌ای که پیکربندی دارد.'
      : '(Test fixture) An area the configuration lists.'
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
    for (const lang of ['fa', 'en'] as const) {
      const file = join(dir, lang, 'areas', `${id}.md`)
      if (!existsSync(file)) writeFileSync(file, areaFile(lang, i + 1))
    }
  })
  return dir
}

/** The fixture content set for the sample configuration's areas, in a new temporary directory. */
export function sampleFixtureContent(): string {
  return fixtureContent(join(mkdtempSync(join(tmpdir(), 'web-content-')), 'content'))
}
