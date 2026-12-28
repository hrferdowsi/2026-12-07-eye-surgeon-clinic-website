// Writes src/auth/common-passwords.ts from a public list of common passwords, commonest first, one
// a line (cr-11-T22; openapi.yaml Q7). Run once, with a file whose licence allows it:
//   node backend/worker/scripts/common-passwords.mjs <list.txt> "<source URL>" "<licence>"
// It downloads nothing. It keeps entries of 8 characters or more that the earlier rules do not
// already refuse, up to 100 000 bytes.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const MIN_LENGTH = 8
export const MAX_BYTES = 100_000
export const MIN_ENTRIES = 5_000
const OUT = fileURLToPath(new URL('../src/auth/common-passwords.ts', import.meta.url))

/** The entries kept, in the list's order. */
export function entriesOf(text) {
  const kept = new Set()
  let bytes = 0
  for (const line of text.split(/\r?\n/)) {
    const entry = line.normalize('NFC').toLowerCase()
    const points = [...entry]
    // Printable ASCII only, without the backtick, the backslash and `${` of the template below.
    if (points.length < MIN_LENGTH || !/^[!-~]+$/.test(entry) || /[`\\]|\$\{/.test(entry)) continue
    if (points.every((c) => c === points[0]) || kept.has(entry)) continue
    if (bytes + entry.length + 1 > MAX_BYTES) break
    bytes += entry.length + 1
    kept.add(entry)
  }
  return [...kept]
}

export function moduleOf(entries, source, licence) {
  return `// The common passwords \`checkPassword\` refuses (openapi.yaml Q7, BA-103, R53). Written by
// backend/worker/scripts/common-passwords.mjs from a public list; do not edit by hand.
//
// Source: ${source}
// Licence: ${licence}

const ENTRIES = \`
${entries.join('\n')}
\`

/** Lower case, one entry a line in ENTRIES, commonest first. */
export const COMMON_PASSWORDS: ReadonlySet<string> = new Set(ENTRIES.split('\\n').filter(Boolean))
`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, source, licence] = process.argv.slice(2)
  if (!file || !source || !licence) throw new Error('usage: <list.txt> "<source>" "<licence>"')
  const entries = entriesOf(readFileSync(file, 'utf8'))
  if (entries.length < MIN_ENTRIES) {
    throw new Error(`only ${entries.length} entries; at least ${MIN_ENTRIES} are needed`)
  }
  writeFileSync(OUT, moduleOf(entries, source, licence))
  process.stdout.write(`${entries.length} entries written\n`)
}
