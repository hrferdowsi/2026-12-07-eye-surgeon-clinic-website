// The scan must fail on each seeded violation. Violations are assembled at run time so that this
// file itself passes the scan.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const scan = fileURLToPath(new URL('../scan.mjs', import.meta.url))

function scanWith(files) {
  const root = mkdtempSync(join(tmpdir(), 'clinic-scan-'))
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), text)
  }
  return spawnSync(process.execPath, [scan, root], { encoding: 'utf8' })
}

const clean = {
  'config/site.yaml': 'office:\n  phone:\n    value: "+982122845812"\n',
  'web/src/page.tsx': 'export const page = <a href="https://schema.org/Physician">x</a>\n',
  'web/test/page.test.ts': "it('R1: works', () => {})\n",
}

test('a clean tree passes', () => {
  const result = scanWith(clean)
  assert.equal(result.status, 0, result.stderr)
})

const seeded = {
  'a focused test': { 'web/test/a.test.ts': `it.${'on'}${'ly'}('x', () => {})\n` },
  'an Arabic yeh in a Persian string': {
    'content/fa/a.md': `---\ntitle: ${String.fromCharCode(0x0639, 0x0644, 0x064a)}\n---\n`,
  },
  'an inline style attribute': {
    'web/src/b.tsx': `export const b = <p ${'sty'}le={{ color: 'red' }}>x</p>\n`,
  },
  'an inline attribute in a built page': {
    'out/public/index.html': `<p ${'sty'}le="color:red">x</p>`,
  },
  'a foreign URL': {
    'web/src/c.tsx': `export const c = '${'https'}://fonts.example.com/a.woff2'\n`,
  },
  'a non-fixture mobile number': { 'backend/test/d.test.ts': `const tel = '09${'35'}1234567'\n` },
  'a private key': { 'backend/src/e.ts': `const k = '-----BEGIN ${'PRIVATE'} KEY-----'\n` },
  'a clock read in a browser script that has no rule': {
    'web/src/scripts/sw.js': `const t = Date.${'now'}()\n`,
  },
  'a clock read': { 'backend/src/f.ts': `export const now = Date.${'now'}()\n` },
  'a clock read in the Worker': {
    'backend/worker/src/f.ts': `export const now = Date.${'now'}()\n`,
  },
  'a console.log in the Worker': { 'backend/worker/src/g.ts': `console.${'log'}('x')\n` },
}

for (const [what, files] of Object.entries(seeded)) {
  test(`fails on ${what}`, () => {
    const result = scanWith({ ...clean, ...files })
    assert.equal(result.status, 1, `expected a finding for ${what}`)
    assert.match(result.stderr, /finding/)
  })
}

test('the two browser scripts that keep the language expiry may read the clock', () => {
  const result = scanWith({
    ...clean,
    'web/src/scripts/seen.js': `const t = Date.${'now'}()\n`,
    'web/src/scripts/site.js': `const t = Date.${'now'}()\n`,
  })
  assert.equal(result.status, 0, result.stderr)
})

test('the fixture numbers and the configured numbers pass', () => {
  const result = scanWith({
    ...clean,
    'web/test/g.test.ts': "const a = '0912 000 0011'\nconst b = '+982122845812'\n",
  })
  assert.equal(result.status, 0, result.stderr)
})

// R2 is about Persian text. Arabic text is written with the Arabic letters and must pass.
const yeh = String.fromCharCode(0x064a)
const kaf = String.fromCharCode(0x0643)
const arabic = `${yeh}${kaf}`
const persianWithYeh = `${String.fromCharCode(0x0639, 0x0644)}${yeh}`

test('R2: a Persian line with an Arabic letter still fails', () => {
  const result = scanWith({ ...clean, 'config/site.yaml': `fa: '${persianWithYeh}'\n` })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /R2/)
})

test('R2: Persian beside an ar value on one line still fails', () => {
  const line = `{"fa":"${persianWithYeh}","ar":"${arabic}"}\n`
  const result = scanWith({ ...clean, 'config/TO-CONFIRM.md': line })
  assert.equal(result.status, 1)
})

for (const [what, files] of Object.entries({
  'an ar YAML line': { 'config/site.yaml': `name:\n  fa: x\n  ar: '${arabic}'\n` },
  'an ar JSON line': { 'config/data.json': `{\n  "ar": "${arabic}"\n}\n` },
  'an ar value on a one-line JSON object': {
    'config/TO-CONFIRM.md': `{"fa":"x","ar":"${arabic}"}\n`,
  },
  'a file under content/ar/': { 'content/ar/pages/a.md': `---\ntitle: ${arabic}\n---\n` },
  'web/src/i18n/ar.ts': { 'web/src/i18n/ar.ts': `export const ar = { a: '${arabic}' }\n` },
  'web/src/i18n/forms-ar.ts': {
    'web/src/i18n/forms-ar.ts': `export const f = { a: '${arabic}' }\n`,
  },
})) {
  test(`R2: ${what} passes`, () => {
    const result = scanWith({ ...clean, ...files })
    assert.equal(result.status, 0, result.stderr)
  })
}

// R2 reads sources only (cr-2): built output carries Arabic on purpose (the language switch).
test('R2: a built file under out/ with the Arabic yeh is not a finding', () => {
  const built = `<html lang="fa"><a lang="ar" hreflang="ar">${arabic}</a></html>\n`
  const result = scanWith({ ...clean, 'out/public/index.html': built })
  assert.equal(result.status, 0, result.stderr)
})

test('R2: the same text in a source file under content/fa/ is still a finding', () => {
  const result = scanWith({ ...clean, 'content/fa/pages/a.md': `---\ntitle: ${arabic}\n---\n` })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /R2/)
})

// cr-7-T5: the local Worker secrets files must never be committed; the example file may be.
function scanIndexed(files) {
  const root = mkdtempSync(join(tmpdir(), 'clinic-scan-git-'))
  for (const [name, text] of Object.entries({ ...clean, ...files })) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), text)
  }
  spawnSync('git', ['init', '-q'], { cwd: root })
  spawnSync('git', ['add', '-A', '-f'], { cwd: root })
  return spawnSync(process.execPath, [scan, root], { encoding: 'utf8' })
}

test('cr-7: .dev.vars in the index fails', () => {
  const result = scanIndexed({ '.dev.vars': 'ENVIRONMENT=development\n' })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /\.dev\.vars/)
})

test('cr-7: backend/worker/.staff-key in the index fails', () => {
  const result = scanIndexed({ 'backend/worker/.staff-key': 'x\n' })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /staff-key/)
})

test('cr-7: .dev.vars.example, with its fake local values, passes', () => {
  const key = Buffer.from('local-only-not-a-secret-00000000').toString('base64')
  const result = scanIndexed({
    '.dev.vars.example': `ENVIRONMENT=development\nCLIENT_HASH_KEY=${key}\nSTAFF_PASSWORD_KEY=${key}\n`,
  })
  assert.equal(result.status, 0, result.stderr)
})

test('cr-7: a Worker key assignment with a real-looking value fails, the local stand-in passes', () => {
  const fake = Buffer.from('local-only-not-a-secret-00000000').toString('base64')
  const real = Buffer.from('0123456789abcdef0123456789abcdef').toString('base64')
  for (const name of ['CLIENT_HASH_KEY', 'STAFF_PASSWORD_KEY']) {
    assert.equal(scanWith({ ...clean, 'config/a.txt': `${name}=${fake}\n` }).status, 0, name)
    assert.equal(scanWith({ ...clean, 'config/a.txt': `${name}=${real}\n` }).status, 1, name)
  }
})
