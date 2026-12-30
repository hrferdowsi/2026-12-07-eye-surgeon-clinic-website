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

// cr-8-T9: the append-only tables (D37) and the refused words of the portal (MK-35).
const worker = (sql) => ({ 'backend/worker/src/db/x.ts': `export const q = \`${sql}\`\n` })

test('the scan fails on every way of changing an append-only table (cr-8-T9)', () => {
  for (const sql of [
    'update audit SET x = 1',
    'UPDATE OR IGNORE entry_version SET x = 1',
    'DELETE FROM entry_version WHERE id = ?1',
    'delete\n    from\n    "audit"',
    'Update main.audit set x = 1',
    'INSERT OR REPLACE INTO audit (id) VALUES (1)',
  ]) {
    const result = scanWith({ ...clean, ...worker(sql) })
    assert.equal(result.status, 1, sql)
    assert.match(result.stderr, /append-only table/, sql)
  }
})

test('the scan passes on adding to them, reading them and changing other tables (cr-8-T9)', () => {
  for (const sql of [
    'INSERT INTO audit (id) VALUES (?1)',
    'SELECT * FROM entry_version',
    'UPDATE audit_export SET x = 1',
    'DELETE FROM attempt WHERE at < ?1',
  ]) {
    const result = scanWith({ ...clean, ...worker(sql) })
    assert.equal(result.status, 0, `${sql}: ${result.stderr}`)
  }
  // Outside the Worker's source the rule does not apply (a test may show the trigger refusing).
  const result = scanWith({ ...clean, 'backend/worker/test/a.test.ts': "'DELETE FROM audit'\n" })
  assert.equal(result.status, 0, result.stderr)
})

// cr-8-sit1-pen-02: the upsert, and what a migration must not do.
test('the scan fails on an upsert that updates an append-only row (cr-8-sit1-pen-02)', () => {
  for (const sql of [
    'INSERT INTO audit (id, at) VALUES (?1, ?2) ON CONFLICT (id) DO UPDATE SET at = excluded.at',
    'insert into entry_version (id)\n  VALUES (?1)\n  on conflict (id)\n  do\n  update set id = 1',
    "INSERT OR IGNORE INTO main.audit (id, note) VALUES (?1, 'a;b') ON CONFLICT DO UPDATE SET id = 1",
    'INSERT INTO "audit" (id) SELECT id FROM booking WHERE true ON CONFLICT (id) DO UPDATE SET id = 1',
  ]) {
    const result = scanWith({ ...clean, ...worker(sql) })
    assert.equal(result.status, 1, sql)
    assert.match(result.stderr, /append-only table/, sql)
  }
})

test('the scan passes on inserts that update no append-only row (cr-8-sit1-pen-02)', () => {
  const upsert = 'INSERT INTO session (id) VALUES (?1) ON CONFLICT (id) DO UPDATE SET id = 1'
  for (const sql of [
    upsert,
    'INSERT INTO audit (id) VALUES (?1) ON CONFLICT (id) DO NOTHING',
    'INSERT INTO audit_export (id) VALUES (?1) ON CONFLICT (id) DO UPDATE SET id = 1',
    // A plain insert into the audit table, then another table's upsert in the same file.
    `INSERT INTO audit (id) VALUES (?1)\`\nexport const r = \`${upsert}`,
  ]) {
    const result = scanWith({ ...clean, ...worker(sql) })
    assert.equal(result.status, 0, `${sql}: ${result.stderr}`)
  }
})

const migration = (sql) => ({ 'backend/worker/migrations/0009_x.sql': `${sql};\n` })

