// Path rules of openapi.yaml: query strings ignored (rule 1), trailing slash (rule 2), the
// language of a path (rule 4).
import { existsSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import type { Lang } from '@clinic/shared'

/** The path without the query string, which is never read (rule 1). */
export function pathOf(url: string): string {
  const q = url.indexOf('?')
  return q === -1 ? url : url.slice(0, q)
}

/** The path as the router matches it: without the query, percent-decoded. Null when the
 *  encoding is malformed, so a caller deciding access can refuse rather than pass. */
export function decodedPathOf(url: string): string | null {
  try {
    return decodeURIComponent(pathOf(url))
  } catch {
    return null
  }
}

/** The language of an error page for a path: English under /en/, and under /ar/ and /tg/ too
 *  (Arabic and Tajik error pages are Later), Persian everywhere else (R19, rule 4). */
export function langOf(path: string): Lang {
  for (const prefix of ['/en', '/ar', '/tg']) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return 'en'
  }
  return 'fa'
}

/** Exact paths without a trailing slash that are not files with an extension. */
const SLASHLESS = new Set(['/healthz'])
/** Only plain paths are redirected; `//host` or `/\host` would leave the site. */
const REDIRECTABLE = /^\/(?![/\\])[A-Za-z0-9._~!$&'()*+,;=:@%/-]*$/

/** Rule 2: the 308 target for a page path written without its slash, or null. */
export function slashTarget(path: string): string | null {
  if (path.endsWith('/') || SLASHLESS.has(path) || !REDIRECTABLE.test(path)) return null
  const last = path.slice(path.lastIndexOf('/') + 1)
  return last.includes('.') ? null : `${path}/`
}

/** Pages that moved: old path (with its slash) to the new one, for both languages (cr-6-4). */
const MOVED = new Map([
  ['/cataract-lasik-glaucoma/lasik-prk/', '/laser-vision/lasik-prk/'],
  ['/en/cataract-lasik-glaucoma/lasik-prk/', '/en/laser-vision/lasik-prk/'],
])

/** The 308 target for a moved page, with or without its trailing slash, or null. */
export function movedTarget(path: string): string | null {
  return MOVED.get(path.endsWith('/') ? path : `${path}/`) ?? null
}

/** True when a built file answers GET for `path` (a directory answers with its index.html). */
export function builtFileExists(publicRoot: string, path: string): boolean {
  let decoded: string
  try {
    decoded = decodeURIComponent(path)
  } catch {
    return false
  }
  if (decoded.includes('\0')) return false
  const file = join(publicRoot, decoded.endsWith('/') ? `${decoded}index.html` : decoded)
  const inside = relative(publicRoot, file)
  if (inside.startsWith(`..${sep}`) || inside === '..') return false
  return existsSync(file) && statSync(file).isFile()
}
