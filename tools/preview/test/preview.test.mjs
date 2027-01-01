// The preview folder, built here by the real command (`npm run build:preview`) and then read.
// Each check on the real folder has a companion on a seeded folder that shows it can fail.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import { afterEach, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { MOVED, NOTE } from '../rules.mjs'
import { movedPage, placeLinked } from '../build.mjs'
import { brokenReferences, ruleBreaks } from '../check.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const fromRoot = (value) => (isAbsolute(value) ? value : join(root, value))
const previewDir = fromRoot(process.env.PREVIEW_DIR || 'out/preview')
const outDir = fromRoot(process.env.OUT_DIR || 'out')
const page = (path) => readFileSync(join(previewDir, path, 'index.html'), 'utf8')

/** One hash over the production build's files (names and bytes), the preview left out. */
function productionHash() {
  if (!existsSync(outDir)) return 'absent'
  const hash = createHash('sha256')
  const names = readdirSync(outDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => !path.startsWith(previewDir))
    .sort()
  for (const name of names) hash.update(name).update(readFileSync(name))
  return `${String(names.length)} files ${hash.digest('hex')}`
}

let productionBefore = ''

before(() => {
  productionBefore = productionHash()
  const built = spawnSync('npm', ['run', 'build:preview'], { cwd: root, encoding: 'utf8' })
  assert.equal(built.status, 0, built.stderr)
})

// (cr-11-T167) A copy of the preview is about 100 MB: each goes when its test ends, passed or not.
const made = []
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** An empty folder of this test's own. */
function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'clinic-preview-test-'))
  made.push(dir)
  return dir
}

/** A copy of the real folder a test may spoil. */
function seeded(change) {
  const dir = scratch()
  cpSync(previewDir, dir, { recursive: true })
  change((path, text) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
  }, dir)
  return dir
}

test('the preview build leaves the production build as it was', () => {
  assert.notEqual(previewDir, outDir)
  assert.equal(productionHash(), productionBefore)
})