test('the scan fails on a migration that drops or alters an append-only table or trigger (cr-8-sit1-pen-02)', () => {
  for (const sql of [
    'DROP TRIGGER audit_no_update',
    'drop trigger if exists main.entry_version_no_delete',
    'DROP TABLE audit',
    'DROP TABLE IF EXISTS "entry_version"',
    'ALTER TABLE audit RENAME TO audit_old',
    'ALTER\n  TABLE entry_version\n  DROP COLUMN body',
  ]) {
    const result = scanWith({ ...clean, ...migration(sql) })
    assert.equal(result.status, 1, sql)
    assert.match(result.stderr, /DROP or ALTER of an append-only table/, sql)
  }
})

test('the scan passes on a migration that creates them or changes other tables (cr-8-sit1-pen-02)', () => {
  for (const sql of [
    'CREATE TABLE audit (id INTEGER PRIMARY KEY) STRICT',
    'CREATE TABLE entry_version (id INTEGER PRIMARY KEY) STRICT',
    "CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END",
    "CREATE TRIGGER entry_version_no_delete BEFORE DELETE ON entry_version BEGIN SELECT RAISE(ABORT, 'no'); END",
    'DROP TABLE attempt',
    'DROP TABLE audit_export',
    'ALTER TABLE staff_account RENAME TO login',
    'DROP TRIGGER booking_check',
  ]) {
    const result = scanWith({ ...clean, ...migration(sql) })
    assert.equal(result.status, 0, `${sql}: ${result.stderr}`)
  }
})

// Change request act-reason-audit: `act_reason` (migration 0004) is append-only too.
test('the scan fails on an UPDATE or DELETE of act_reason in the Worker (cr-8)', () => {
  for (const sql of [
    'UPDATE act_reason SET reason = ?1 WHERE audit_id = ?2',
    'DELETE FROM act_reason',
    'INSERT OR REPLACE INTO main.act_reason (audit_id, reason) VALUES (?1, ?2)',
    'INSERT INTO "act_reason" (audit_id) VALUES (?1) ON CONFLICT DO UPDATE SET reason = ?2',
  ]) {
    const result = scanWith({ ...clean, ...worker(sql) })
    assert.equal(result.status, 1, sql)
    assert.match(result.stderr, /append-only table/, sql)
  }
})

test('the scan fails on a migration that drops or alters act_reason or its triggers (cr-8)', () => {
  for (const sql of [
    'DROP TABLE act_reason',
    'ALTER TABLE act_reason ADD COLUMN note TEXT',
    'DROP TRIGGER act_reason_no_update',
  ]) {
    const result = scanWith({ ...clean, ...migration(sql) })
    assert.equal(result.status, 1, sql)
    assert.match(result.stderr, /DROP or ALTER of an append-only table/, sql)
  }
})

test('the scan passes on creating, filling and reading act_reason (cr-8)', () => {
  const insert =
    "INSERT INTO act_reason (audit_id, reason) SELECT max(id), ?1 FROM audit WHERE action = 'act_start' AND actor = ?2"
  for (const files of [
    worker(insert),
    worker('SELECT reason FROM act_reason WHERE audit_id = ?1'),
    migration(
      "CREATE TABLE act_reason (audit_id INTEGER PRIMARY KEY, reason TEXT NOT NULL) STRICT;\nCREATE TRIGGER act_reason_no_delete BEFORE DELETE ON act_reason BEGIN SELECT RAISE(ABORT, 'no'); END",
    ),
  ]) {
    const result = scanWith({ ...clean, ...files })
    assert.equal(result.status, 0, result.stderr)
  }
})

const dictionary = (file, body) => ({ [`web/src/i18n/${file}`]: `export const d = ${body}\n` })

test('the scan fails on a refused word in a portal or staff string (cr-8-T9)', () => {
  const faults = {
    'a portal dictionary, English': dictionary('portal.ts', "{ fee: 'Free visit' }"),
    'a portal dictionary, Persian': dictionary('portal-fa.ts', "{ fee: 'ویزیت رایگان' }"),
    'the staff dictionary': dictionary('staff.ts', "{ a: 'کلینیک' }"),
    'a template string': dictionary('account.ts', '{ a: (n) => `${n} discounts` }'),
    'a portal key of a public dictionary': dictionary('en.ts', "{ portal: { a: 'Our clinic' } }"),
    'a staff key of a public dictionary': dictionary('forms-fa.ts', "{ staffDay: 'تخفیف' }"),
  }
  for (const [name, files] of Object.entries(faults)) {
    const result = scanWith({ ...clean, ...files })
    assert.equal(result.status, 1, name)
    assert.match(result.stderr, /refused word/, name)
  }
})

