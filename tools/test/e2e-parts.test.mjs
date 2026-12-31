// The parts of the end-to-end job (cr-11-T173): together they run every test once.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { cut, specFiles, times } from '../e2e-parts.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8')
const job = ci.slice(ci.indexOf('\n  e2e:\n'), ci.indexOf('\n  audit-perf:\n'))
const shards = [...job.matchAll(/'(\d+)\/(\d+)'/g)].map((m) => [Number(m[1]), Number(m[2])])

/** The tests Playwright would run, as its list prints them. No server or browser is started. */
function list(args) {
  const run = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8' })
  assert.equal(run.status, 0, run.stdout + run.stderr)
  return run.stdout.split('\n').filter((line) => line.startsWith('  ['))
}

test('ci.yml runs every part, each once', () => {
  assert.ok(shards.length > 1)
  assert.deepEqual(
    shards,
    shards.map((_, i) => [i + 1, shards.length]),
  )
  assert.match(
    job,
    /run: node tools\/e2e-parts\.mjs \$\{\{ matrix\.shard \}\} --output=e2e-results\n/,
  )
})

test('a failed part uploads the results from where it wrote them (cr-11-T173)', () => {
  assert.match(
    job,
    /- if: failure\(\)\n\s+uses: actions\/upload-artifact@[0-9a-f]{40} [^\n]*\n(\s+[^\n]*\n)*?\s+path: e2e-results\n\s+retention-days: 7\n/,
  )
})

test('a new spec file goes into a part although it has no time yet', () => {
  const parts = cut(['a.spec.ts', 'b.spec.ts', 'new.spec.ts'], { 'a.spec.ts': 9 }, 2)
  assert.deepEqual(parts.flatMap((p) => p.files).sort(), ['a.spec.ts', 'b.spec.ts', 'new.spec.ts'])
})

test('the parts together hold every test of the suite once', () => {
  const whole = list(['node_modules/@playwright/test/cli.js', 'test', '-c', 'e2e', '--list'])
  const parts = shards.flatMap(([i, n]) => list(['tools/e2e-parts.mjs', `${i}/${n}`, '--list']))
  assert.ok(whole.length > 2000)
  assert.deepEqual(parts.sort(), whole.sort())
  assert.equal(
    cut(specFiles(), times(), shards.length).flatMap((p) => p.files).length,
    specFiles().length,
  )
})
