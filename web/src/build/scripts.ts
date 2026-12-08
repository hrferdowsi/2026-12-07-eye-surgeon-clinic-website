// The hand-written browser scripts (architecture section 3.4), read from src/scripts.
import { readFileSync } from 'node:fs'

const dir = new URL('../../src/scripts/', import.meta.url)

export function readScript(name: 'seen.js' | 'site.js' | 'forms.js'): string {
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