test('the scan passes on the allowed words and on public strings (cr-8-T9)', () => {
  const result = scanWith({
    ...clean,
    ...dictionary(
      'portal.ts',
      "{ free: 'No charge', a: 'Who sees this: only you', b: 'دوام', c: 'Stop' }",
    ),
    'web/src/i18n/forms-en.ts': "export const d = { nextFree: 'Next free time' }\n",
    'web/src/i18n/ar.ts': "export const d = { portal: 'free' }\n",
  })
  assert.equal(result.status, 0, result.stderr)
})

// cr-11-T11: the rules of the second review. Each is provoked, and what it must leave alone passes.
const fails = (files, pattern, name) => {
  const result = scanWith({ ...clean, ...files })
  assert.equal(result.status, 1, `expected a finding: ${name}`)
  assert.match(result.stderr, pattern, name)
}
const passes = (files, name) => {
  const result = scanWith({ ...clean, ...files })
  assert.equal(result.status, 0, `${name ?? ''}: ${result.stderr}`)
}
const html = (body, head = '') => ({
  'out/public/index.html': `<!doctype html><html><head>${head}</head><body>${body}</body></html>`,
})

test('cr-11: a separator put into a reference, number or one-time password fails', () => {
  const sources = [
    'export const a = (ref) => `${ref.slice(0, 4)} ${ref.slice(4)}`',
    'export const a = (otp) => `${otp.slice(0, 5)}-${otp.slice(5)}`',
    "export const a = (n) => n.match(/.{1,4}/g).join(' ')",
  ]
  for (const source of sources)
    fails({ 'web/src/code.ts': `${source}\n` }, /separator put into a code/, source)
  for (const element of [
    '<b class="ref">4829 1735</b>',
    '<p class="big code">۳۰۶۵ ۴۱۲۷</p>',
    '<dd lang="en" data-otp="">k7mp4 tqx9r</dd>',
    '<span class="code">482-1735</span>',
    '<b class="ref"><span>4829</span> <span>1735</span></b>',
    '<button data-copy="k7mp4 tqx9r">Copy</button>',
  ])
    fails(html(element), /separator inside a code/, element)
})

test('cr-11: a code in one run passes, as do phone numbers and postal codes', () => {
  passes(html('<b class="ref">48291735</b> <dd data-otp="">k7mp4tqx9r</dd>'))
  passes(html('<dd class="postal-code">Postal code: 1948845615</dd> <p>+98 21 2284 5812</p>'))
  passes({ 'web/src/code.ts': 'export const a = (s) => `${s.slice(0, 4)}${s.slice(4)}`\n' })
})

test('cr-11: a name retired by MK-54 or MK-57 fails on a page and in a dictionary', () => {
  for (const name of [
    'ورود بیماران',
    'Patient sign-in',
    'دخول المرضى',
    'Воридшавии беморон',
    'Dashboard',
    'Portal',
    'داشبورد',
    'پرتال',
    'پنل',
  ]) {
    fails(html(`<a href="/x/">${name}</a>`), /retired name/, name)
    fails(dictionary('patient.ts', `{ a: '${name}' }`), /retired name/, name)
  }
})

test('cr-11: the addresses and identifiers that say portal are not names', () => {
  passes(html('<a href="/portal/">Sign in</a><form class="portal"></form>'))
  passes(dictionary('patient.ts', "{ portal: { href: '/portal/', kind: 'portal' } }"))
})

