// The release check and the to-confirm list (R5, R14; task T4). Both read the configuration as
// entries (value, class, confirmed, sample, source), not as the resolved SiteConfig.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { parse } from 'yaml'
import { parseConfig, PLACEHOLDER } from './config.js'

export interface ConfigEntry {
  /** Dotted key, e.g. "office.phone". */
  key: string
  value: unknown
  class: 1 | 2 | 3
  confirmed: boolean
  sample: boolean
  source: string
}

/** The coordinates the office map drawing was made for (config/map-drawing.yaml; R14). */
export interface MapDrawing {
  lat: number
  lng: number
}

/** A site address on a reserved example domain is the stand-in of R18. */
const SAMPLE_HOST = /(^|\.)(example|test|invalid|localhost)$/

function isEntry(node: unknown): node is Record<string, unknown> {
  return typeof node === 'object' && node !== null && 'class' in node && 'value' in node
}

/** Every entry of a parsed configuration tree, in file order. */
export function entriesOf(tree: unknown, prefix = ''): ConfigEntry[] {
  if (typeof tree !== 'object' || tree === null) return []
  if (isEntry(tree)) {
    return [
      {
        key: prefix,
        value: tree.value,
        class: tree.class as 1 | 2 | 3,
        confirmed: tree.confirmed === true,
        sample: tree.sample === true,
        source: typeof tree.source === 'string' ? tree.source : '',
      },
    ]
  }
  return Object.entries(tree).flatMap(([k, v]) => entriesOf(v, prefix ? `${prefix}.${k}` : k))
}

/** One line per reason the configuration may not be published. Empty means it may. */
export function releaseProblems(tree: unknown, drawing: MapDrawing | null): string[] {
  const config = parseConfig(tree, 'config/site.yaml')
  const problems: string[] = []
  for (const e of entriesOf(tree)) {
    if (e.sample) problems.push(`${e.key}: marked sample`)
    if (JSON.stringify(e.value).includes(PLACEHOLDER))
      problems.push(`${e.key}: contains the placeholder ${PLACEHOLDER}`)
    if (e.class !== 3 && !e.confirmed)
      problems.push(`${e.key}: class ${String(e.class)} value not confirmed`)
  }
  if (!config.photos.dushanbe.consent_confirmed) {
    problems.push(
      `photos.dushanbe.consent_confirmed: the patient's consent to ${config.photos.dushanbe.file} is not confirmed; the photo is shown nowhere until it is (R15c, scope constraint 2)`,
    )
  }
  if (SAMPLE_HOST.test(new URL(config.site.url).hostname)) {
    problems.push(`site.url: ${config.site.url} is the sample address`)
  }
  const c = config.office.coordinates
  if (drawing === null) problems.push('config/map-drawing.yaml: missing')
  else if (drawing.lat !== c.lat || drawing.lng !== c.lng) {
    problems.push(
      `office.coordinates: the map drawing was made for ${String(drawing.lat)},${String(drawing.lng)}, not ${String(c.lat)},${String(c.lng)}`,
    )
  }
  return problems
}

/** Items of business-plan.md section 9 that no configuration value carries, and where they live. */
export const ITEMS_OUTSIDE_CONFIG: Record<number, string> = {
  15: 'New patients a week and how they book now: the baseline for O2; not on the site.',
  17: 'Who is named as author or reviewer of the medical texts: `author` and `reviewer` in each topic and article file; none is set.',
  19: 'A lawyer or the Council reading the privacy notice and consent wording: `content/*/pages/privacy.md`.',
  21: 'What a patient brings and what happens at a first visit: `content/*/articles/office-visit.md` and `content/*/pages/questions.md`.',
}

export const SECTION_9_ITEMS = 21

/** The section 9 item numbers an entry's source names ("section 9 item 4", "items 4 and 5"). */
export function itemsOf(source: string): number[] {
  const found: number[] = []
  for (const m of source.matchAll(/section 9 items? ([\d ,and]+)/g)) {
    for (const n of (m[1] ?? '').match(/\d+/g) ?? []) found.push(Number(n))
  }
  return found
}

function show(value: unknown): string {
  if (value === null) return 'unset'
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return `\`${text.replace(/`/g, "'")}\``
}

// ---------- The review gate for machine-written translations (R48, MK-9, BA-16; D17) ----------

/** The languages whose text is machine-written and must be reviewed before release. */
export const REVIEWED_LANGS = ['ar', 'tg'] as const
export type ReviewedLang = (typeof REVIEWED_LANGS)[number]

/** One unit of reviewed text and the SHA-256 (hex) of its text as it is now. */
export interface TranslationUnit {
  unit: string
  sha256: string
}

