#!/usr/bin/env node
// Repository scans (standards sections 12 and 13h). Usage: node tools/scan.mjs [--built] [root]
// Exits 1 and prints one line per finding. Part of `npm test`; the tech lead runs it in every review.
// `--built` (run by `npm test` after the builds) requires out/public and out/preview, the built
// pages, and also checks that no allowance for a built page has gone stale.
// design/ and content/ beside product/ are outside the root and are not read.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative, sep } from 'node:path'
import ts from 'typescript'
import { parse } from 'yaml'

const args = process.argv.slice(2)
const builtRun = args.includes('--built')
const root = args.find((a) => !a.startsWith('--')) ?? process.cwd()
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
  '.jsonc',
  '.md',
  '.yaml',
  '.yml',
  '.css',
  '.html',
  '.txt',
  '.xml',
  '.sql',
  '.svg',
  '.toml',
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
// The scan and its allowance spell the refused words out.
const ALLOWANCE = 'tools/scan-allowance.yaml'
const isSelf = (p) => p === 'tools/scan.mjs' || p === ALLOWANCE
const report = (file, what) => findings.push(`${file}: ${what}`)

// Today's findings that a named task removes (tools/scan-allowance.yaml). One entry covers one
// finding in a source file, or one kind of finding in the built pages (`file: out/`). An entry
// that matches nothing is itself a finding, so the list cannot go stale.
const allowance = existsSync(join(root, ALLOWANCE))
  ? (parse(readFileSync(join(root, ALLOWANCE), 'utf8')) ?? [])
  : []
const used = new Set()
function allowed(rule, file, match) {
  const where = file.startsWith('out/') ? 'out/' : file
  const i = allowance.findIndex(
    (e, n) =>
      e.rule === rule &&
      e.file === where &&
      e.match === match &&
      (where === 'out/' || !used.has(n)),
  )
  if (i < 0) return false
  used.add(i)
  return true
}
/** A finding the allowance may cover. */
const listed = (rule, file, match, what) => {
  if (!allowed(rule, file, match)) report(file, `${what}: ${match}`)
}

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

// cr-8-T9 (standards 13g, Audit; architecture D37): `audit` and `entry_version` are append-only,
// and so is `act_reason`, the reason kept with an act's audit line (change request act-reason-audit).
// No SQL in the Worker may change or remove their rows. REPLACE INTO counts: it deletes the row.
const APPEND_ONLY_TABLES = ['audit', 'entry_version', 'act_reason']
const TABLE = `(?:${APPEND_ONLY_TABLES.join('|')})`
// A table's name in SQL, with an optional `main.` and optional quotes.
const NAMED = String.raw`(?:["'\`[]?main["'\`\]]?\s*\.\s*)?["'\`[]?${TABLE}`
const APPEND_ONLY = new RegExp(
  String.raw`\b(?:update(?:\s+or\s+[a-z]+)?|delete\s+from|replace\s+into)\s+${NAMED}\b`,
  'i',
)
// cr-8-sit1-pen-02: an upsert names the table after INSERT INTO and changes the row in its
// ON CONFLICT ... DO UPDATE clause. No other INSERT may stand between, so a plain insert into one
// of these tables is not joined with another table's upsert further down the file.
const APPEND_ONLY_UPSERT = new RegExp(
  String.raw`\binsert\s+(?:or\s+[a-z]+\s+)?into\s+${NAMED}\b(?:(?!\binsert\b)[\s\S])*?\bon\s+conflict\b(?:(?!\binsert\b)[\s\S])*?\bdo\s+update\b`,
  'i',
)
// A migration must not remove what makes them append-only: dropping or altering one of the tables,
// or dropping one of their triggers (named <table>_*).
const APPEND_ONLY_SCHEMA = new RegExp(
  String.raw`\b(?:(?:drop|alter)\s+table\s+(?:if\s+exists\s+)?${NAMED}\b|drop\s+trigger\s+(?:if\s+exists\s+)?${NAMED}(?![a-z0-9]))`,
  'i',
)