const hospital =
  'dushanbe:\n  place:\n    value:\n      fa: کلینیک بین‌المللی ابن سینا\n      en: Ibn Sina International Clinic\n'

test('cr-11: a second word for the office fails in the text, title, description and alt', () => {
  const pages = {
    'the text': html('<p>Visit our clinic</p>'),
    'the title': html('', '<title>Eye Clinic</title>'),
    'the description': html('', '<meta name="description" content="مرکز کلینیک چشم">'),
    'an alternative text': html('<img src="/a.jpg" alt="درمانگاه">'),
    'the structured data': html(
      '',
      '<script type="application/ld+json">{"@type":"Physician","name":"مطب و کلینیک"}</script>',
    ),
    Arabic: html('<p>مستوصف الع\u064Aون</p>'),
    Tajik: html('<p>Клиникаи чашм</p>'),
  }
  for (const [name, files] of Object.entries(pages)) fails(files, /second word/, name)
})

test("cr-11: the hospital's configured name and the type MedicalClinic pass", () => {
  passes({
    'config/site.yaml': hospital,
    ...html(
      '<p>Ibn Sina International Clinic، کلینیک بین‌المللی ابن سینا. شهر در مرکز است.</p>',
      '<script type="application/ld+json">{"@type":["MedicalClinic","Physician"]}</script>',
    ),
  })
})

test('cr-11: physical left or right in web/src/styles fails', () => {
  for (const rule of [
    'margin-left: 4px',
    'padding-right: 4px',
    'border-left: 1px solid',
    'border-top-left-radius: 4px',
    'left: 0',
    'text-align: right',
    'float: left',
    'margin: 0 8px 0 4px',
    'inset: 0 -1px 0 auto',
    'border-radius: 0 8px 8px 0',
    'background: linear-gradient(to right, red, blue)',
  ])
    fails({ 'web/src/styles/a.css': `.a {\n  ${rule};\n}\n` }, /physical left or right/, rule)
})

test('cr-11: logical properties, symmetric shorthands and other folders pass', () => {
  passes({
    'web/src/styles/a.css': [
      '/* left: 0 */',
      '.a { margin-inline-start: 4px; inset-inline-end: 0; text-align: start }',
      '.b { margin: 0 8px; padding: 1px calc(2px + var(--x, 3px)) 4px; border-radius: 8px 8px 0 0 }',
      '.copyright { inset: 0 }',
    ].join('\n'),
    'design/src/a.css': '.a { left: 0 }\n',
  })
})

test('cr-11: design/ and content/ beside product/ are not scanned', () => {
  const job = mkdtempSync(join(tmpdir(), 'clinic-scan-job-'))
  const files = {
    'design/src/a.html': '<p>x</p>\n',
    'content/a.md': 'x.only\n',
    'product/out/public/index.html': '<p>office</p>\n',
  }
  files['design/src/a.html'] = `<p ${'sty'}le="left:0">Patient sign-in clinic</p>\n`
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(job, name)), { recursive: true })
    writeFileSync(join(job, name), text)
  }
  const result = spawnSync(process.execPath, [scan, join(job, 'product')], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
})

test('cr-11: calendar.google.com may be linked at its event address and nowhere else', () => {
  const link = `${'https'}://calendar.google.com/calendar/render?action=TEMPLATE`
  passes({ 'web/src/a.ts': `export const a = '${link}'\n`, ...html(`<a href="${link}">x</a>`) })
  for (const other of ['/calendar/embed', '/', '/calendar/renderer'])
    fails(
      { 'web/src/a.ts': `export const a = '${'https'}://calendar.google.com${other}'\n` },
      /another origin/,
      other,
    )
})

// D51: the one change to `entry_version`, in the migration and in the Worker.
const replaced = [
  'DROP TRIGGER entry_version_no_delete;',
  'CREATE TRIGGER entry_version_no_delete BEFORE DELETE ON entry_version',
  "WHEN NOT EXISTS (SELECT 1 FROM patient_erasure WHERE scope = 'all')",
  "BEGIN SELECT RAISE(ABORT, 'append-only'); END",
].join('\n')

