// The built site (out/) served by the Worker in Wrangler's local mode, for the smoke test and the
// performance budget (cr-11-T10, architecture D54). A scratch local D1 per call; no Cloudflare
// account, no token, no remote command. `npm run build` comes first: the Worker bundles out/.
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { removeDeadWranglerTmp } from './wrangler-tmp.mjs'

const PRODUCT = fileURLToPath(new URL('../', import.meta.url))
const WRANGLER = ['--no-install', 'wrangler']

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })

/** Starts `wrangler dev --local` on free ports and resolves when /healthz answers. `vars`: more
 *  `--var` values ("NAME:value"); `prepare` is given the database's directory after the
 *  migrations and before the server starts. */
export async function startWorker({ vars = [], prepare } = {}) {
  const persist = mkdtempSync(join(tmpdir(), 'clinic-worker-'))
  const env = {
    ...process.env,
    WRANGLER_SEND_METRICS: 'false',
    WRANGLER_HIDE_BANNER: 'true',
    CI: 'true',
  }
  const migrated = spawnSync(
    'npx',
    [...WRANGLER, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', persist],
    { cwd: PRODUCT, env, stdio: ['ignore', 'ignore', 'inherit'] },
  )
  if (migrated.status !== 0) throw new Error('worker-server: the migrations did not apply')
  prepare?.(persist)
  const port = await freePort()
  const child = spawn(
    'npx',
    [
      ...WRANGLER,
      ...['dev', '--local', '--ip', '127.0.0.1', '--port', String(port)],
      ...['--inspector-port', String(await freePort()), '--persist-to', persist],
      ...['--var', 'ENVIRONMENT:development', '--var', 'LOG_LEVEL:warn'],
      ...vars.flatMap((v) => ['--var', v]),
    ],
    // Its own process group: `wrangler dev` has children (workerd) that must stop with it.
    { cwd: PRODUCT, env, stdio: ['ignore', 'ignore', 'inherit'], detached: true },
  )
  const exited = new Promise((resolve) => child.once('exit', resolve))
  const signal = () => {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      /* already gone */
    }
  }
  // A failed check may end the caller with process.exit; the server must not outlive it.
  process.once('exit', signal)
  const stop = async () => {
    signal()
    await exited
    process.removeListener('exit', signal)
    rmSync(persist, { recursive: true, force: true })
    removeDeadWranglerTmp(PRODUCT)
  }
  const base = `http://127.0.0.1:${port}`
  for (let i = 0; i < 600 && child.exitCode === null; i++) {
    try {
      if ((await fetch(`${base}/healthz`)).ok) return { base, stop }
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  await stop()
  throw new Error('worker-server: the Worker did not answer /healthz')
}
