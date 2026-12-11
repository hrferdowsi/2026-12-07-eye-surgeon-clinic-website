import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  entriesOf,
  readMapDrawing,
  readYaml,
  releaseProblems,
  SECTION_9_ITEMS,
  toConfirmMarkdown,
} from '../src/release.js'
import { PRODUCT_ROOT, SAMPLE_CONFIG_PATH } from '../src/fixtures/index.js'

const tree = readYaml(SAMPLE_CONFIG_PATH)
const drawn = { lat: 35.76342180918459, lng: 51.444962346314256 }

/** A copy of the repository's configuration with every entry confirmed and nothing sample. */
function confirmed(): Record<string, unknown> {
  const copy = structuredClone(tree) as Record<string, Record<string, Record<string, unknown>>>
  for (const e of entriesOf(copy)) {
    const [group = '', key = ''] = e.key.split('.')
    const node = copy[group]?.[key]
    if (node) {
      node.confirmed = true
      node.sample = false
    }
  }
  const site = copy.site?.url
  if (site) site.value = 'https://dr-ferdowsi.ir'
  const linkedin = copy.links?.linkedin
  if (linkedin) linkedin.value = 'https://www.linkedin.com/in/dr-ferdowsi'
  return copy
}

describe('release check (R5, R14)', () => {
  it('R5: fails on the repository configuration and names every offending key', () => {
    const problems = releaseProblems(
      tree,
      readMapDrawing(join(PRODUCT_ROOT, 'config', 'map-drawing.yaml')),
    )
    expect(problems).toContain('site.url: marked sample')
    expect(problems).toContain('doctor.name: class 1 value not confirmed')
    expect(problems).toContain('doctor.posts: class 2 value not confirmed')
    expect(problems).toContain('links.linkedin: marked sample')
    expect(problems).toContain('links.linkedin: contains the placeholder REPLACE-ME')
    for (const done of ['doctor.role', 'office.address', 'office.phone', 'hours.closes']) {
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
    t.site.url.value = 'https://dr-ferdowsi.example'
    expect(releaseProblems(t, drawn)).toEqual([
      'site.url: https://dr-ferdowsi.example is the sample address',
    ])
  })

  it('R14: fails when the map drawing was made for other coordinates, or is missing', () => {
    expect(releaseProblems(confirmed(), { lat: drawn.lat, lng: 51.4 })).toHaveLength(1)
    expect(releaseProblems(confirmed(), null)).toEqual(['config/map-drawing.yaml: missing'])
  })
})

describe('config/TO-CONFIRM.md (R5, M5)', () => {
  const list = toConfirmMarkdown(tree)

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