// cr-11 (D51): migration 0016 may replace the trigger that refuses every delete of an earlier
// version by one that refuses it unless the record was erased in full, and one statement in the
// Worker's erasure code may delete from `entry_version`. Nothing else is excepted.
const ERASURE_MIGRATION = 'backend/worker/migrations/0016_erasure.sql'
const ERASURE_CODE = 'backend/worker/src/db/erase.ts'
function withoutErasureException(file, text) {
  if (file === ERASURE_MIGRATION) {
    const replaced =
      /\bcreate\s+trigger\s+entry_version_no_delete\s+before\s+delete\s+on\s+entry_version\b(?:(?!\bbegin\b)[\s\S])*?\bwhen\b(?:(?!\bbegin\b)[\s\S])*?\bpatient_erasure\b/i
    return replaced.test(text)
      ? text.replace(/\bdrop\s+trigger\s+(?:if\s+exists\s+)?entry_version_no_delete\b/i, '')
      : text
  }
  if (file === ERASURE_CODE) return text.replace(/\bdelete\s+from\s+entry_version\b/i, '')
  return text
}

// R22a, cr-11: the one address of another origin a page may link to besides the configured ones.
const CALENDAR_LINK = 'https://calendar.google.com/calendar/render'

// cr-11-T11, codes (BA-94, architecture 3.10): a reference, a number or a one-time password is one
// run in the text. In the sources: two slices of one value joined by a separator, or a split
// into groups joined again. In the built pages: a separator inside an element that shows a code.
const GROUPED_SLICES =
  /\$\{(\w+(?:\.\w+)*)\.slice\(0, *(\d+)\)\}(?:\\u[0-9a-fA-F]{4}|&nbsp;|[\s\u00a0\u2009\u202f\u200c.\u00b7\u2013-])+\$\{\1\.slice\(\2\)\}/g
const GROUPED_MATCH =
  /\.match\(\/(?:\.|\\d|\[[^\]]*\])\{\d+(?:,\d*)?\}\/g\)[^\n]*?\.join\(\s*(['"`])[^'"`]+\1\s*\)/g
const CODE_ELEMENT = /<([a-z][a-z0-9]*)\b([^>]*)>/gi
const SEPARATED = /[\p{L}\p{N}](?:\s|&nbsp;|[\u200c.\u00b7\u2013-])+[\p{L}\p{N}]/u
const isCodeElement = (attrs) =>
  /\sdata-otp(?=[\s=]|$)/.test(attrs) ||
  (/\sclass="([^"]*)"/.exec(attrs)?.[1].split(/\s+/) ?? []).some((c) => c === 'ref' || c === 'code')
function separatedCodes(html) {
  const found = []
  for (const m of html.matchAll(CODE_ELEMENT)) {
    const [whole, tag, attrs] = m
    const copy = /\sdata-copy="([^"]*)"/.exec(attrs)?.[1]
    if (copy !== undefined && SEPARATED.test(copy)) found.push('data-copy')
    if (!isCodeElement(attrs)) continue
    const from = m.index + whole.length
    const inner = html.slice(from, html.indexOf(`</${tag}>`, from)).replace(/<[^>]*>/g, '')
    if (SEPARATED.test(inner.trim()))
      found.push(/\sdata-otp(?=[\s=]|$)/.test(attrs) ? 'data-otp' : 'code element')
  }
  return found
}

// cr-11-T11, retired names: MK-54 (sign-in) and MK-57 (no "dashboard" or "portal" on a screen).
const RETIRED_NAMES = [
  /ورود بیماران/u,
  /patient sign-in/i,
  /دخول المرضى/u,
  /Воридшавии беморон/iu,
  /(?<![\p{L}])dashboard(?![\p{L}])/iu,
  /(?<![\p{L}])portal(?![\p{L}])/iu,
  /داشبورد/u,
  /پرتال/u,
  /(?<![\p{L}])پنل(?![\p{L}])/u,
]
// A dictionary's addresses and identifiers are not words on a screen.
const NOT_SHOWN = /^(?:\/\S*|[a-z0-9_.:-]+)$/

