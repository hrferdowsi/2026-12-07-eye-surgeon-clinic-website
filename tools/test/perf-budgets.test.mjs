// (cr-11-T30) The judging of the page-type budgets, without a browser.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import {
  TYPES,
  countedBytes,
  failuresOf,
  largestContentPages,
  limitsFor,
  pageList,
  sums,
  table,
  withoutDesktopFonts,
} from '../perf-budgets.mjs'

const row = (more = {}) => ({
  type: 'booking',
  name: 'booking',
  lang: 'tg',
  key: 'booking tg',
  html: 32_000,
  scripts: 9000,
  fonts: 65_000,
  images: 0,
  everything: 95_000,
  lcpMs: 2500,
  shift: 0.1,
  shiftAt: '360 px',
  ...more,
})

test('a page at its limits passes; one byte, millisecond or thousandth over fails', () => {
  assert.deepEqual(failuresOf(row()), [])
  for (const [key, value] of [
    ['html', 32_001],
    ['scripts', 9001],
    ['fonts', 65_001],
    ['everything', 95_001],
    ['lcpMs', 2501],
    ['shift', 0.101],
  ])
    assert.equal(failuresOf(row({ [key]: value })).length, 1, key)
  assert.equal(failuresOf(row({ lcpMs: undefined })).length, 1, 'no paint measured')
})

test('the table of standards 13h: fonts as the home of the language; portal fa and en', () => {
  assert.equal(limitsFor('booking', 'fa').html, 32_000)
  assert.equal(limitsFor('form', 'ar').fonts, 60_000)
  assert.equal(limitsFor('portal', 'en').fonts, 34_000)
  assert.equal(limitsFor('abroad', 'tg').scripts, 9000)
  assert.throws(() => limitsFor('other', 'fa'))
  assert.equal(Object.keys(TYPES).length, 8)
})

test('photographs are outside the total of a content page only', () => {
  const content = row({ type: 'content', html: 1, scripts: 1, everything: 96_000, images: 2000 })
  assert.deepEqual(failuresOf(content), [])
  assert.equal(failuresOf({ ...content, type: 'booking' }).length, 1)
})

test('text counts as Brotli, other files as they are; sums are by kind', () => {
  const text = Buffer.from('a'.repeat(1000))
  assert.ok(countedBytes('text/html; charset=utf-8', text) < 50)
  assert.equal(countedBytes('font/woff2', text), 1000)
  const s = sums([
    { kind: 'document', bytes: 1 },
    { kind: 'stylesheet', bytes: 2 },
    { kind: 'script', bytes: 4 },
    { kind: 'image', bytes: 8 },
  ])
  assert.deepEqual(s, { html: 3, scripts: 4, fonts: 0, images: 8, everything: 15 })
})

test('the table puts the figure of main between the new one and the limit', () => {
  const before = { html: 25_000, scripts: 5000, fonts: 0, everything: 1, lcpMs: 1000, shift: 0 }
  const printed = table([row({ html: 33_000 })], { rows: { 'booking tg': before } })
  assert.match(printed, /33\.0 \/ 25\.0 \/ 32\.0/)
  assert.match(printed, /OVER/)
  assert.match(table([row()]), /32\.0 \/ - \/ 32\.0/)
})

test('the largest page of each content kind, and every type and language in the list', () => {
  const dir = mkdtempSync(join(tmpdir(), 'perf-pages-'))
  const page = (path, body) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), body)
  }
  try {
    page('index.html', 'home')
    page('strabismus/index.html', 'area')
    page('strabismus/children/index.html', 'short')
    page('strabismus/adults/index.html', 'a longer page, with more words in it')
    page('articles/index.html', 'the list')
    page('en/index.html', 'home')
    assert.deepEqual(largestContentPages(dir, 'fa'), {
      area: '/strabismus/',
      topic: '/strabismus/adults/',
    })
    assert.deepEqual(largestContentPages(dir, 'ar'), {})
    const list = pageList(dir)
    for (const lang of ['fa', 'en', 'ar', 'tg'])
      assert.ok(
        list.some((p) => p.key === `booking ${lang}`),
        lang,
      )
    assert.deepEqual(
      new Set(list.map((p) => p.type).concat('confirmation')),
      new Set(Object.keys(TYPES)),
    )
    assert.equal(new Set(list.map((p) => p.key)).size, list.length, 'keys are unique')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('without desktop fonts: their local() names and stack names go, the others stay', () => {
  const css =
    '@font-face{src:local("Helvetica Neue"),local(Arial),local("Roboto")}' +
    'body{font-family:"Noto Sans",system-ui,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}'
  assert.equal(
    withoutDesktopFonts(css),
    '@font-face{src:local("no-such-face"),local("no-such-face"),local("Roboto")}' +
      'body{font-family:"Noto Sans",Verdana,Verdana,Roboto,Verdana,Verdana,sans-serif}',
  )
})
