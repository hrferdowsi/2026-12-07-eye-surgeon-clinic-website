// W4: the content loader and validator (contracts/content-and-config.md section 1).
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseConfig } from '@clinic/shared'
import { configTree, testConfig } from '@clinic/shared/fixtures'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ContentError, loadContent } from '../src/content/loader.js'
import { resolveLink } from '../src/content/links.js'
import { parseBody } from '../src/content/markdown.js'
import { prune } from '../src/content/prune.js'
import { fixtureContent } from './support/content-fixture.js'

const config = testConfig('sample')
let root = ''
let dir = ''

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'content-'))
  dir = fixtureContent(join(root, 'c'))
})
// Only the folder made above: on a full disk none is made, and the parent of an empty path is the
// repository itself.
afterEach(() => {
  if (root !== '') rmSync(root, { recursive: true, force: true })
  root = ''
})

const topic = (lang: 'fa' | 'en') => join(dir, lang, 'topics', 'strabismus', 'children.md')
const edit = (path: string, change: (s: string) => string) => {
  writeFileSync(path, change(readFileSync(path, 'utf8')))
}
function failure(): string {
  try {
    loadContent(dir, config)
  } catch (e) {
    if (e instanceof ContentError) return e.message
    throw e
  }
  throw new Error('the content loaded without a problem')
}

