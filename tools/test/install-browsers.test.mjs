// The CI browser install: one more try after a failure, and no third. sudo, timeout and npx are
// stubs that only write down what they were asked, so nothing is installed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = new URL('../../', import.meta.url)
const script = fileURLToPath(new URL('.github/scripts/install-browsers.sh', root))

function run(failures, lockedDpkg = 0) {
  const dir = mkdtempSync(join(tmpdir(), 'install-browsers-'))
  const stub = (name, body) => {
    writeFileSync(join(dir, name), `#!/usr/bin/env bash\n${body}\n`)
    chmodSync(join(dir, name), 0o755)
  }
  // Only `sudo timeout ...` goes on; the other root commands are written down and not run.
  // dpkg answers that its lock is held as many times as `lockedDpkg` says.
  stub(
    'sudo',
    'echo "sudo $*" >>"$LOG"\n[ "$1" = timeout ] && exec "$@"\ncat >/dev/null\n[ "$1" != dpkg ] || [ "$(grep -c "^sudo dpkg" "$LOG")" -gt "$LOCKED" ]',
  )
  stub('sleep', ':')
  stub('timeout', 'shift 2\nexec "$@"')
  stub(
    'npx',
    'echo "npx $*" >>"$LOG"\nn=$(cat "$COUNT" 2>/dev/null || echo 0)\necho $((n + 1)) >"$COUNT"\n[ "$n" -ge "$FAILURES" ]',
  )
  const log = join(dir, 'log')
  const result = spawnSync('bash', [script, 'chromium', 'webkit'], {
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      LOG: log,
      COUNT: join(dir, 'count'),
      FAILURES: String(failures),
      LOCKED: String(lockedDpkg),
    },
    encoding: 'utf8',
    input: '',
  })
  const calls = existsSync(log) ? readFileSync(log, 'utf8').split('\n') : []
  rmSync(dir, { recursive: true, force: true })
  return { status: result.status, calls: calls.filter((c) => c.startsWith('npx ')), all: calls }
}

const deps = 'npx playwright install-deps chromium webkit'
const browsers = 'npx playwright install chromium webkit'

test('a browser install that works runs once', () => {
  const { status, calls, all } = run(0)
  assert.equal(status, 0)
  assert.deepEqual(calls, [deps, browsers])
  assert.ok(!all.some((c) => c.startsWith('sudo dpkg')))
})

test('a browser install that fails is tried once more', () => {
  const { status, calls, all } = run(1)
  assert.equal(status, 0)
  assert.deepEqual(calls, [deps, deps, browsers])
  assert.ok(all.includes('sudo dpkg --configure -a'))
})

test('the second try waits for the lock of a dpkg still at work', () => {
  const { status, all } = run(1, 2)
  assert.equal(status, 0)
  assert.equal(all.filter((c) => c === 'sudo dpkg --configure -a').length, 3)
})

test('a browser install that fails twice fails the step', () => {
  const { status, calls } = run(2)
  assert.notEqual(status, 0)
  assert.deepEqual(calls, [deps, deps])
})

test('every CI job that needs a browser installs it through the script', () => {
  const ci = readFileSync(new URL('.github/workflows/ci.yml', root), 'utf8')
  assert.doesNotMatch(ci, /playwright install/)
  assert.equal(ci.split('run: bash ../.github/scripts/install-browsers.sh ').length - 1, 3)
})