test('the pages only the server answers are files at their real addresses, in both languages', () => {
  const key = 'AAAAAAAAAAAAAAAAAAAAAA'
  for (const pre of ['', '/en'])
    for (const path of [
      '/booking/',
      `/booking/done/${key}/`,
      '/request/',
      '/abroad/request/',
      '/request/done/BBBBBBBBBBBBBBBBBBBBBB/',
      '/request/done/CCCCCCCCCCCCCCCCCCCCCC/',
      '/check/',
      '/check/cancel/',
    ])
      assert.ok(existsSync(join(previewDir, pre, path, 'index.html')), `${pre}${path}`)
  for (const path of [
    '/staff/',
    '/staff/sign-in/',
    '/staff/day/',
    '/staff/week/',
    '/staff/requests/',
    '/staff/closures/',
    '/staff/bookings/3/cancel/',
    '/staff/bookings/3/edit/',
    '/staff/requests/18/book/',
    '/staff/requests/18/edit/',
  ])
    assert.ok(existsSync(join(previewDir, path, 'index.html')), path)
  assert.match(page('/booking/'), /data-form-region="booking"/)
  assert.match(page(`/en/booking/done/${key}/`), /<html lang="en"/)
  assert.ok(existsSync(join(previewDir, `/booking/done/${key}/visit.ics`)))
  // The remaining states: all of them under the preview-only path, listed in its index.
  const states = readdirSync(join(previewDir, 'preview'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
  assert.ok(states.length >= 57, `${String(states.length)} states`)
  for (const id of states) assert.ok(page('/preview/').includes(`href="/preview/${id}/"`), id)
})

test('the pages only the server answers are also files under /ar and /tg, each with the preview note', () => {
  const key = 'AAAAAAAAAAAAAAAAAAAAAA'
  for (const pre of ['/ar', '/tg'])
    for (const path of ['/booking/', '/check/', `/booking/done/${key}/`]) {
      assert.ok(existsSync(join(previewDir, pre, path, 'index.html')), `${pre}${path}`)
      const html = page(`${pre}${path}`)
      assert.ok(html.includes(NOTE.en.text), `${pre}${path}: no preview note`)
    }
  // Until cr-2-T8 these three show the English state; a real ar or tg page marks its note English.
  for (const pre of ['/ar', '/tg'])
    assert.match(page(`${pre}/`), /<p class="preview-note" lang="en" dir="ltr">/, pre)
  const index = page('/preview/')
  for (const file of ['/ar/404.html', '/tg/404.html', '/ar/500.html', '/tg/500.html'])
    assert.ok(index.includes(`href="${file}"`), `${file} is not in the index's error pages`)
})

test('a footer link to the sign-in page passes the link check (cr-8-T9)', () => {
  // A fixture page with the public footers' two links (R50): Arabic and Tajik link to English.
  const files = new Map([
    [
      '/seeded/index.html',
      '<html lang="fa"><a href="/sign-in/">x</a><a href="/en/sign-in/">y</a></html>',
    ],
  ])
  const placed = placeLinked(files)
  assert.deepEqual(placed.map((p) => p.path).sort(), ['/en/sign-in/', '/sign-in/'])
  const dir = scratch()
  cpSync(join(previewDir, 'preview'), join(dir, 'preview'), { recursive: true })
  for (const [file, html] of files) {
    mkdirSync(dirname(join(dir, file)), { recursive: true })
    writeFileSync(join(dir, file), html)
  }
  const unchecked = brokenReferences(dir).filter((line) => !line.startsWith('/preview/'))
  assert.deepEqual(unchecked, [])
  assert.match(files.get('/sign-in/index.html'), /<html lang="fa" dir="rtl">/)
  assert.ok(files.get('/en/sign-in/index.html').includes(NOTE.en.text))
})

test('the link check still fails on a sign-in address the portal does not have (cr-8-T9)', () => {
  for (const bad of ['/ar/sign-in/', '/tg/sign-in/', '/sign-inn/'])
    assert.throws(
      () => placeLinked(new Map([['/seeded/index.html', `<a href="${bad}">x</a>`]])),
      /no rule covers/,
      bad,
    )
})

test('every internal link, asset and form target on every page is a file of the preview', () => {
  assert.deepEqual(brokenReferences(previewDir), [])
})

test('the reference check fails on a missing page, a missing asset and an outside resource', () => {
  const dir = seeded((write) => {
    write(
      'seeded/index.html',
      '<html lang="en"><a href="/nowhere/">x</a><img src="/assets/none.avif"/>' +
        '<script src="https://cdn.example/x.js"></script>' +
        '<form method="dialog" data-preview-next="/gone/"></form></html>',
    )
  })
  const found = brokenReferences(dir).filter((line) => line.startsWith('/seeded/'))
  assert.equal(found.length, 4, found.join('\n'))
  assert.match(found.join('\n'), /another origin: https:\/\/cdn\.example/)
})

test('robots.txt refuses everything, no sitemap is there, every page has noindex and the note, no form can send, no real address', () => {
  const config = readFileSync(fromRoot(process.env.SITE_CONFIG || 'config/site.yaml'), 'utf8')
  const emails = [...config.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)].map(([email]) => email)
  assert.deepEqual(ruleBreaks(previewDir, emails), [])
  assert.equal(readFileSync(join(previewDir, 'robots.txt'), 'utf8'), 'User-agent: *\nDisallow: /\n')
  assert.ok(page('/fa/').includes(NOTE.fa.text) && page('/en/').includes(NOTE.en.text))
  assert.ok(page('/staff/day/').includes(NOTE.fa.text))
})

test('the rule check fails on each seeded fault', () => {
  const dir = seeded((write, at) => {
    write('robots.txt', 'User-agent: *\nAllow: /\n')
    write('sitemap.xml', '<urlset/>')
    write('about/index.html.br', 'x')
    write(
      'en/about/index.html',
      readFileSync(join(at, 'en/about/index.html'), 'utf8').replace(NOTE.en.text, ''),
    )
    write(
      'seeded/index.html',
      `<html lang="fa"><p>${NOTE.fa.text}</p><form action="/booking/" method="post"></form>` +
        `<p>${['someone', 'mail.test'].join('@')}</p></html>`,
    )
  })
  const found = ruleBreaks(dir).join('\n')
  for (const fault of [
    /robots\.txt: does not refuse/,
    /sitemap\.xml: a sitemap/,
    /index\.html\.br: a compressed copy/,
    /\/en\/about\/index\.html: no preview note/,
    /\/seeded\/index\.html: no noindex/,
    /\/seeded\/index\.html: a form that could send/,
    /\/seeded\/index\.html: a control that could send/,
    /not an example: someone@mail\.test/,
  ])
    assert.match(found, fault)
})

test('the repository scan passes with the preview in place: no inline style, other origin or real number', () => {
  const scan = spawnSync(process.execPath, ['tools/scan.mjs'], { cwd: root, encoding: 'utf8' })
  assert.equal(scan.status, 0, scan.stderr)
})

const allowList = (dir) =>
  JSON.parse(/\/\*settings\*\/ (\{[^\n]*\})/.exec(readFileSync(join(dir, 'sw.js'), 'utf8'))[1])

test('the preview carries sw.js with an allow-list of built pages only (cr-4-T12)', () => {
  const worker = allowList(previewDir)
  assert.equal(worker.kill, false)
  assert.equal(worker.assets, '/assets/')
  assert.ok(worker.pages.length > 50, `${String(worker.pages.length)} pages`)
  assert.ok(worker.pages.includes('/fa/') && worker.pages.includes('/en/'))
  for (const path of worker.pages) {
    assert.ok(!path.startsWith('/preview/') && !path.includes('/preview/'), path)
    assert.doesNotMatch(path, /\/(booking|done|check|request|staff)(\/|$)|visit\.ics$/, path)
    // Each listed page is a page of the preview.
    assert.ok(existsSync(join(previewDir, path, 'index.html')), path)
  }
  assert.equal(ruleBreaks(previewDir, []).filter((line) => line.startsWith('/sw.js')).length, 0)
})

test('the rule check fails on a sw.js that lists a sample state or a server-only address', () => {
  const line = (pages) =>
    `;(function(){var S = /*settings*/ ${JSON.stringify({ id: 'x', kill: false, assets: '/assets/', pages })}\n})()`
  for (const bad of [
    '/preview/booking/',
    '/booking/',
    '/en/booking/done/AAAAAAAAAAAAAAAAAAAAAA/',
    '/check/',
    '/request/',
    '/abroad/request/',
    '/sign-in/',
    '/en/sign-in/',
    '/staff/day/',
    '/ar/staff/',
  ]) {
    const dir = seeded((write) => write('sw.js', line(['/', bad])))
    const found = ruleBreaks(dir).filter((l) => l.startsWith('/sw.js'))
    assert.equal(found.length, 1, `${bad}: ${found.join('\n')}`)
  }
  const clean = seeded((write) => write('sw.js', line(['/', '/en/', '/about/'])))
  assert.deepEqual(
    ruleBreaks(clean).filter((l) => l.startsWith('/sw.js')),
    [],
  )
  const gone = seeded((_, at) => rmSync(join(at, 'sw.js')))
  assert.match(ruleBreaks(gone).join('\n'), /\/sw\.js: no service worker/)
})

test('a moved page has a stub at its old address: canonical, refresh, noindex, the note (cr-6-4)', () => {
  const stub = movedPage('/en/laser-vision/lasik-prk/', 'en')
  assert.ok(stub.includes('<link rel="canonical" href="/en/laser-vision/lasik-prk/"/>'))
  assert.ok(stub.includes('content="0; url=/en/laser-vision/lasik-prk/"'))
  assert.ok(stub.includes('<meta name="robots" content="noindex"/>') && stub.includes(NOTE.en.text))
  // Where the build holds the new page (the content move is in PR #44), the old address holds a
  // stub that points to it, in every language.
  for (const [from, to] of MOVED)
    for (const pre of ['', '/en', '/ar', '/tg']) {
      if (!existsSync(join(previewDir, pre + to, 'index.html'))) continue
      const html = page(pre + from)
      assert.ok(html.includes(`<link rel="canonical" href="${pre + to}"/>`), pre + from)
      assert.ok(html.includes(`content="0; url=${pre + to}"`), pre + from)
    }
})

test('the rule check fails on a refresh that is not a moved page', () => {
  const dir = seeded((write) => write('/en/refresh-test/index.html', movedPage('/en/', 'en')))
  assert.ok(ruleBreaks(dir).some((p) => p.includes('a refresh')))
})
