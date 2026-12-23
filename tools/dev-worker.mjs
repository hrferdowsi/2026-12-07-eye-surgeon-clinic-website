// `npm run dev:worker` (cr-8-T21): the Worker on this Mac with a local D1 that already holds the
// portal's test logins. After the build the npm script runs, this applies the migrations to the
// local database, seeds it (`seed:worker`, backend) with SEED_PASSWORD and STAFF_PASSWORD_KEY
// from .dev.vars, and serves with `wrangler dev --local`. Local only; nothing remote is run.
// .dev.vars is made from .dev.vars.example when there is none, so a clean clone needs no step.
// Arguments after `--` go to `wrangler dev` (for example `--port 8790`).
import { spawn, spawnSync } from 'node:child_process'
import { constants, copyFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseEnv } from 'node:util'

const PRODUCT = fileURLToPath(new URL('../', import.meta.url))
const NEEDED = ['SEED_PASSWORD', 'STAFF_PASSWORD_KEY']

/** The values of `root`/.dev.vars, the file first made from the example when it is missing. */
export function devVars(root) {
  const path = join(root, '.dev.vars')
  const made = !existsSync(path)
  if (made) copyFileSync(join(root, '.dev.vars.example'), path, constants.COPYFILE_EXCL)
  const vars = parseEnv(readFileSync(path, 'utf8'))
  const missing = NEEDED.filter((name) => !vars[name])
  if (missing.length !== 0) {
    throw new Error(`add ${missing.join(' and ')} to .dev.vars (see .dev.vars.example)`)
  }
  return { vars, made }
}

/** The three commands, in order. All use the same local database directory. */
export function commands(root, extra = []) {
  const state = join(root, '.wrangler', 'state')
  const wrangler = ['--no-install', 'wrangler']
  return [
    ['npx', [...wrangler, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', state]],
    ['npm', ['run', 'seed:worker', '-w', 'backend', '--', '--persist-to', state]],
    ['npx', [...wrangler, 'dev', '--local', '--persist-to', state, ...extra]],
  ]
}

function main() {
  const { vars, made } = devVars(PRODUCT)
  if (made) process.stdout.write('dev:worker: made .dev.vars from .dev.vars.example\n')
  const [migrate, seed, serve] = commands(PRODUCT, process.argv.slice(2))
  for (const [[command, args], env] of [
    // CI=true: Wrangler applies the local migrations without asking.
    [migrate, { ...process.env, CI: 'true' }],
    [seed, { ...process.env, ...vars }],
  ]) {
    const ran = spawnSync(command, args, { cwd: PRODUCT, stdio: 'inherit', env })
    if (ran.status !== 0) {
      process.exitCode = ran.status ?? 1
      return
    }
  }
  const server = spawn(...serve, { cwd: PRODUCT, stdio: 'inherit' })
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal))
  server.on('exit', (code) => {
    process.exitCode = code ?? 0
  })
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main()
  } catch (err) {
    process.stderr.write(`dev:worker: ${err instanceof Error ? err.message : 'failed'}\n`)
    process.exitCode = 1
  }
}