/** One record of config/translations-reviewed.yaml. */
export interface ReviewRecord {
  unit: string
  reviewer: string
  date: string
  sha256: string
}

const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex')

function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((d) => d.isFile() && !d.name.startsWith('.'))
    .map((d) => join(d.parentPath, d.name))
}

/** Every value of one language in a configuration tree, as key path to text: the entry's key,
 *  then the path inside its value (e.g. "doctor.posts.0"). Sorted by key path. */
export function configTextOf(tree: unknown, lang: ReviewedLang): Record<string, string> {
  const found: Record<string, string> = {}
  const walk = (node: unknown, path: string): void => {
    if (typeof node !== 'object' || node === null) return
    const value = (node as Record<string, unknown>)[lang]
    if (typeof value === 'string') found[path] = value
    for (const [k, v] of Object.entries(node)) if (k !== lang) walk(v, `${path}.${k}`)
  }
  for (const e of entriesOf(tree)) walk(e.value, e.key)
  return Object.fromEntries(Object.entries(found).sort(([a], [b]) => (a < b ? -1 : 1)))
}

/** The units of the review gate (contracts/content-and-config.md, cr-2, Review gate): each file
 *  under content/ar and content/tg; `dictionary:ar` and `dictionary:tg` (web/src/i18n/<lang>.ts
 *  then forms-<lang>.ts; missing files count as empty, so the unit exists before the files do);
 *  `config:ar` and `config:tg`. `root` is the product root. */
export function translationUnits(root: string, tree: unknown): TranslationUnit[] {
  const units: TranslationUnit[] = []
  for (const lang of REVIEWED_LANGS) {
    for (const file of filesUnder(join(root, 'content', lang)).sort()) {
      units.push({
        unit: relative(root, file).split('\\').join('/'),
        sha256: sha256(readFileSync(file)),
      })
    }
  }
  for (const lang of REVIEWED_LANGS) {
    const parts = [`${lang}.ts`, `forms-${lang}.ts`].map((name) => {
      const file = join(root, 'web', 'src', 'i18n', name)
      return existsSync(file) ? readFileSync(file) : Buffer.alloc(0)
    })
    units.push({ unit: `dictionary:${lang}`, sha256: sha256(Buffer.concat(parts)) })
  }
  for (const lang of REVIEWED_LANGS) {
    units.push({ unit: `config:${lang}`, sha256: sha256(JSON.stringify(configTextOf(tree, lang))) })
  }
  return units
}

// ---------- Statements on Persian and English pages the doctor has not confirmed (cr-11-T32) ----------

/** The pages whose statements wait for the doctor, and their items in the job's content/to-confirm.md. */
export const PAGES_TO_CONFIRM: Record<string, string> = {
  'content/en/topics/eyelids/turned-lids.md': 'item 100',
  'content/fa/topics/eyelids/turned-lids.md': 'item 100',
  'content/en/topics/eyelids/lid-lumps.md': 'item 101',
  'content/fa/topics/eyelids/lid-lumps.md': 'item 101',
  'content/en/pages/other-cities.md': 'item 102',
  'content/fa/pages/other-cities.md': 'item 102',
  'content/en/pages/abroad.md': 'item 113',
}

/** Those pages as units, confirmed by the same kind of record in the same file. A listed page that
 *  does not exist is an error, so a renamed page cannot leave the check unseen. */
export function statementUnits(root: string): TranslationUnit[] {
  return Object.keys(PAGES_TO_CONFIRM)
    .sort()
    .map((unit) => ({ unit, sha256: sha256(readFileSync(join(root, unit))) }))
}

/** One line per page the doctor has not confirmed as it is now. */
export function statementProblems(units: TranslationUnit[], records: ReviewRecord[]): string[] {
  return unreviewed(units, records).map(
    (u) =>
      `${u.unit}: statements not confirmed by the doctor (content/to-confirm.md ${PAGES_TO_CONFIRM[u.unit] ?? ''}; current sha256 ${u.sha256})`,
  )
}

/** Reads config/translations-reviewed.yaml; a missing or empty file has no records. */
export function readReviews(path: string): ReviewRecord[] {
  if (!existsSync(path)) return []
  const tree = readYaml(path)
  if (tree === null || tree === undefined) return []
  if (!Array.isArray(tree)) throw new Error(`${path}: expected a list of records`)
  const str = (v: unknown): string => (typeof v === 'string' ? v : '')
  return tree.map((r: Record<string, unknown>) => ({
    unit: str(r.unit),
    reviewer: str(r.reviewer),
    date: str(r.date),
    sha256: str(r.sha256),
  }))
}

