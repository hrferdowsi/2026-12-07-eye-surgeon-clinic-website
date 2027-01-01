// (cr-11-T135) The pages of the switched-off states (architecture 3.11, out/public/_state/<code>/):
// every built page against the HTML limit of its type, the longest page of each state for the
// browser to measure, and the deployment's files and size against Cloudflare's limits.
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { ASSETSIGNORE } from './assetsignore.mjs'
import { TIMES, countedBytes, limitsFor } from './perf-budgets.mjs'

/** Workers static assets on the free plan, the smaller of the two
 *  (https://developers.cloudflare.com/workers/platform/limits/, read 2026-12-29). */
export const DEPLOY_LIMITS = { files: 20_000, fileBytes: 25 * 1024 * 1024 }

/** Where the state pages are copied to while they are measured: the Worker answers `/_state/`
 *  with 404 (cr-11-T110), and these are the same files at an address it serves. */
const COPY = '_perf-state'

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  )
}

/** The budget's page type, language and state of a built page's path ("/_state/ba/ar/about/"). */
export function pageOf(path) {
  const parts = path.split('/').filter(Boolean)
  const state = parts[0] === '_state' ? parts.splice(0, 2)[1] : null
  const lang = ['en', 'ar', 'tg'].includes(parts[0]) ? parts.shift() : 'fa'
  if (lang === 'fa' && parts[0] === 'fa') parts.shift()
  const first = parts[0]
  const type =
    first === undefined
      ? 'home'
      : ['about', 'office'].includes(first)
        ? 'about'
        : first === 'abroad' || first === 'booking'
          ? first
          : ['check', 'request', 'sign-in', 'sign-up'].includes(first)
            ? 'form'
            : 'content'
  return { type, lang, state, rest: parts.length === 0 ? '/' : `/${parts.join('/')}/` }
}

/** Every built page with its compressed HTML (inline CSS included) and the limit of its type. */
export function builtPages(publicDir) {
  return walk(publicDir)
    .filter((file) => file.endsWith(`${sep}index.html`))
    .map((file) => {
      const inner = relative(publicDir, file).split(sep).slice(0, -1).join('/')
      const path = inner === '' ? '/' : `/${inner}/`
      const page = pageOf(path)
      return {
        ...page,
        path,
        html: countedBytes('text/html', readFileSync(file)),
        limit: limitsFor(page.type, page.lang).html,
      }
    })
    .sort((a, b) => a.path.localeCompare(b.path))
}

// (cr-11-T180; solution architect, 2027-01-01, 1e) Movement alone is judged on every built public
// page, not only on the largest of each kind: 25 pages were over 0.1 while every measured one
// passed. Two widths, the fonts late, the stand-in at the one size the architect measured with.
export const MOVEMENT = { widths: [360, 412], height: 740, size: 105 }

/** A day of the staff list whose line under the date takes a second line with a doctor named
 *  (cr-11-sit5-mobile-2). Persian, signed in as staff. */
export const MOVEMENT_DAY = '/staff/day/2027-04-21/1/'

/** What is measured for movement: every built page in its normal state, and that day list. */
export function movementPages(pages, { day = true } = {}) {
  // The copies of the state pages that the other passes measure are not pages of the site.
  const normal = pages.filter((p) => p.state === null && !p.path.startsWith(`/${COPY}/`))
  return [
    ...normal.map(({ path, lang }) => ({ path, lang })),
    ...(day ? [{ path: MOVEMENT_DAY, lang: 'fa', who: 'staff' }] : []),
  ]
}

/** The failures of the measured loads, each naming its page; a page that did not answer as itself
 *  was not measured, and that fails too. */
export function movementFailures(loads, configuration, limit = TIMES.cls) {
  return loads.flatMap(({ path, width, cls, status, at }) => {
    const name = `movement (${configuration}): ${path} at ${width} px`
    if (status !== 200 || at !== path)
      return [`${name}: not measured, answers ${String(status)} at ${at}`]
    return cls > limit ? [`${name}: layout shift ${cls.toFixed(3)} over ${String(limit)}`] : []
  })
}

