// (cr-11-T167) The run's temporary folder is gone when the run ends, also when it fails.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const root = new URL('../../', import.meta.url)
const register = new URL('../run-tmp.mjs', import.meta.url).href

/** Runs `code` as a new run of tests whose system temporary directory is `system`. */
function run(system, code) {
  const env = { ...process.env, TMPDIR: system }
  delete env.CLINIC_RUN_TMP
  delete env.KEEP_TMP
  return spawnSync(process.execPath, ['--import', register, '--input-type=module', '-e', code], {
    env,
    encoding: 'utf8',
  })
}

const leaveOne = `
  import { mkdtempSync } from 'node:fs'
  import { tmpdir } from 'node:os'
  process.stdout.write(mkdtempSync(tmpdir() + '/left-'))
`

for (const [how, end, status] of [
  ['passes', '', 0],
  ['fails', 'throw new Error("seeded failure")', 1],
])
  test(`what a run makes in the temporary directory is removed when it ${how}`, () => {
    const system = mkdtempSync(join(tmpdir(), 'clinic-run-test-'))
    try {
      const result = run(system, leaveOne + end)
      assert.equal(result.status, status, result.stderr)
      assert.match(result.stdout, /clinic-run-[^/]+\/left-/)
      assert.deepEqual(readdirSync(system), [])
    } finally {
      rmSync(system, { recursive: true, force: true })
    }
  })

test('every runner of the tests takes the run folder', () => {
  const file = (path) => readFileSync(new URL(path, root), 'utf8')
  for (const config of [
    'web/vitest.config.ts',
    'web/playwright.config.ts',
    'shared/vitest.config.ts',
    'e2e/playwright.config.ts',
  ])
    assert.match(file(config), /^import '\.\.\/tools\/run-tmp\.mjs'$/m, config)
  const { scripts } = JSON.parse(file('package.json'))
  for (const [name, script] of Object.entries(scripts))
    for (const call of script.match(/node [^&]*--test\b[^&]*/g) ?? [])
      assert.match(call, /--import \.\/tools\/run-tmp\.mjs /, name)
})
