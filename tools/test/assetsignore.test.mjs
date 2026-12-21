// cr-7-T5: the .assetsignore step keeps precompressed copies and source maps out of the upload.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ASSETSIGNORE, writeAssetsIgnore } from '../assetsignore.mjs'

const script = fileURLToPath(new URL('../assetsignore.mjs', import.meta.url))

test('writes *.br, *.gz and *.map, one per line', () => {
  const dir = mkdtempSync(join(tmpdir(), 'clinic-assetsignore-'))
  const path = writeAssetsIgnore(dir)
  assert.equal(path, join(dir, '.assetsignore'))
  assert.deepEqual(readFileSync(path, 'utf8').split('\n').filter(Boolean), [
    '*.br',
    '*.gz',
    '*.map',
  ])
  assert.equal(readFileSync(path, 'utf8'), ASSETSIGNORE)
})

test('the command line writes into the directory it is given', () => {
  const dir = mkdtempSync(join(tmpdir(), 'clinic-assetsignore-'))
  const result = spawnSync(process.execPath, [script, dir], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(readFileSync(join(dir, '.assetsignore'), 'utf8'), ASSETSIGNORE)
})

test('a missing directory fails and creates nothing', () => {
  const missing = join(mkdtempSync(join(tmpdir(), 'clinic-assetsignore-')), 'nope')
  const result = spawnSync(process.execPath, [script, missing], { encoding: 'utf8' })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /run the build first/)
})

test('without an argument it follows OUT_DIR, as the build does', () => {
  const out = mkdtempSync(join(tmpdir(), 'clinic-assetsignore-'))
  mkdirSync(join(out, 'public'))
  const result = spawnSync(process.execPath, [script], {
    encoding: 'utf8',
    env: { ...process.env, OUT_DIR: out },
  })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(readFileSync(join(out, 'public', '.assetsignore'), 'utf8'), ASSETSIGNORE)
})