/** The page nearest its limit: "the longest", whatever the limit of its type. */
export const longest = (pages) =>
  pages.reduce((a, b) => (b.html / b.limit > a.html / a.limit ? b : a))

/** One page of each state of each language: the longest of that state. */
export function statePicks(pages) {
  const groups = new Map()
  for (const page of pages) {
    if (page.state === null) continue
    const key = `${page.lang} ${page.state}`
    groups.set(key, [...(groups.get(key) ?? []), page])
  }
  return [...groups.values()].map(longest)
}

/** The rows the browser measures. `copyStatePages` must have run before the Worker started. */
export const stateRows = (picks) =>
  picks.map((p) => ({
    type: p.type,
    name: `state-${p.state} ${p.rest}`,
    lang: p.lang,
    path: p.path.replace('/_state/', `/${COPY}/`),
    key: `state-${p.state} ${p.lang}`,
  }))

export function copyStatePages(publicDir) {
  const from = join(publicDir, '_state')
  if (existsSync(from)) cpSync(from, join(publicDir, COPY), { recursive: true })
  return () => rmSync(join(publicDir, COPY), { recursive: true, force: true })
}

/** What `wrangler deploy` uploads of the public directory: not what .assetsignore names. */
export function deployment(publicDir) {
  const ignored = ASSETSIGNORE.split('\n')
    .filter(Boolean)
    .map((pattern) => pattern.replace('*', ''))
  const sizes = walk(publicDir)
    .filter((f) => !f.endsWith('.assetsignore') && !ignored.some((end) => f.endsWith(end)))
    .map((f) => statSync(f).size)
  return {
    files: sizes.length,
    bytes: sizes.reduce((a, b) => a + b, 0),
    largest: Math.max(0, ...sizes),
  }
}

const kB = (bytes) => (bytes / 1000).toFixed(1)
const MB = (bytes) => (bytes / 1e6).toFixed(1)

/** Prints the pages of every state and the deployment beside `before` (tools/perf-main.json,
 *  "beforeStates"); returns what is over a limit. */
export function judgeBuilt(publicDir, { before, seconds }, log = console.log) {
  const pages = builtPages(publicDir)
  const picks = statePicks(pages)
  const failures = pages
    .filter((p) => p.html > p.limit)
    .map((p) => `${p.path}: HTML with CSS ${kB(p.html)} kB over ${kB(p.limit)}`)
  const sum = deployment(publicDir)
  const htmlBytes = walk(publicDir)
    .filter((f) => f.endsWith('.html'))
    .reduce((n, f) => n + statSync(f).size, 0)
  log(`Built pages: ${pages.length}, each against the HTML limit of its type. Longest per state:`)
  for (const p of picks) log(`  ${p.lang} ${p.state}: ${p.path} ${kB(p.html)} kB of ${kB(p.limit)}`)
  const top = longest(pages)
  log(`The longest of all: ${top.path}, ${kB(top.html)} kB of ${kB(top.limit)}.`)
  log('The deployment, now / before cr-11-T122 / limit:')
  const was = (value) => value ?? '-'
  log(`  built pages ${pages.length} / ${was(before?.pages)} / 750 (the plan's)`)
  log(`  files ${sum.files} / ${was(before?.files)} / ${DEPLOY_LIMITS.files}`)
  log(`  size ${MB(sum.bytes)} MB / ${before ? MB(before.bytes) : '-'} MB / none`)
  log(`  of it HTML ${MB(htmlBytes)} MB / ${before ? MB(before.htmlBytes) : '-'} MB`)
  log(`  largest file ${kB(sum.largest)} kB / - / ${kB(DEPLOY_LIMITS.fileBytes)}`)
  log(
    `  build time ${seconds.toFixed(1)} s on this machine / ${was(before?.seconds)} s on a quiet Mac / 120 (the plan's)`,
  )
  if (before) log(`  "before" is ${before.source}`)
  if (sum.files > DEPLOY_LIMITS.files)
    failures.push(`deployment: ${sum.files} files, over ${DEPLOY_LIMITS.files}`)
  if (sum.largest > DEPLOY_LIMITS.fileBytes)
    failures.push(`deployment: a file of ${kB(sum.largest)} kB, over 25 MiB`)
  return { failures, picks }
}
