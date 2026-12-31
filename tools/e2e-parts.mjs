// Cuts the end-to-end suite (e2e/) into N parts of about the same time and runs one of them
// (cr-11-T173): `node tools/e2e-parts.mjs 2/6`. Playwright's own --shard cuts by the number of
// tests, so the slow files fell together and one part ran into the job's time limit.
//
// Every spec file under e2e/ goes into exactly one part, a new one too. e2e-times.json holds the
// seconds each file's tests took on the runner (their sum, from a run's log); it only balances the
// parts, so a file it does not know gets the middle time and nothing is left out. Refresh it from
// a run's log when the parts drift apart. Further arguments go to Playwright.
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
// Playwright's default testMatch.
const spec = /\.(spec|test)\.[cm]?[jt]sx?$/

export function specFiles(dir = join(root, 'e2e')) {
  return readdirSync(dir, { recursive: true })
    .map((file) => String(file).split(sep).join('/'))
    .filter((file) => spec.test(file) && !file.split('/').includes('node_modules'))
    .sort()
}

export function times() {
  return JSON.parse(readFileSync(new URL('e2e-times.json', import.meta.url), 'utf8'))
}

/** The longest file first, each into the part that is lightest so far. */
export function cut(files, seconds, count) {
  const known = Object.values(seconds).sort((a, b) => a - b)
  const middle = known[Math.floor(known.length / 2)] ?? 1
  const weight = (file) => seconds[file] ?? middle
  const parts = Array.from({ length: count }, () => ({ files: [], seconds: 0 }))
  for (const file of [...files].sort((a, b) => weight(b) - weight(a) || a.localeCompare(b))) {
    const part = parts.reduce((least, next) => (next.seconds < least.seconds ? next : least))
    part.files.push(file)
    part.seconds += weight(file)
  }
  return parts
}

/** Playwright reads a file argument as a pattern of the whole path. */
export function filter(file) {
  return `/e2e/${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`
}

function main([which = '', ...rest]) {
  const [index, count] = which.split('/').map(Number)
  if (!(Number.isInteger(index) && Number.isInteger(count) && index >= 1 && index <= count)) {
    console.error('usage: node tools/e2e-parts.mjs <part>/<parts> [playwright arguments]')
    return 2
  }
  const part = cut(specFiles(), times(), count)[index - 1]
  // Without a file argument Playwright would run the whole suite.
  if (part.files.length === 0) {
    console.error(`part ${which} holds no spec file`)
    return 2
  }
  console.log(`part ${which}: ${part.files.length} files: ${part.files.join(' ')}`)
  const cli = join(root, 'node_modules', '@playwright', 'test', 'cli.js')
  const run = spawnSync(
    process.execPath,
    [cli, 'test', '-c', 'e2e', ...rest, ...part.files.map(filter)],
    { cwd: root, stdio: 'inherit' },
  )
  return run.status ?? 1
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = main(process.argv.slice(2))
}
