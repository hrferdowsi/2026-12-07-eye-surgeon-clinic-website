// The hand-written browser scripts (architecture section 3.4), read from src/scripts.
import { readFileSync } from 'node:fs'

const dir = new URL('../../src/scripts/', import.meta.url)

export function readScript(
  name: 'seen.js' | 'site.js' | 'forms.js' | 'fields.js' | 'sw.js' | 'session.js' | 'account.js',
): string {
  return readFileSync(new URL(name, dir), 'utf8')
}

/** Whole-line comments and indentation go; the code is left as written. */
export function minifyScript(js: string): string {
  return js
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('//'))
    .join('\n')
}

/** Replaces the one marked value in a script, failing loudly if the marker is gone. */
function fill(js: string, marker: RegExp, value: string, name: string): string {
  if (!marker.test(js)) throw new Error(`${name}: marker ${marker.source} not found`)
  return js.replace(marker, () => value)
}

/** (cr-4-T7) The inlined `seen` script of the home pages, exactly as shipped, with the
 *  configured first-language flag (first_language.persian_if_listed, MK-23) written in, and
 *  (cr-4-performance-p1-1, D28) the served path of the Persian font the root preloads when the
 *  visitor stays on it; '' adds no preload. */
export function seenScript(persianIfListed: boolean, rootFont = ''): string {
  const flagged = fill(
    readScript('seen.js'),
    /\/\*persian_if_listed\*\/ (true|false)/,
    `/*persian_if_listed*/ ${String(persianIfListed)}`,
    'seen.js',
  )
  return minifyScript(
    fill(flagged, /\/\*root_font\*\/ ''/, `/*root_font*/ ${JSON.stringify(rootFont)}`, 'seen.js'),
  )
}

export interface WorkerSettings {
  /** Changes with every build whose output changes; names the caches. */
  buildId: string
  /** The public built pages, by served path, the worker may store (an allow-list). */
  pages: readonly string[]
  /** The fingerprinted files' path prefix ("/assets/"). */
  assets: string
  /** SW_KILL=1: the worker deletes its caches and unregisters itself. */
  kill: boolean
}

/** Addresses the worker must never store (standards 13c): patient pages, staff, the preview's
 *  sample states, the calendar file. The build refuses an allow-list that names one. */
export const NEVER_STORED =
  /^\/(?:(?:en|ar|tg)\/)?(?:booking|request|check|staff|preview)(?:\/|$)|visit\.ics$|\/done\//

/** (cr-4-T8) sw.js as shipped: the hand-written worker with this build's settings written in. */
export function serviceWorker(s: WorkerSettings): string {
  const refused = s.pages.filter((p) => NEVER_STORED.test(p))
  if (refused.length > 0) throw new Error(`sw.js: never-stored pages listed: ${refused.join(', ')}`)
  const settings = JSON.stringify({
    id: s.buildId,
    kill: s.kill,
    assets: s.assets,
    pages: s.kill ? [] : [...s.pages].sort(),
  })
  return minifyScript(
    fill(readScript('sw.js'), /\/\*settings\*\/ \{[^\n]*\}/, `/*settings*/ ${settings}`, 'sw.js'),
  )
}
