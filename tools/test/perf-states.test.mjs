// (cr-11-T135) The pages of every state, the deployment's sum and the build's cost.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { buildCost } from '../perf-build.mjs'
import {
  MOVEMENT,
  MOVEMENT_DAY,
  builtPages,
  copyStatePages,
  deployment,
  judgeBuilt,
  movementFailures,
  movementPages,
  pageOf,
  statePicks,
  stateRows,
} from '../perf-states.mjs'

function site(files) {
  const dir = mkdtempSync(join(tmpdir(), 'perf-states-'))
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), body)
  }
  return dir
}
/** Bytes that hardly compress. */
const noise = (n) => Array.from({ length: n }, () => Math.random().toString(36)[2] ?? 'x').join('')

test('type, language and state from the path', () => {
  assert.deepEqual(pageOf('/fa/'), { type: 'home', lang: 'fa', state: null, rest: '/' })
  assert.deepEqual(pageOf('/_state/ba/ar/about/'), {
    type: 'about',
    lang: 'ar',
    state: 'ba',
    rest: '/about/',
  })
  assert.equal(pageOf('/_state/b/fa/').type, 'home')
  assert.equal(pageOf('/_state/c/abroad/').type, 'abroad')
  assert.equal(pageOf('/tg/strabismus/children/').type, 'content')
})

test('one page of each state: the longest; measured from a copy, which is removed again', () => {
  const dir = site({
    'index.html': 'x',
    '_state/a/ar/about/index.html': noise(100),
    '_state/a/ar/strabismus/index.html': noise(900),
    '_state/b/en/index.html': noise(10),
  })
  try {
    const picks = statePicks(builtPages(dir))
    assert.deepEqual(
      picks.map((p) => p.path),
      ['/_state/a/ar/strabismus/', '/_state/b/en/'],
    )
    const rows = stateRows(picks)
    assert.equal(rows[0].path, '/_perf-state/a/ar/strabismus/')
    assert.equal(rows[0].key, 'state-a ar')
    const remove = copyStatePages(dir)
    assert.ok(existsSync(join(dir, '_perf-state/a/ar/strabismus/index.html')))
    remove()
    assert.ok(!existsSync(join(dir, '_perf-state')))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a state page over its limit fails; .br, .gz and .map are not of the deployment', () => {
  const dir = site({
    'index.html': 'x',
    'index.html.br': 'x',
    'index.html.gz': 'x',
    'a.js.map': 'x',
    '.assetsignore': 'x',
    '_state/a/ar/about/index.html': noise(60_000),
  })
  try {
    assert.equal(deployment(dir).files, 2)
    const printed = []
    const { failures } = judgeBuilt(dir, { seconds: 1 }, (line) => printed.push(line))
    assert.equal(failures.length, 1)
    assert.match(failures[0], /_state\/a\/ar\/about\/: HTML with CSS/)
    assert.match(printed.join('\n'), /The longest of all: \/_state\/a\/ar\/about\//)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the build cost is split by the calls on the stack', () => {
  const node = (id, functionName, url, children = []) => ({
    id,
    callFrame: { functionName, url },
    children,
  })
  const cost = buildCost({
    nodes: [
      node(1, '(root)', '', [2, 4, 6, 7]),
      node(2, 'brotliSize', 'file:///w/assets.js', [3]),
      node(3, 'processChunkSync', 'node:zlib'),
      node(4, 'write', 'file:///w/assets.js', [5]),
      node(5, 'processChunkSync', 'node:zlib'),
      node(6, 'renderDocument', 'file:///w/shell.js'),
      node(7, '(idle)', ''),
    ],
    samples: [3, 5, 6, 7, 1],
    timeDeltas: [1e6, 2e6, 3e6, 4e6, 5e6],
  })
  assert.deepEqual(cost, { weighing: 1, copies: 2, rendering: 3, waiting: 4, other: 5 })
})

test('movement: every built page in its normal state, and the day list (cr-11-T180)', () => {
  assert.deepEqual(MOVEMENT.widths, [360, 412])
  const pages = [
    { path: '/fa/', lang: 'fa', state: null },
    { path: '/en/articles/a/', lang: 'en', state: null },
    { path: '/_state/b/fa/', lang: 'fa', state: 'b' },
    { path: '/_perf-state/b/fa/', lang: 'fa', state: null },
  ]
  assert.deepEqual(movementPages(pages), [
    { path: '/fa/', lang: 'fa' },
    { path: '/en/articles/a/', lang: 'en' },
    { path: MOVEMENT_DAY, lang: 'fa', who: 'staff' },
  ])
  assert.equal(movementPages(pages, { day: false }).length, 2)
})

test('movement: a failure names the page and the width (cr-11-T180)', () => {
  const load = (path, width, cls, status = 200, at = path) => ({ path, width, cls, status, at })
  assert.deepEqual(movementFailures([load('/a/', 360, 0.1), load('/a/', 412, 0)], 'filled'), [])
  assert.deepEqual(
    movementFailures(
      [load('/a/', 412, 0.2112), load('/b/', 360, 0, 404), load('/c/', 360, 0, 200, '/sign-in/')],
      'shipped',
    ),
    [
      'movement (shipped): /a/ at 412 px: layout shift 0.211 over 0.1',
      'movement (shipped): /b/ at 360 px: not measured, answers 404 at /b/',
      'movement (shipped): /c/ at 360 px: not measured, answers 200 at /sign-in/',
    ],
  )
})
