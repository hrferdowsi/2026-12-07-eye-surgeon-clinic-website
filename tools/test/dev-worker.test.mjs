// cr-8-T21: what `npm run dev:worker` reads and runs before it serves.
import assert from 'node:assert/strict'
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { commands, devVars } from '../dev-worker.mjs'

const example = fileURLToPath(new URL('../../.dev.vars.example', import.meta.url))

function clone() {
  const root = mkdtempSync(join(tmpdir(), 'clinic-dev-worker-'))
  copyFileSync(example, join(root, '.dev.vars.example'))
  return root
}

test('a clean clone gets .dev.vars from the example, with the values the seed needs', () => {
  const root = clone()
  const { vars, made } = devVars(root)
  assert.equal(made, true)
  assert.equal(vars.ENVIRONMENT, 'development')
  assert.ok(vars.SEED_PASSWORD)
  assert.ok(vars.STAFF_PASSWORD_KEY)
  assert.equal(readFileSync(join(root, '.dev.vars'), 'utf8'), readFileSync(example, 'utf8'))
})

test('an existing .dev.vars is kept, and one without SEED_PASSWORD is refused by name', () => {
  const root = clone()
  writeFileSync(join(root, '.dev.vars'), 'STAFF_PASSWORD_KEY=abc\n')
  assert.throws(() => devVars(root), /add SEED_PASSWORD to \.dev\.vars/)
  assert.equal(readFileSync(join(root, '.dev.vars'), 'utf8'), 'STAFF_PASSWORD_KEY=abc\n')
})

test('migrations, then the seed, then the server, all local and on one database', () => {
  const list = commands('/repo', ['--port', '8790']).map(([c, args]) => [c, ...args].join(' '))
  assert.match(list[0], /wrangler d1 migrations apply DB --local/)
  assert.match(list[1], /^npm run seed:worker -w backend --/)
  assert.match(list[2], /wrangler dev --local .*--port 8790$/)
  for (const line of list) {
    assert.ok(line.includes(`--persist-to ${join('/repo', '.wrangler', 'state')}`), line)
    assert.ok(!line.includes('--remote'), line)
  }
})
