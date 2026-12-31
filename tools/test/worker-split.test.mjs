// (cr-11-T168) CI runs backend's Node tests and the Worker's apart. The two root scripts must run,
// together, what `npm test -w backend` runs, so that a step added there is not lost in CI.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const root = new URL('../../', import.meta.url)
const file = (path) => readFileSync(new URL(path, root), 'utf8')
const { scripts } = JSON.parse(file('package.json'))
const backend = JSON.parse(file('backend/package.json')).scripts

test('the two CI scripts are the steps of the backend tests, none left out', () => {
  assert.equal(
    backend.test,
    'tsc -b tsconfig.build.json && vitest run && vitest run -c worker/vitest.config.ts',
  )
  assert.match(scripts['test:unit:node'], /'tsc -b tsconfig\.build\.json && vitest run'/)
  assert.match(scripts['test:unit:worker'], /vitest run -c worker\/vitest\.config\.ts$/)
  assert.equal(scripts['test:unit:rest'], 'npm run test:unit:node && npm run test:unit:worker')
})

test('CI runs both, the Worker in every part it names', () => {
  const ci = file('.github/workflows/ci.yml')
  assert.match(ci, /run: npm run test:unit:node$/m)
  const job = ci.slice(ci.indexOf('\n  test-unit-worker:'), ci.indexOf('\n  test-unit-web:'))
  assert.match(job, /shard: \['1\/2', '2\/2'\]/)
  assert.match(job, /run: npm run test:unit:worker -- --shard=\$\{\{ matrix\.shard \}\}$/m)
})
