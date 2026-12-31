// (cr-11, cycle 12) A run removes what its ended servers left in .wrangler/tmp, and only that.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { test } from 'node:test'
import { removeDeadWranglerTmp } from '../wrangler-tmp.mjs'

/** A process that has ended: its id is free. */
const dead = () => spawnSync(process.execPath, ['-e', '']).pid

test("the ended owner's entry goes; a living owner's and an unmarked one stay", () => {
  const root = mkdtempSync(join(tmpdir(), 'clinic-wrangler-tmp-test-'))
  try {
    const tmp = join(root, '.wrangler', 'tmp')
    const entry = (name, pid) => {
      mkdirSync(join(tmp, name), { recursive: true })
      writeFileSync(join(tmp, name, 'bundle.js'), 'x')
      if (pid !== undefined) writeFileSync(join(tmp, `${name}.pid`), String(pid))
    }
    entry('dev-dead', dead())
    entry('dev-alive', process.pid)
    entry('bundle-unmarked')
    entry('bundle-garbled', 'not a number')
    removeDeadWranglerTmp(root)
    assert.equal(existsSync(join(tmp, 'dev-dead')), false)
    assert.equal(existsSync(join(tmp, 'dev-dead.pid')), false)
    for (const kept of ['dev-alive', 'bundle-unmarked', 'bundle-garbled'])
      assert.equal(existsSync(join(tmp, kept, 'bundle.js')), true, kept)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a working copy that has none is left alone', () => {
  const root = mkdtempSync(join(tmpdir(), 'clinic-wrangler-tmp-test-'))
  try {
    removeDeadWranglerTmp(root)
    assert.equal(existsSync(join(root, '.wrangler')), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