describe('content loader', () => {
  it('loads the sample set in both languages', () => {
    const c = loadContent(dir, config)
    expect(c.fa.topics.map((t) => t.slug)).toEqual(['children'])
    expect(c.en.areas.map((a) => a.id)).toEqual(config.areas.list.map((a) => a.id))
    expect(Object.keys(c.en.pages).sort()).toEqual([
      'abroad',
      'other-cities',
      'privacy',
      'questions',
    ])
  })

  it('criterion 1: a file without its counterpart fails, naming both paths', () => {
    rmSync(join(dir, 'en', 'articles', 'sample.md'))
    expect(failure()).toContain(
      'en/articles/sample.md: missing; its counterpart fa/articles/sample.md',
    )
  })

  it('R12: a topic without one of the seven fixed parts fails, naming the part', () => {
    edit(topic('en'), (s) => s.replace('## Risks {#risks}', '## Risks {#dangers}'))
    expect(failure()).toContain('en/topics/strabismus/children.md: fixed part {#risks}: missing')
  })

  it('an unknown front-matter field fails, naming the field', () => {
    edit(topic('fa'), (s) => s.replace('children: true', 'children: true\nsubtitle: x'))
    expect(failure()).toContain('fa/topics/strabismus/children.md: subtitle: unknown field')
  })

  it('an unknown token fails, naming the token', () => {
    edit(topic('en'), (s) => `${s}\nPhone {{office_fax}}.\n`)
    expect(failure()).toContain('en/topics/strabismus/children.md: unknown token {{office_fax}}')
  })

  it('R2: U+064A or U+0643 in a Persian file fails, naming the line', () => {
    edit(topic('fa'), (s) => `${s}\n${String.fromCodePoint(0x64a)}\n`)
    expect(failure()).toMatch(/fa\/topics\/strabismus\/children\.md: line \d+: Arabic yeh or kaf/)
  })

  it('raw HTML fails, inline and as a block', () => {
    edit(topic('en'), (s) => `${s}\nSome <b>bold</b> text.\n\n<div>x</div>\n`)
    const message = failure()
    expect(message).toContain('raw HTML "<b>" is not allowed')
    expect(message).toContain('raw HTML is not allowed')
  })

  it('R6: a link to another origin fails, and so does a site path with no page', () => {
    edit(topic('en'), (s) => `${s}\n[x](https://example.com/) and [y](/nowhere/)\n`)
    const message = failure()
    expect(message).toContain('link "https://example.com/": only site paths')
    expect(message).toContain('link "/nowhere/": no such page on the site')
  })

  it('a topic whose body does not start with a plain paragraph fails', () => {
    edit(topic('en'), (s) =>
      s.replace('This is general information and does not replace an examination.\n', ''),
    )
    expect(failure()).toContain('must start with the general-information sentence')
  })

  it('images, tables, a second pulled sentence and a heading without an id fail', () => {
    edit(
      topic('en'),
      (s) =>
        `${s}\n![x](/a.png)\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n>> Every operation has risks.\n\n## No id\n\nText.\n`,
    )
    const message = failure()
    expect(message).toContain('images are not allowed')
    expect(message).toContain('a table is not allowed')
    expect(message).toContain('more than one pulled sentence')
    expect(message).toContain('heading "No id" has no {#id}')
  })

  it('a topic in a directory that is not a configured area fails', () => {
    for (const lang of ['fa', 'en'] as const) {
      mkdirSync(join(dir, lang, 'topics', 'retina'), { recursive: true })
      writeFileSync(join(dir, lang, 'topics', 'retina', 'x.md'), readFileSync(topic(lang)))
    }
    expect(failure()).toContain('topics/retina: not an area in the configuration')
  })

  // cr-11-T29 (content-and-config.md cr-11): the new page's name and the request page's.
  it('cr-11-T29: a topic named request or other-cities fails, naming the file', () => {
    for (const name of ['request', 'other-cities'])
      for (const lang of ['fa', 'en'] as const)
        writeFileSync(
          join(dir, lang, 'topics', 'strabismus', `${name}.md`),
          readFileSync(topic(lang)),
        )
    const message = failure()
    for (const name of ['request', 'other-cities'])
      expect(message).toContain(`en/topics/strabismus/${name}.md: topic "${name}" is a reserved`)
  })

  it('cr-11-T29: an area named request or other-cities is refused by the configuration', () => {
    for (const id of ['request', 'other-cities']) {
      const tree = configTree('sample') as { areas: { list: { value: { id: string }[] } } }
      const [first] = tree.areas.list.value
      if (first !== undefined) first.id = id
      expect(() => parseConfig(tree, 'test'), id).toThrow(/areas\.list\.0\.id: an area may not/)
    }
  })

  it('cr-11-T29, D18: from Arabic and Tajik files both pages are the English ones, and the text says so', () => {
    const abroad = (lang: string) => join(dir, lang, 'pages', 'abroad.md')
    for (const href of ['/request/', '/other-cities/'])
      for (const lang of ['ar', 'tg'] as const)
        expect(resolveLink(href, lang, config)).toEqual({ href: `/en${href}`, lang: 'en' })
    edit(
      abroad('ar'),
      (s) =>
        `${s}\n[طلب (بالإنجل\u064Aز\u064Aة)](/request/) [مدن (بالإنجل\u064Aز\u064Aة)](/other-cities/)\n`,
    )
    edit(abroad('tg'), (s) => `${s}\n[Дархост](/request/)\n`)
    const message = failure()
    expect(message).not.toContain('ar/pages')
    expect(message).toContain('tg/pages/abroad.md: link "/request/" leads to the English page')
  })

  it('cr-11-T29: the other-cities page is Persian and English only', () => {
    writeFileSync(
      join(dir, 'tg', 'pages', 'other-cities.md'),
      readFileSync(join(dir, 'en', 'pages', 'other-cities.md')),
    )
    expect(failure()).toContain('tg/pages/other-cities.md: not a key page')
  })

  it('every problem is listed in one error, not only the first', () => {
    edit(topic('en'), (s) => s.replace('children: true', 'children: maybe\nfoo: 1'))
    edit(topic('fa'), (s) => s.replace(/date: .*/, 'date: 2026-13-40'))
    const message = failure()
    expect(message).toContain('children: expected true or false')
    expect(message).toContain('foo: unknown field')
    expect(message).toContain('date: expected a real date')
  })
})

describe('body tokens', () => {
  const body = parseBody(
    '## Fee {#fee}\n\n{{visit_fee}}\n\n## Kept {#keep}\n\n{{retention_months}} months.\n\n- a {{maintainer}}\n- b\n',
  )

  it('M5: a paragraph or list item with an unset token is left out, and its heading with it', () => {
    expect(body.problems).toEqual([])
    const kept = prune(body.blocks, config, 'en')
    expect(kept.map((b) => b.t)).toEqual(['h2', 'p', 'ul'])
    expect(kept[0]).toMatchObject({ id: 'keep' })
    expect(kept[2]).toMatchObject({ items: [[{ t: 'text', v: 'b' }]] })
  })

  it('M5: with the values set, nothing is left out', () => {
    expect(prune(body.blocks, testConfig('filled'), 'en')).toHaveLength(body.blocks.length)
  })
})
