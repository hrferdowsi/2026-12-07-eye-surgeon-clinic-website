// cr-8-sit1-pen-03: a database export holds patient data. The run guide writes it outside the
// working copy, and git ignores one that lands in the repository root anyway.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))

/** --no-index: the answer of the ignore rules alone, also for a tracked file. */
const ignored = (path) =>
  spawnSync('git', ['check-ignore', '--no-index', '-q', path], { cwd: root }).status === 0

test('git ignores an export in the repository root', () => {
  assert.equal(ignored('clinic-2026-12-23.sql'), true)
})

test('git does not ignore the migrations', () => {
  const dir = 'backend/worker/migrations'
  const files = readdirSync(`${root}${dir}`).filter((name) => name.endsWith('.sql'))
  assert.ok(files.length > 0)
  for (const name of [...files, 'clinic-next.sql']) assert.equal(ignored(`${dir}/${name}`), false)
})

test('every export in the run guide is written outside the working copy', () => {
  const guide = readFileSync(`${root}deploy/CLOUDFLARE.md`, 'utf8')
  const exports = guide.split('\n').filter((line) => /wrangler d1 export .*--remote/.test(line))
  assert.ok(exports.length > 0)
  for (const line of exports) assert.match(line, /--output="\$HOME\/clinic-backups\//, line)
})
