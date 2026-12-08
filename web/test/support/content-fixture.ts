// The test content set (test/fixtures/content): a small, fixed set of test-fixture text, so unit
// and browser tests do not depend on the real content in product/content, which marketing
// changes. `fixtureContent` copies it into a directory the test owns, so a test may add or break
// a file without touching the repository. REAL_CONTENT is the real set, which one build test
// loads and builds as it is.
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const web = fileURLToPath(new URL('../../', import.meta.url))
export const FIXTURE_CONTENT = join(web, 'test', 'fixtures', 'content')
export const REAL_CONTENT = join(web, '..', 'content')

/** Writes the fixture content set into `dir` (emptied first) and returns `dir`. */
export function fixtureContent(dir: string): string {
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  cpSync(FIXTURE_CONTENT, dir, { recursive: true })
  return dir
}