// cr-11-T11, one word for the place (brand.md, section 2; MK-68): the same list as the job's
// content/check-content.py. The Dushanbe hospital's configured name is excepted, and so is the
// machine type `MedicalClinic` ("@type" is not read).
const PLACE_WORDS = new RegExp(
  'کلینیک|درمانگاه|دفتر (?:دکتر|پزشک)|كلينك|كلينيك|مستوصف|مجمع طبي|مكتب (?:الدكتور|الطبيب)' +
    String.raw`|\b(?:poly)?clinics?\b|\bmedical cent(?:re|er)\b|\bconsulting rooms?\b|\b(?:his|the doctor's) (?:practice|surgery)\b` +
    '|клиник|дармонгоҳ|матаб',
  'giu',
)
function hospitalNames() {
  const path = join(root, 'config', 'site.yaml')
  if (!existsSync(path)) return []
  return Object.values(parse(readFileSync(path, 'utf8'))?.dushanbe?.place?.value ?? {})
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, e) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? whole
    return String.fromCodePoint(Number(e[1].toLowerCase() === 'x' ? `0${e.slice(1)}` : e.slice(1)))
  })

/** The words of a built page a person or a search engine reads: text, title, descriptions,
 *  alternative texts and labels, and the strings of the structured data. */
function pageWords(html) {
  const words = []
  const structured = (node) => {
    if (typeof node === 'string') words.push(node)
    else if (node && typeof node === 'object')
      for (const [key, value] of Object.entries(node)) if (key !== '@type') structured(value)
  }
  for (const [, json] of html.matchAll(
    /<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g,
  )) {
    try {
      structured(JSON.parse(json))
    } catch {
      words.push(json)
    }
  }
  const body = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>/g, ' ')
  for (const [, value] of body.matchAll(
    /\s(?:alt|title|content|placeholder|aria-label)="([^"]*)"/g,
  ))
    words.push(value)
  words.push(body.replace(/<[^>]+>/g, ' '))
  return words.map((w) => decode(w).replace(/\s+/g, ' ').trim()).filter(Boolean)
}

// cr-11-T11, right to left (standards 13h): the styles use logical properties. Every physical
// left or right in web/src/styles stands in the allowance, one entry for each.
const PHYSICAL_PROPERTY =
  /^(?:(?:scroll-)?(?:margin|padding)-(?:left|right)|border-(?:left|right)(?:-[a-z]+)?|border-(?:top|bottom)-(?:left|right)-radius|left|right)$/
const FOUR_SIDES = /^(?:(?:scroll-)?(?:margin|padding)|inset|border-(?:width|style|color))$/
const sides = (value) =>
  value.replace(/\s*!important$/, '').match(/(?:[^\s()]|\([^()]*(?:\([^()]*\))?[^()]*\))+/g) ?? []
