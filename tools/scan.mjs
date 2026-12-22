#!/usr/bin/env node
// Repository scans (standards section 12). Usage: node tools/scan.mjs [root]
// Exits 1 and prints one line per finding. Part of `npm test`; the tech lead runs it in every review.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative, sep } from 'node:path'
import { parse } from 'yaml'

const root = process.argv[2] ?? process.cwd()
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'data',
  'test-results',
  'playwright-report',
  '.wrangler',
])
const TEXT = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.md',
  '.yaml',
  '.yml',
  '.css',
  '.html',
  '.txt',
  '.xml',
  '.sql',
  '.svg',
  '.ics',
  '',
])
const findings = []

function walk(dir) {
  const files = []
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) files.push(...walk(path))
    else if (TEXT.has(extname(name)) && name !== 'package-lock.json') files.push(path)
  }
  return files
}

const rel = (path) => relative(root, path).split(sep).join('/')
const isTest = (p) => /(^|\/)(test|e2e)\//.test(p) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(p)
const isCode = (p) => /\.(ts|tsx|js|mjs|cjs)$/.test(p)
const isSelf = (p) => p === 'tools/scan.mjs'
const report = (file, what) => findings.push(`${file}: ${what}`)

// Allowed origins: every URL in the configuration, the site's own, schema.org, SVG namespaces.
function allowedOrigins() {
  const origins = new Set([
    'https://schema.org',
    'http://www.w3.org',
    'https://www.w3.org',
    'http://www.sitemaps.org',
  ])
  const configPath = join(root, 'config', 'site.yaml')
  if (!existsSync(configPath)) return origins
  const walkValues = (node) => {
    if (typeof node === 'string' && /^https?:\/\//.test(node)) {
      try {
        origins.add(new URL(node).origin)
      } catch {
        /* not a URL after all */
      }
    } else if (node && typeof node === 'object') Object.values(node).forEach(walkValues)
  }
  walkValues(parse(readFileSync(configPath, 'utf8')))
  return origins
}

// Mobile numbers allowed: the fixture sets and the configuration's own numbers (standards section 8).
function configPhones() {
  const configPath = join(root, 'config', 'site.yaml')
  if (!existsSync(configPath)) return new Set()
  const text = readFileSync(configPath, 'utf8')
  return new Set([...text.matchAll(/\+98\d{10}/g)].map((m) => m[0]))
}

const digits = (s) =>
  s.replace(/[\u06F0-\u06F9\u0660-\u0669]/g, (c) => {
    const code = c.charCodeAt(0)
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660)
  })

