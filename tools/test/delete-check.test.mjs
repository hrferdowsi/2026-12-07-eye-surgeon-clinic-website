// (cr-11, cycle 12) The check against deleting a path built from '..'.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { deletesAbove } from '../delete-check.mjs'

const tool = fileURLToPath(new URL('../delete-check.mjs', import.meta.url))

for (const [how, source] of [
  ['the line that emptied a working copy', "rmSync(join(dir, '..'), { recursive: true })"],
  ['kept in a variable first', "const up = join(dir, '..')\nrm(up)"],
  ['two variables away', "const up = resolve(dir, '../x')\nconst d = join(up, 'y')\nrmSync(d)"],
  ['a template', 'rmSync(`${dir}/..`)'],
  ['a string joined with +', "rmdirSync(dir + '/..')"],
  ['the promise form', "await fs.promises.rm(path.join(dir, '..'))"],
  ['an imported other name', "import { rmSync as drop } from 'node:fs'\ndrop(join(dir, '..'))"],
  ['a list', "const made = []\nmade.push(join(dir, '..'))\nfor (const d of made) rmSync(d)"],
])
  test(`refused: ${how}`, () => {
    assert.equal(deletesAbove(source).length, 1)
  })

for (const [how, source] of [
  ['the folder that was made', "const made = mkdtempSync(join(tmpdir(), 'x-'))\nrmSync(made)"],
  ['a new folder beside', "const made = mkdtempSync(join(dir, '..', 'x-'))\nrmSync(made)"],
  ['a path from the file itself', "const out = new URL('../out', import.meta.url)\nrmSync(out)"],
  ['a program run from above', "const out = run(x, { cwd: join(dir, '..') })\nrmSync(out)"],
  ['reading above', "readFileSync(join(dir, '..', 'a'))\nrmSync(dir)"],
  ['three dots in a name', "rmSync(join(dir, 'a...b'))"],
])
  test(`accepted: ${how}`, () => {
    assert.deepEqual(deletesAbove(source), [])
  })

test('the command reads the test files under a root and fails on a finding', () => {
  const root = mkdtempSync(join(tmpdir(), 'clinic-delete-check-'))
  try {
    mkdirSync(join(root, 'web', 'test'), { recursive: true })
    mkdirSync(join(root, 'web', 'src'))
    const bad = "const a = 1\nrmSync(join(dir, '..'))\n"
    writeFileSync(join(root, 'web', 'src', 'build.ts'), bad)
    writeFileSync(join(root, 'web', 'test', 'content.test.ts'), 'rmSync(made)\n')
    const check = () => spawnSync(process.execPath, [tool, root], { encoding: 'utf8' })
    assert.equal(check().status, 0)
    writeFileSync(join(root, 'web', 'test', 'content.test.ts'), bad)
    const failed = check()
    assert.equal(failed.status, 1)
    assert.match(failed.stderr, /^web\/test\/content\.test\.ts:2: /)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
