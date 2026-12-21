// Path rules of openapi.yaml: query strings ignored (rule 1), trailing slash (rule 2), the
// language of a path (rule 4). The rules that read no file live in path-rules.ts (cr-7).
import { existsSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

export { decodedPathOf, langOf, movedTarget, pathOf, slashTarget } from './path-rules.js'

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
