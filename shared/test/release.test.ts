import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  configTextOf,
  entriesOf,
  readMapDrawing,
  readReviews,
  readYaml,
  releaseProblems,
  SECTION_9_ITEMS,
  statementProblems,
  statementUnits,
  toConfirmMarkdown,
  translationProblems,
  translationUnits,
  unreviewed,
  type ReviewRecord,
} from '../src/release.js'
import { PRODUCT_ROOT, SAMPLE_CONFIG_PATH } from '../src/fixtures/index.js'

const tree = readYaml(SAMPLE_CONFIG_PATH)
const drawn = { lat: 35.76342180918459, lng: 51.444962346314256 }

/** The entry node at a dotted key path ("office.optometrist.line"). */
function nodeAt(tree: unknown, key: string): Record<string, unknown> {
  let node: unknown = tree
  for (const part of key.split('.')) node = (node as Record<string, unknown>)[part]
  return node as Record<string, unknown>
}

/** A copy of the repository's configuration with every entry confirmed, nothing sample, and the
 *  patient's consent to the Dushanbe photo marked (cr-4). */
function confirmed(): Record<string, unknown> {
  const copy = structuredClone(tree) as Record<string, unknown>
  for (const e of entriesOf(copy)) {
    const node = nodeAt(copy, e.key)
    node.confirmed = true
    node.sample = false
  }
  nodeAt(copy, 'site.url').value = 'https://dr-ferdousi.ir'
  nodeAt(copy, 'links.linkedin').value = 'https://www.linkedin.com/in/dr-ferdousi'
  nodeAt(copy, 'photos.dushanbe.consent_confirmed').value = true
  return copy
}

describe('release check (R5, R14)', () => {
  it('R5: fails on the repository configuration and names every offending key', () => {
    const problems = releaseProblems(
      tree,
      readMapDrawing(join(PRODUCT_ROOT, 'config', 'map-drawing.yaml')),
    )
    expect(problems).toContain('doctor.name: class 1 value not confirmed')
    expect(problems).toContain('doctor.posts: class 2 value not confirmed')
    expect(problems).toContain('links.linkedin: marked sample')
    expect(problems).toContain('links.linkedin: contains the placeholder REPLACE-ME')
    for (const done of [
      'site.url',
      'doctor.role',
      'office.address',
      'office.phone',
      'hours.closes',
    ]) {
      expect(problems.some((p) => p.startsWith(`${done}:`))).toBe(false)
    }
    expect(problems.some((p) => p.startsWith('doctor.council_number'))).toBe(false)
  })

  it('R5: passes on a fully confirmed fixture', () => {
    expect(releaseProblems(confirmed(), drawn)).toEqual([])
  })

  it('R5: fails for a value marked sample alone', () => {
    const t = confirmed() as { doctor: { role: { sample: boolean } } }
    t.doctor.role.sample = true
    expect(releaseProblems(t, drawn)).toEqual(['doctor.role: marked sample'])
  })

  it('R5: fails for an unconfirmed class 1 or 2 value alone', () => {
    const t = confirmed() as { office: { phone: { confirmed: boolean } } }
    t.office.phone.confirmed = false
    expect(releaseProblems(t, drawn)).toEqual(['office.phone: class 1 value not confirmed'])
  })

  it('cr-1: fails for a placeholder value alone, wherever it is', () => {
    const t = confirmed() as { doctor: { approach_line: { value: { en: string } } } }
    t.doctor.approach_line.value.en = 'REPLACE-ME'
    expect(releaseProblems(t, drawn)).toEqual([
      'doctor.approach_line: contains the placeholder REPLACE-ME',
    ])
  })

  it('R18: fails for the sample site address alone', () => {
    const t = confirmed() as { site: { url: { value: string } } }
    t.site.url.value = 'https://dr-ferdousi.example'
    expect(releaseProblems(t, drawn)).toEqual([
      'site.url: https://dr-ferdousi.example is the sample address',
    ])
  })

  it('cr-4, cr-5 (R15c, BA-34, BA-36): fails naming the photo only while the consent mark is off; the delivered mark is on', () => {
    const repo = releaseProblems(
      tree,
      readMapDrawing(join(PRODUCT_ROOT, 'config', 'map-drawing.yaml')),
    )
    expect(repo.join('\n')).not.toContain("the patient's consent")
    const t = confirmed()
    nodeAt(t, 'photos.dushanbe.consent_confirmed').value = false
    expect(releaseProblems(t, drawn)).toHaveLength(1)
    expect(releaseProblems(t, drawn)[0]).toMatch(
      /^photos\.dushanbe\.consent_confirmed: the patient's consent to content\/photos\/dushanbe-visit\.webp is not confirmed/,
    )
    expect(releaseProblems(confirmed(), drawn).join('\n')).not.toContain('photos.dushanbe')
  })

  it('R14: fails when the map drawing was made for other coordinates, or is missing', () => {
    expect(releaseProblems(confirmed(), { lat: drawn.lat, lng: 51.4 })).toHaveLength(1)
    expect(releaseProblems(confirmed(), null)).toEqual(['config/map-drawing.yaml: missing'])
  })
})