function isPhysical(property, value) {
  if (PHYSICAL_PROPERTY.test(property)) return true
  if (property.startsWith('--')) return false
  if (/(?<![\w-])(?:left|right)(?![\w-])/.test(value.replace(/(['"]).*?\1|url\([^)]*\)/g, '')))
    return true
  const parts = sides(value)
  if (FOUR_SIDES.test(property)) return parts.length === 4 && parts[1] !== parts[3]
  // Corners in the order top left, top right, bottom right, bottom left: mirrored corners differ.
  if (property === 'border-radius' && !value.includes('/')) {
    const [a, b = a, c = a, d = b] = parts
    return a !== b || c !== d
  }
  return false
}
/** Each physical declaration as "selector { property: value }", at-rules included. */
function physicalCss(css) {
  const out = []
  const stack = []
  const tidy = (s) => s.replace(/\s+/g, ' ').trim()
  let piece = ''
  const declaration = () => {
    const colon = piece.indexOf(':')
    const property = tidy(piece.slice(0, colon)).toLowerCase()
    const value = tidy(piece.slice(colon + 1))
    if (colon > 0 && isPhysical(property, value))
      out.push(`${stack.join(' ')} { ${property}: ${value} }`)
    piece = ''
  }
  for (const c of css.replace(/\/\*[\s\S]*?\*\//g, ' ')) {
    if (c === '{') {
      stack.push(tidy(piece))
      piece = ''
    } else if (c === '}') {
      declaration()
      stack.pop()
    } else if (c === ';') declaration()
    else piece += c
  }
  return out
}

// cr-8-T9 (MK-35; content/messages.md, "Refused in the portal and staff screens too"): list A and
// the English list of the marketing plan, section 3, in the portal's and staff screens' words.
// "first" and "only" are refused as claims only, which a word match cannot tell from "only you";
// they are left to the reader.
const REFUSED_FA = [
  'بهترین',
  'برترین',
  'مجهزترین',
  'ماهرترین',
  'باتجربه\u200cترین',
  'معروف\u200cترین',
  'بی\u200cنظیر',
  'بی\u200cرقیب',
  'گارانتی',
  'صددرصد',
  'معجزه',
  'رایگان',
  'تخفیف',
  'اقساط',
  'قسطی',
  'جایزه',
  'هدیه',
  'قرعه\u200cکشی',
  'وام',
  'کلینیک',
]
const REFUSED_EN = [
  'best',
  'top',
  'leading',
  'foremost',
  'renowned',
  'world[- ]class',
  'unrivalled',
  'permanent',
  'cure[sd]?',
  '100\\s?%',
  'success rate',
  'free',
  'discount(?:s|ed)?',
  'instal?lments?',
  'offers?',
  'clinics?',
  'cent(?:re|er)s?',
  'cosmetic surgeon',
  'aesthetics?',
  'guarantee[sd]?',
  'risk[- ]free',
  'painless',
]
// A Persian word may carry a suffix after a half-space or a final ی, but is not part of a longer
// word (وام is not found in دوام).
const REFUSED = [
  ...REFUSED_FA.map(
    (word) => new RegExp(`(?<![\\p{L}\\p{M}])${word}(?:ی|ها)?(?![\\p{L}\\p{M}])`, 'u'),
  ),
  ...REFUSED_EN.map((word) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${word})(?![\\p{L}\\p{N}])`, 'iu')),
]
// The dictionaries of the public pages, where "Next free time" is right: only their portal and
// staff keys are checked. Any other file under web/src/i18n/ (staff.ts, a portal dictionary) is
// checked whole, so a new one is covered without an edit here.
const PUBLIC_DICTIONARY =
  /^web\/src\/i18n\/(?:(?:forms-)?(?:fa|en)|forms-types|index|langs|places|reading|types)\.ts$/
const OTHER_LANGUAGE_DICTIONARY = /^web\/src\/i18n\/(?:forms-)?(?:ar|tg)\.ts$/
const PORTAL_KEY = /^(?:portal|staff|account|admin)/i

/** The words a dictionary shows (its string values, template parts included; no key, type, import
 *  or comment), only those under a portal or staff name when `portalOnly`. */
function dictionaryStrings(file, text, portalOnly) {
  const out = []
  const visit = (node, inPortal) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isTypeNode(node)) return
    const name = (ts.isPropertyAssignment(node) || ts.isVariableDeclaration(node)) && node.name.text
    const inside = inPortal || (typeof name === 'string' && PORTAL_KEY.test(name))
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
      const isKey = node.parent && node.parent.name === node
      if (!isKey && inside) out.push(node.text)
    }
    ts.forEachChild(node, (child) => visit(child, inside))
  }
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true), !portalOnly)
  return out
}

// cr-11-T134 (D56): the Worker's own cache stays off; a `[cache]` section would turn it on.
const WRANGLER_FILE = /(^|\/)wrangler[\w.-]*\.(toml|jsonc?)$/
const CACHE_SETTING =
  /^\s*(?:\[\[?\s*)?(?:env\.[\w-]+\.)?["']?cache["']?\s*[\].=]|["']cache["']\s*:/m
const withoutTomlComments = (text) =>
  text.replace(/^((?:[^#"'\n]|"(?:[^"\\\n]|\\.)*"|'[^'\n]*')*)#.*$/gm, '$1')

// cr-11-T134: words and names that are gone (cr-11-60, cr-11-78, cr-11-80, Q18). Tests may name
// them to assert that they are refused, so tests are not read.
const RETIRED_WORDS = [
  /forget\s+this\s+number/i,
  /persian_if_listed/,
  /last_visit/,
  /(?<!\$)\{since\}/,
]
// cr-11-T151 (BA-159): `abroad.form_on` is retired; whether the form shows is the staff's list
// (R26b). A line comment may still record that the key is gone.
const RETIRED_KEY = /form_on/
const withoutLineComments = (text) => text.replace(/^\s*\/\/.*$/gm, '')

// cr-11-T134: the cookies contract 1.27.3 holds (openapi.yaml), written here because the contract
// is not in this repository. In production each name has the `__Host-` prefix, elsewhere none (P5,
// Q6). A new cookie is added here only with its rule in the contract.
const COOKIES = new Map([
  ['session', 'P5'],
  ['visit', 'Q6'],
  ['number', 'Q6'],
  ['prefs', 'Q19'], // also read for `/` by Q18
])
// P5 names `staff` as the cr-7 cookie that is no longer read. Only the frozen Node server (D54)
// still sets it, so it is known there and nowhere else.
const FROZEN_COOKIES = new Map([['staff', 'P5']])
const FROZEN_SERVER = /^backend\/src\//
const HOST_COOKIE = /__(?:Host|Secure)-[A-Za-z0-9_-]+/g
// A name without the prefix, in code: the other side of `production ? '__Host-x' : 'x'`, a
// Set-Cookie string, `document.cookie`, a call or a constant that has "cookie" in its name, and
// `cookies.x`.
const COOKIE_USES = [
  /['"`]__Host-[\w-]+['"`]\s*:\s*['"`]([\w-]+)['"`]/g,
  /['"`]([A-Za-z_][\w-]*)=[^'"`\n]*;\s*(?:Path|Max-Age|Expires|Domain|HttpOnly|Secure|SameSite)\b/gi,
  /\bdocument\.cookie\s*\+?=\s*['"`]([\w-]+)=/g,
  /\b\w*cookie\w*\(\s*(?:[\w.]+\s*,\s*)*['"`]([\w-]+)['"`]/gi,
  /\b\w*cookie\w*\s*=\s*['"`]([\w-]+)['"`]/gi,
  /\bcookies(?:\.|\[\s*['"`])([A-Za-z_][\w-]*)(?!\w|\s*\()/g,
]
const COOKIE_ATTRIBUTES = /^(?:path|max-age|expires|domain|httponly|secure|samesite)$/i
function unknownCookies(file, text) {
  const known = (name) =>
    COOKIES.has(name) || (FROZEN_SERVER.test(file) && FROZEN_COOKIES.has(name))
  const found = new Set()
  for (const [name] of text.matchAll(HOST_COOKIE))
    if (!(name.startsWith('__Host-') && known(name.slice('__Host-'.length)))) found.add(name)
  if (isCode(file))
    for (const re of COOKIE_USES)
      for (const [, name] of text.matchAll(re))
        if (!name.startsWith('__') && !COOKIE_ATTRIBUTES.test(name) && !known(name)) found.add(name)
  return found
}

const origins = allowedOrigins()
const hospital = hospitalNames()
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
      if (url.startsWith(`${CALENDAR_LINK}?`) || url === CALENDAR_LINK) continue
      let origin = url
      try {
        origin = new URL(url).origin
      } catch {
        /* report the raw text */
      }
      if (!origins.has(origin)) report(file, `URL of another origin: ${origin}`)
    }
  }
  if (
    WRANGLER_FILE.test(file) &&
    CACHE_SETTING.test(file.endsWith('.toml') ? withoutTomlComments(text) : text)
  )
    report(file, 'a cache section in the Worker configuration (D56)')
  if (!isTest(file)) {
    for (const re of RETIRED_WORDS) {
      const found = re.exec(text)?.[0]
      if (found) listed('retired-word', file, found, 'a retired word (cr-11)')
    }
    const key = RETIRED_KEY.exec(isCode(file) ? withoutLineComments(text) : text)?.[0]
    if (key) listed('retired-word', file, key, 'a retired configuration key (cr-11-T151)')
    for (const name of unknownCookies(file, text))
      listed('cookie-name', file, name, 'a cookie name the contract does not hold')
  }
  const guarded = withoutErasureException(file, text)
  if (
    file.startsWith('backend/worker/src/') &&
    (APPEND_ONLY.test(guarded) || APPEND_ONLY_UPSERT.test(guarded))
  )
    report(file, `UPDATE or DELETE of an append-only table, ${APPEND_ONLY_TABLES.join(', ')} (D37)`)
  if (file.startsWith('backend/worker/migrations/') && APPEND_ONLY_SCHEMA.test(guarded))
    report(
      file,
      `DROP or ALTER of an append-only table, ${APPEND_ONLY_TABLES.join(', ')}, or a trigger (D37)`,
    )
  // What a page is rendered from; the Worker renders through web/.
  if (/^(web|shared)\/src\//.test(file) && isCode(file) && !isTest(file))
    for (const re of [GROUPED_SLICES, GROUPED_MATCH])
      for (const [code] of text.matchAll(re))
        listed('code-separator', file, code, 'a separator put into a code')
  if (inBuilt && file.endsWith('.html')) {
    for (const what of new Set(separatedCodes(text)))
      listed('code-separator', file, what, 'a separator inside a code')
    const words = pageWords(text)
    for (const re of RETIRED_NAMES) {
      const found = words.map((w) => re.exec(w)?.[0]).find(Boolean)
      if (found) listed('retired-name', file, found, 'a retired name (MK-54, MK-57)')
    }
    const places = words.flatMap(
      (w) => hospital.reduce((rest, name) => rest.replaceAll(name, ''), w).match(PLACE_WORDS) ?? [],
    )
    for (const word of new Set(places.map((w) => w.toLowerCase())))
      listed('place-word', file, word, 'a second word for the office (MK-68)')
  }
  if (file.startsWith('web/src/i18n/') && file.endsWith('.ts')) {
    const shown = dictionaryStrings(file, text, false).filter((s) => !NOT_SHOWN.test(s))
    for (const re of RETIRED_NAMES) {
      const found = shown.map((s) => re.exec(s)?.[0]).find(Boolean)
      if (found) listed('retired-name', file, found, 'a retired name (MK-54, MK-57)')
    }
  }
  if (file.startsWith('web/src/styles/') && file.endsWith('.css'))
    for (const rule of physicalCss(text))
      listed('physical-css', file, rule, 'physical left or right; use a logical property')
  if (
    file.startsWith('web/src/i18n/') &&
    file.endsWith('.ts') &&
    !OTHER_LANGUAGE_DICTIONARY.test(file)
  ) {
    const strings = dictionaryStrings(file, text, PUBLIC_DICTIONARY.test(file))
    for (const re of REFUSED) {
      const found = strings.map((s) => re.exec(s)?.[0]).find(Boolean)
      if (found) report(file, `refused word in a portal or staff string (MK-35): ${found}`)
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

if (builtRun)
  for (const dir of ['out/public', 'out/preview'])
    if (!existsSync(join(root, dir))) report(dir, 'not built; run the builds before --built')
allowance.forEach((e, n) => {
  if (!used.has(n) && (e.file !== 'out/' || builtRun))
    report(
      ALLOWANCE,
      `an entry that matches nothing; remove it (${e.task}: ${e.rule}, ${e.file}, ${e.match})`,
    )
})

if (findings.length > 0) {
  process.stderr.write(`${findings.join('\n')}\n${findings.length} finding(s)\n`)
  process.exit(1)
}
process.stdout.write(`scan: ${files.length} files, no findings\n`)