/** The units not yet reviewed as they are now: no record, a blank reviewer or date, or a hash
 *  that differs from the current text. */
export function unreviewed(units: TranslationUnit[], records: ReviewRecord[]): TranslationUnit[] {
  return units.filter((u) => {
    const r = records.find((x) => x.unit === u.unit)
    return (
      !r ||
      r.reviewer.trim() === '' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(r.date.trim()) ||
      r.sha256.trim().toLowerCase() !== u.sha256
    )
  })
}

/** One line per unreviewed unit, for the release check, with the current hash beside it. */
export function translationProblems(units: TranslationUnit[], records: ReviewRecord[]): string[] {
  return unreviewed(units, records).map(
    (u) =>
      `${u.unit}: Arabic or Tajik text not reviewed by the doctor or a native speaker (current sha256 ${u.sha256})`,
  )
}

/** config/TO-CONFIRM.md, generated from the configuration (R5, M5) and, from cr-2, the units of
 *  the translation review gate not yet reviewed (R48). */
export function toConfirmMarkdown(
  tree: unknown,
  notReviewed: TranslationUnit[] = [],
  notConfirmed: TranslationUnit[] = [],
): string {
  const entries = entriesOf(tree)
  const row = (e: ConfigEntry) =>
    `| \`${e.key}\` | ${show(e.value).replace(/\|/g, '\\|')} | ${e.source.replace(/\|/g, '\\|')} |`
  const table = (title: string, note: string, list: ConfigEntry[]) => [
    `## ${title}`,
    '',
    note,
    '',
    '| Key | Value now | Source |',
    '|---|---|---|',
    ...(list.length ? list.map(row) : ['| none | | |']),
    '',
  ]
  const items = Array.from({ length: SECTION_9_ITEMS }, (_, i) => i + 1).map((n) => {
    const keys = entries.filter((e) => itemsOf(e.source).includes(n)).map((e) => `\`${e.key}\``)
    const where = keys.length ? keys.join(', ') : (ITEMS_OUTSIDE_CONFIG[n] ?? 'not covered')
    return `| ${String(n)} | ${where} |`
  })
  return [
    '# To confirm with the doctor',
    '',
    'Generated from `config/site.yaml` by `npm run to-confirm`; do not edit by hand. A test fails when',
    'this file is out of date. `npm run release-check` refuses to pass until every sample value is',
    'replaced and every class 1 and class 2 value is marked `confirmed: true` (R5).',
    '',
    ...table(
      'Sample values',
      'Stand-ins that must be replaced before the site is published.',
      entries.filter((e) => e.sample),
    ),
    ...table(
      'Not yet confirmed (class 1 and class 2)',
      'Shown on the site now; each needs the doctor to confirm it.',
      entries.filter((e) => e.class !== 3 && !e.confirmed),
    ),
    ...table(
      'Unset (class 3)',
      'Shown nowhere until the doctor supplies them.',
      entries.filter((e) => e.class === 3 && e.value === null),
    ),
    '## Translations not yet reviewed',
    '',
    'Arabic and Tajik text written by the team. Each unit needs the doctor or a native speaker to',
    'read it and a record in `config/translations-reviewed.yaml` with the hash the release check',
    'prints (R48).',
    '',
    '| Unit | Reviewer | Date |',
    '|---|---|---|',
    ...(notReviewed.length ? notReviewed.map((u) => `| \`${u.unit}\` | | |`) : ['| none | | |']),
    '',
    '## Pages whose statements are not yet confirmed',
    '',
    'Persian and English pages with statements the doctor has not confirmed. Each needs a record in',
    '`config/translations-reviewed.yaml` too, with the hash the release check prints (cr-11-T32).',
    '',
    '| Page | content/to-confirm.md |',
    '|---|---|',
    ...(notConfirmed.length
      ? notConfirmed.map((u) => `| \`${u.unit}\` | ${PAGES_TO_CONFIRM[u.unit] ?? ''} |`)
      : ['| none | |']),
    '',
    '## Every item of business-plan.md section 9',
    '',
    '| Item | Where it is held |',
    '|---|---|',
    ...items,
  ]
    .join('\n')
    .trimEnd()
    .concat('\n')
}

export function readYaml(path: string): unknown {
  return parse(readFileSync(path, 'utf8'))
}

export function readMapDrawing(path: string): MapDrawing | null {
  let tree: unknown
  try {
    tree = readYaml(path)
  } catch {
    return null
  }
  const drawn = (tree as { drawn_for?: { lat?: unknown; lng?: unknown } } | null)?.drawn_for
  return typeof drawn?.lat === 'number' && typeof drawn.lng === 'number'
    ? { lat: drawn.lat, lng: drawn.lng }
    : null
}
