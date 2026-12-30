// The CI browser install: the downloads have one more try, and only they are ever stopped. sudo,
// timeout and npx are stubs that write down what they were asked, so nothing is installed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = new URL('../../', import.meta.url)
const script = fileURLToPath(new URL('.github/scripts/install-browsers.sh', root))

// The npx calls number `failFrom` to `failFrom + failures - 1` (counted from 0) fail.
function run(failures, failFrom = 0) {
  const dir = mkdtempSync(join(tmpdir(), 'install-browsers-'))
  const stub = (name, body) => {
    writeFileSync(join(dir, name), `#!/usr/bin/env bash\n${body}\n`)
    chmodSync(join(dir, name), 0o755)
  }
  // `sudo timeout` and `sudo env` go on; the other root commands are written down and not run.
  stub(
    'sudo',
    'echo "sudo $*" >>"$LOG"\n[ "$1" = timeout ] || [ "$1" = env ] && exec "$@"\ncat >/dev/null',
  )
  stub('timeout', 'echo "timeout $2" >>"$LOG"\nshift 2\nexec "$@"')
  stub(
    'npx',
    'echo "npx $*" >>"$LOG"\nn=$(cat "$COUNT" 2>/dev/null || echo 0)\necho $((n + 1)) >"$COUNT"\n[ "$n" -lt "$FROM" ] || [ "$n" -ge $((FROM + FAILURES)) ]',
  )
  const log = join(dir, 'log')
  const result = spawnSync('bash', [script, 'chromium', 'webkit'], {
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      LOG: log,
      COUNT: join(dir, 'count'),
      FAILURES: String(failures),
      FROM: String(failFrom),
    },
    encoding: 'utf8',
    input: '',
  })
  const all = existsSync(log) ? readFileSync(log, 'utf8').split('\n') : []
  rmSync(dir, { recursive: true, force: true })
  return { status: result.status, calls: all.filter((c) => c.startsWith('npx ')), all }
}

const deps = 'npx playwright install-deps chromium webkit'
const browsers = 'npx playwright install chromium webkit'
const onlyDownload = '/etc/apt/apt.conf.d/99ci-download-only'

test('the packages are downloaded under a limit, then installed without one', () => {
  const { status, calls, all } = run(0)
  assert.equal(status, 0)
  assert.deepEqual(calls, [deps, deps, browsers])
  const at = (start) => all.findIndex((c) => c.startsWith(start))
  const removed = at(`sudo rm -f ${onlyDownload}`)
  assert.ok(at(`sudo tee ${onlyDownload}`) < at('sudo timeout'))
  assert.ok(at('sudo timeout') < removed)
  assert.ok(removed < at('sudo env'))
  assert.equal(all.filter((c) => c.startsWith('timeout ')).length, 2)
})

test('a download of packages that fails is tried once more', () => {
  const { status, calls } = run(1)
  assert.equal(status, 0)
  assert.deepEqual(calls, [deps, deps, deps, browsers])
})

test('a download of packages that fails twice fails the step and installs nothing', () => {
  const { status, calls, all } = run(2)
  assert.notEqual(status, 0)
  assert.deepEqual(calls, [deps, deps])
  assert.ok(!all.some((c) => c.startsWith('sudo env')))
})

test('a download of browsers that fails is tried once more', () => {
  const { status, calls } = run(1, 2)
  assert.equal(status, 0)
  assert.deepEqual(calls, [deps, deps, browsers, browsers])
})

test('every CI job that needs a browser installs it through the script', () => {
  const ci = readFileSync(new URL('.github/workflows/ci.yml', root), 'utf8')
  assert.doesNotMatch(ci, /playwright install/)
  assert.equal(ci.split('run: bash ../.github/scripts/install-browsers.sh ').length - 1, 3)
})