test('cr-11: 0016 may replace the delete trigger of entry_version by a conditional one', () => {
  passes({ 'backend/worker/migrations/0016_erasure.sql': replaced })
  const bad = {
    'dropped and not replaced': 'DROP TRIGGER entry_version_no_delete;',
    'replaced without the condition': replaced.replace(/WHEN .*\n/, ''),
    'the update trigger': `${replaced};\nDROP TRIGGER entry_version_no_update;`,
    'the audit trigger': `${replaced};\nDROP TRIGGER audit_no_delete;`,
  }
  for (const [name, sql] of Object.entries(bad))
    fails({ 'backend/worker/migrations/0016_erasure.sql': sql }, /DROP or ALTER/, name)
  fails(
    { 'backend/worker/migrations/0018_x.sql': replaced },
    /DROP or ALTER/,
    'in another migration',
  )
})

test('cr-11: the erasure code may delete from entry_version, once', () => {
  const one = 'export const a = `DELETE FROM entry_version WHERE entry_id = ?1`\n'
  passes({ 'backend/worker/src/db/erase.ts': one })
  const bad = {
    'a second delete': { 'backend/worker/src/db/erase.ts': one + one.replace(' a ', ' b ') },
    'another file': { 'backend/worker/src/db/x.ts': one },
    'an update': { 'backend/worker/src/db/erase.ts': "'UPDATE entry_version SET text = 1'\n" },
    'the audit log': { 'backend/worker/src/db/erase.ts': "'DELETE FROM audit'\n" },
  }
  for (const [name, files] of Object.entries(bad)) fails(files, /append-only table/, name)
})

// The allowance covers exactly what it lists, and cannot go stale.
const allowance = (entry) => ({ 'tools/scan-allowance.yaml': `- ${entry}\n` })
const css = 'web/src/styles/a.css'
const entry = `{ rule: physical-css, file: ${css}, match: '.a { left: 0 }', task: cr-11-T0 }`

test('cr-11: an allowance covers one finding and fails when it matches nothing', () => {
  passes({ ...allowance(entry), [css]: '.a { left: 0 }\n' })
  fails({ ...allowance(entry), [css]: '.a { left: 0 }\n.a { left: 0 }\n' }, /physical/, 'twice')
  fails({ ...allowance(entry), [css]: '.a { right: 0 }\n' }, /matches nothing/, 'another line')
  fails(allowance(entry), /matches nothing.*cr-11-T0/, 'gone')
})

test('cr-11: an allowance for the built pages goes stale in the run over the builds only', () => {
  const page = allowance(
    '{ rule: code-separator, file: out/, match: code element, task: cr-11-T0 }',
  )
  passes(page, 'nothing built')
  passes({ ...page, ...html('<b class="ref">4829 1735</b>') }, 'covered')
  const built = (body) => {
    const root = mkdtempSync(join(tmpdir(), 'clinic-scan-built-'))
    const files = { ...clean, ...page, ...html(body), 'out/preview/a.html': '<p>x</p>' }
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, name)), { recursive: true })
      writeFileSync(join(root, name), text)
    }
    return spawnSync(process.execPath, [scan, '--built', root], { encoding: 'utf8' })
  }
  assert.equal(built('<b class="ref">4829 1735</b>').status, 0)
  assert.match(built('<b class="ref">48291735</b>').stderr, /matches nothing/)
})

test('cr-11: the run over the builds fails when they are missing', () => {
  const root = mkdtempSync(join(tmpdir(), 'clinic-scan-none-'))
  const result = spawnSync(process.execPath, [scan, '--built', root], { encoding: 'utf8' })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /not built/)
})

// cr-11-T134: the Worker's cache, the retired words and the cookie names of the contract.
const h = '__Ho' + 'st-'

