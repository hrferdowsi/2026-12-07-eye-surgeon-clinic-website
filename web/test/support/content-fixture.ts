// A content set for tests: the repository's sample content (product/content) plus test-fixture
// questions, privacy and abroad pages (test/fixtures/pages), which the sample set does not hold
// yet (task T6 brings the real ones). Copied into a directory the test owns, so a test may add
// or break a file without touching the repository.
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const web = fileURLToPath(new URL('../../', import.meta.url))
export const SAMPLE_CONTENT = join(web, '..', 'content')
const PAGES = join(web, 'test', 'fixtures', 'pages')

/** Writes the fixture content set into `dir` (emptied first) and returns `dir`. */
export function fixtureContent(dir: string): string {
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  for (const lang of ['fa', 'en']) {
    cpSync(join(SAMPLE_CONTENT, lang), join(dir, lang), { recursive: true })
    cpSync(join(PAGES, lang), join(dir, lang, 'pages'), { recursive: true })
  }
  return dir
}
