// The deploy guide names the same password length as the code (cr-11-arch-8).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test('deploy/CLOUDFLARE.md: every "at least N characters" is the shared PASSWORD_MIN', () => {
  const min = /export const PASSWORD_MIN = (\d+)/.exec(read('shared/src/cr11-types.ts'))?.[1]
  assert.ok(min, 'PASSWORD_MIN was not found')
  const said = [...read('deploy/CLOUDFLARE.md').matchAll(/at\s+least\s+(\d+)\s+characters/g)]
  assert.ok(said.length > 0, 'the guide no longer names the length')
  assert.deepEqual(
    said.map((m) => m[1]),
    said.map(() => min),
  )
})