test('cr-11-T134: a cache section in wrangler.toml fails; a comment and a header pass', () => {
  for (const toml of [
    '[cache]\nenabled = true\n',
    '[env.preview.cache]\nenabled = true\n',
    'cache = { enabled = true }\n',
    'cache.enabled = true\n',
  ])
    fails({ 'wrangler.toml': toml }, /cache section/, toml)
  fails({ 'wrangler.jsonc': '{ "cache": { "enabled": true } }\n' }, /cache section/, 'jsonc')
  passes({ 'wrangler.toml': '# [cache] stays out\n[vars]\nCACHE_NOTE = "cache"\n' })
})

test('cr-11-T134: each retired word fails outside the tests', () => {
  const words = [
    ['Forget this ', 'number'].join(''),
    'persian_' + 'if_listed',
    'last_' + 'visit',
    '{' + 'since}',
  ]
  for (const word of words) {
    fails({ 'config/words.yaml': `a: '${word}'\n` }, /retired word/, word)
    passes({ 'shared/test/a.test.ts': `export const a = '${word}'\n` }, word)
  }
  passes({ 'web/src/a.ts': 'export const a = (since: number) => `from ${since}`\n' })
})

test('cr-11-T151: the retired form key fails in the product; a line comment and a test pass', () => {
  const key = 'form_' + 'on'
  for (const [file, text] of Object.entries({
    'config/site.yaml': `abroad:\n  ${key}:\n    value: true\n`,
    'shared/src/a.ts': `export const a = { ${key}: true }\n`,
    'web/src/a.tsx': `export const a = config.abroad.${key}.value\n`,
    'out/site.config.json': `{"abroad":{"${key}":{"value":true}}}\n`,
  }))
    fails({ [file]: text }, /retired configuration key/, file)
  passes({ 'backend/src/a.ts': `  // \`abroad.${key}\` is no longer read.\n` })
  passes({ 'backend/test/a.test.ts': `export const a = 'abroad.${key}'\n` })
})

test('cr-11-T134: the cookie names of the contract pass, with and without the prefix', () => {
  for (const name of ['session', 'visit', 'number', 'prefs'])
    passes(
      {
        'backend/worker/src/a.ts': [
          `export const n = (p: boolean) => (p ? '${h}${name}' : '${name}')`,
          `export const c = '${name}=1; Path=/; HttpOnly'`,
          `export const NAME_COOKIE = '${name}'`,
        ].join('\n'),
      },
      name,
    )
})

test('cr-11-T134: a cookie name the contract does not hold fails', () => {
  const bad = {
    'the retired last visit': `export const a = '${h}last'\n`,
    'another prefixed name': `export const a = '${h}lang'\n`,
    'the secure prefix': `export const a = '__Sec${'ure'}-session'\n`,
    'the partner of a prefixed name': `export const n = p ? '${h}visit' : 'seen'\n`,
    'a Set-Cookie string': "export const a = 'last=1; Path=/; Secure'\n",
    'document.cookie': "document.cookie = 'theme=dark'\n",
    'a call': "reply.setCookie('lang', value)\n",
    'a helper': "readCookie(request, 'lang')\n",
    'a constant': "export const VISIT_COOKIE = 'last'\n",
    'a read': "export const a = request.cookies['lang']\n",
  }
  for (const [what, code] of Object.entries(bad))
    fails({ 'backend/worker/src/a.ts': code }, /cookie name/, what)
  fails({ 'deploy/a.md': `${h}last\n` }, /cookie name/, 'in a document')
})

test('cr-11-T134: the retired staff cookie is known only in the frozen Node server', () => {
  const code = `export const n = p ? '${h}staff' : 'staff'\n`
  passes({ 'backend/src/http/staff.ts': code })
  fails({ 'backend/worker/src/a.ts': code }, /cookie name/, 'in the Worker')
})