const FOCUSED =
  /\b(?:it|test|describe|suite)\.(?:only|skip|todo)\b|\bx(?:it|describe)\(|\btest\.fixme\b/
const ARABIC_LETTERS = /[\u064A\u0643]/
// cr-2: Arabic text is written with \u064A and \u0643. R2 is about Persian text, so the check skips
// Arabic files (an `ar` directory, the `ar` dictionaries) and the Arabic values on other lines:
// a quoted value of an `ar` key anywhere on the line is removed before the letters are checked,
// and a line that starts with an `ar` key (YAML, unquoted or block values) is skipped. A Persian
// value beside an `ar` value on the same line (one-line JSON) is still checked.
const ARABIC_FILE = /(^|\/)ar\/|(^|\/)(forms-)?ar\.ts$/
const ARABIC_KEY_LINE = /^\s*(?:-\s+)?["']?ar["']?\s*:/
const ARABIC_VALUE = /(?<![\w-])["']?ar["']?\s*:\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g
const persianLetterFault = (file, text) =>
  !ARABIC_FILE.test(file) &&
  text
    .split('\n')
    .some(
      (line) => !ARABIC_KEY_LINE.test(line) && ARABIC_LETTERS.test(line.replace(ARABIC_VALUE, '')),
    )
const INLINE_ATTR = /<[a-zA-Z][^>]*?\s(?:style|on[a-z]+)\s*=/
const JSX_INLINE = /\sstyle=\{|\son[A-Z][a-zA-Z]*=\{/
const DANGEROUS = /dangerouslySetInnerHTML/
const CONSOLE_LOG = /\bconsole\.log\(/
// The two browser scripts that read the visitor's clock, and nothing else (a third one, the
// service worker included, is a finding): seen.js checks the stored language's expiry, site.js sets it.
const CLOCK_SCRIPTS = new Set(['web/src/scripts/seen.js', 'web/src/scripts/site.js'])
const CLOCK = /\bDate\.now\(\)|\bnew Date\(\s*\)/
const URLS = /\bhttps?:\/\/[^\s"'`<>)\]}]+/g
const SECRETS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/,
  /\bsk_live_[A-Za-z0-9]{10,}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  // The one allowed value is base64 of "local-only-not-a-secret" (.dev.vars.example, cr-7).
  /^\s*(?:CLIENT_HASH_KEY|STAFF_PASSWORD_KEY|[A-Z_]*SECRET|[A-Z_]*PASSWORD|[A-Z_]*API_KEY)\s*=\s*(?!bG9jYWwtb25seS1ub3QtYS1zZWNyZXQt)\S{8,}/m,
]
const MOBILE = /(?:\+98|0098|\b0)[\s-]?9(?:[\s-]?\d){9}(?!\d)/g
const FIXTURE_MOBILE = /^\+98912000\d{4}$/

const origins = allowedOrigins()
const phones = configPhones()
const files = walk(root).map((path) => ({ path, file: rel(path) }))

for (const { path, file } of files) {
  if (isSelf(file)) continue
  const text = readFileSync(path, 'utf8')
  const inWebSrc = file.startsWith('web/src/')
  const inBuilt = file.startsWith('out/')
  // backend/worker/src: the Cloudflare Worker (cr-7 cycle 2, standards 13f).
  const inSrc = /^(web|backend|shared|backend\/worker)\/src\//.test(file)

  if (isCode(file) && FOCUSED.test(text)) report(file, 'focused, skipped or todo test')
  // R2 reads the sources only (cr-2): built pages now carry Arabic on purpose (the language
  // switch, alternate names in the structured data), and every Persian string in them comes from
  // a source this scan has already read.
  if (!inBuilt && persianLetterFault(file, text))
    report(file, 'Arabic \u064A or \u06A9 (U+064A, U+0643) instead of the Persian letter (R2)')
  if (inBuilt && file.endsWith('.html') && INLINE_ATTR.test(text))
    report(file, 'inline style or event attribute')
  if (inWebSrc && /\.(tsx|html)$/.test(file) && (JSX_INLINE.test(text) || INLINE_ATTR.test(text)))
    report(file, 'inline style or event attribute')
  if (isCode(file) && DANGEROUS.test(text)) report(file, 'dangerouslySetInnerHTML')
  if (
    inSrc &&
    isCode(file) &&
    !isTest(file) &&
    !file.startsWith('backend/src/commands/') &&
    CONSOLE_LOG.test(text)
  )
    report(file, 'console.log outside commands and tests')
  // The browser scripts read the visitor's clock only for the stored language's expiry
  // (contracts/content-and-config.md, "What the browser keeps"; standards 6 and 12).
  if (
    inSrc &&
    isCode(file) &&
    !isTest(file) &&
    !file.endsWith('/clock.ts') &&
    !CLOCK_SCRIPTS.has(file) &&
    CLOCK.test(text)
  )
    report(file, 'reads the clock outside the clock module')
  if (inWebSrc || inBuilt) {
    for (const [url] of text.matchAll(URLS)) {
      let origin = url
      try {
        origin = new URL(url).origin
      } catch {
        /* report the raw text */
      }
      if (!origins.has(origin)) report(file, `URL of another origin: ${origin}`)
    }
  }
  if (SECRETS.some((re) => re.test(text)))
    report(file, 'something shaped like a secret or private key')
  for (const [raw] of digits(text).matchAll(MOBILE)) {
    const n = raw.replace(/[\s-]/g, '').replace(/^(?:0098|0)/, '+98')
    if (!FIXTURE_MOBILE.test(n) && !phones.has(n))
      report(file, `mobile number not in the fixtures or the configuration: ${raw.trim()}`)
  }
}

// The git index must not hold a database, a .env, node_modules or the uncropped photograph (D11).
if (existsSync(join(root, '.git'))) {
  const indexed = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
  for (const file of indexed) {
    if (/(^|\/)node_modules\//.test(file)) report(file, 'node_modules in the index')
    if (/(^|\/)\.env(\.|$)/.test(file) && !file.endsWith('.env.example'))
      report(file, '.env file in the index')
    if (/(^|\/)\.dev\.vars$/.test(file) || /(^|\/)(backend\/)?worker\/\.staff-key$/.test(file))
      report(file, 'local Worker secrets file in the index (cr-7)')
    if (/\.(db|db-wal|db-shm|sqlite|sqlite3)$/.test(file))
      report(file, 'database file in the index')
    if (/doctor-operating-theatre/.test(file))
      report(file, 'uncropped theatre photograph in the index (D11)')
  }
}

if (findings.length > 0) {
  process.stderr.write(`${findings.join('\n')}\n${findings.length} finding(s)\n`)
  process.exit(1)
}
process.stdout.write(`scan: ${files.length} files, no findings\n`)
