// The release check and the to-confirm list (R5, R14; task T4). Both read the configuration as
// entries (value, class, confirmed, sample, source), not as the resolved SiteConfig.
import { readFileSync } from 'node:fs'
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

/** config/TO-CONFIRM.md, generated from the configuration (R5, M5). */
export function toConfirmMarkdown(tree: unknown): string {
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