describe('review gate for Arabic and Tajik text (R48, MK-9, BA-16)', () => {
  const units = translationUnits(PRODUCT_ROOT, tree)
  const names = units.map((u) => u.unit)
  const reviews = readReviews(join(PRODUCT_ROOT, 'config', 'translations-reviewed.yaml'))

  it('has one unit per ar and tg content file, both dictionaries and both configurations', () => {
    expect(names.filter((n) => n.startsWith('content/ar/'))).toHaveLength(8)
    expect(names.filter((n) => n.startsWith('content/tg/'))).toHaveLength(8)
    expect(names).toContain('content/ar/pages/privacy.md')
    expect(names).toContain('content/tg/areas/eyelids.md')
    for (const n of ['dictionary:ar', 'dictionary:tg', 'config:ar', 'config:tg']) {
      expect(names).toContain(n)
    }
    expect(names.some((n) => n.startsWith('content/fa/') || n.startsWith('content/en/'))).toBe(
      false,
    )
  })

  it('config:ar holds every Arabic value by key path and nothing in another language', () => {
    const ar = configTextOf(tree, 'ar')
    const doctor = (tree as { doctor: { posts: { value: { ar: string }[] } } }).doctor
    expect(ar['doctor.posts.1']).toBe(doctor.posts.value[1]?.ar)
    expect(Object.keys(ar)).toContain('doctor.name')
    expect(ar['office.services.0.name']).toBe('وصف النظارات')
    expect(ar['booking.request_promise']).toBeUndefined()
    expect(Object.keys(ar)).toEqual([...Object.keys(ar)].sort())
  })

  it('refuses every unit while the repository records are blank, naming it with its hash', () => {
    const problems = translationProblems(units, reviews)
    expect(problems).toHaveLength(units.length)
    for (const u of units) {
      expect(problems.some((p) => p.startsWith(`${u.unit}:`) && p.includes(u.sha256))).toBe(true)
    }
    expect(problems[0]).toContain('Arabic or Tajik')
  })

  it('passes once every unit has a reviewer, a date and the current hash; a changed text fails again', () => {
    const done: ReviewRecord[] = units.map((u) => ({
      unit: u.unit,
      reviewer: 'A native speaker',
      date: '2026-12-20',
      sha256: u.sha256,
    }))
    expect(translationProblems(units, done)).toEqual([])
    const changed = units.map((u) =>
      u.unit === 'config:tg' ? { ...u, sha256: '0'.repeat(64) } : u,
    )
    expect(translationProblems(changed, done).map((p) => p.split(':')[0])).toEqual(['config'])
    const blank = done.map((r) => (r.unit === 'dictionary:ar' ? { ...r, reviewer: '' } : r))
    expect(unreviewed(units, blank).map((u) => u.unit)).toEqual(['dictionary:ar'])
  })

  it('npm test does not run the gate: the repository passes its tests with every unit unreviewed', () => {
    expect(unreviewed(units, reviews)).toHaveLength(units.length)
  })
})

describe('pages with statements the doctor has not confirmed (cr-11-T32)', () => {
  const units = statementUnits(PRODUCT_ROOT)

  it('names the three new pages in both languages and the English page for patients abroad', () => {
    const problems = statementProblems(units, [])
    expect(problems.map((p) => p.split(':')[0])).toEqual([
      'content/en/pages/abroad.md',
      'content/en/pages/other-cities.md',
      'content/en/topics/eyelids/lid-lumps.md',
      'content/en/topics/eyelids/turned-lids.md',
      'content/fa/pages/other-cities.md',
      'content/fa/topics/eyelids/lid-lumps.md',
      'content/fa/topics/eyelids/turned-lids.md',
    ])
    expect(problems[0]).toContain('item 113')
  })

  it('a confirmed page passes until its text changes', () => {
    const done = units.map((u) => ({ ...u, reviewer: 'The doctor', date: '2026-12-29' }))
    expect(statementProblems(units, done)).toEqual([])
    const changed = units.map((u, i) => (i === 0 ? { ...u, sha256: '0'.repeat(64) } : u))
    expect(statementProblems(changed, done)).toHaveLength(1)
  })
})

describe('config/TO-CONFIRM.md (R5, M5)', () => {
  const reviews = readReviews(join(PRODUCT_ROOT, 'config', 'translations-reviewed.yaml'))
  const list = toConfirmMarkdown(
    tree,
    unreviewed(translationUnits(PRODUCT_ROOT, tree), reviews),
    unreviewed(statementUnits(PRODUCT_ROOT), reviews),
  )

  it('R48: lists every unreviewed Arabic and Tajik unit with reviewer and date blank', () => {
    expect(list).toContain('## Translations not yet reviewed')
    expect(list).toContain('| `content/ar/areas/eyelids.md` | | |')
    expect(list).toContain('| `config:tg` | | |')
  })

  it('M5: is up to date with the configuration (run `npm run to-confirm`)', () => {
    expect(readFileSync(join(PRODUCT_ROOT, 'config', 'TO-CONFIRM.md'), 'utf8')).toBe(list)
  })

  it('M5: lists every sample value, every unconfirmed class 2 value with its source, every unset class 3 value', () => {
    for (const e of entriesOf(tree)) {
      if (e.sample || (e.class !== 3 && !e.confirmed) || (e.class === 3 && e.value === null)) {
        expect(list).toContain(`| \`${e.key}\` |`)
      }
    }
    expect(list).toContain('changes/cr-1/request.md item cr-1-14: placeholder')
  })

  it('M5: covers every item of business-plan.md section 9', () => {
    for (let n = 1; n <= SECTION_9_ITEMS; n++) {
      const line = list.split('\n').find((l) => l.startsWith(`| ${String(n)} |`))
      expect(line, `item ${String(n)}`).toBeDefined()
      expect(line).not.toContain('not covered')
    }
  })
})
