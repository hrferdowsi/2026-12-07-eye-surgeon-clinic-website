#!/usr/bin/env node
// The served-site smoke test (T3): the real server on the real build answers the two home pages
// with the policy built from the manifest, answers /healthz, and stops cleanly on SIGTERM.
// Run after `npm run build`. Uses a scratch database; never touches data/.
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const port = String(40_000 + Math.floor(Math.random() * 20_000))
const base = `http://127.0.0.1:${port}`
const scratch = mkdtempSync(join(tmpdir(), 'clinic-smoke-'))
const manifest = JSON.parse(readFileSync('out/manifest.json', 'utf8'))
const server = spawn(process.execPath, ['backend/dist/main.js'], {
  env: {
    ...process.env,
    NODE_ENV: 'test',
    HOST: '127.0.0.1',
    PORT: port,
    OUT_DIR: 'out',
    DATABASE_PATH: join(scratch, 'smoke.db'),
    BACKUP_DIR: join(scratch, 'backups'),
    LOG_LEVEL: 'warn',
  },
  stdio: ['ignore', 'inherit', 'inherit'],
})
const exited = new Promise((resolve) => server.on('exit', (code) => resolve(code)))

function fail(message) {
  console.error(`smoke: ${message}`)
  server.kill('SIGKILL')
  process.exit(1)
}

async function get(path) {
  for (let i = 0; i < 50; i++) {
    try {
      return await fetch(base + path, { redirect: 'manual' })
    } catch {
      await new Promise((r) => setTimeout(r, 100))
    }
  }
  return fail(`no answer on ${path}`)
}

for (const path of ['/', '/en/']) {
  const res = await get(path)
  if (res.status !== 200) fail(`${path} answered ${String(res.status)}`)
  const policy = res.headers.get('content-security-policy') ?? ''
  for (const h of [...manifest.csp.styleHashes, ...manifest.csp.scriptHashes]) {
    if (!policy.includes(`'sha256-${h}'`)) fail(`${path}: the policy lacks the manifest hash ${h}`)
  }
  if (!(await res.text()).includes('<style>')) fail(`${path}: no inlined stylesheet`)
}
const health = await get('/healthz')
if (health.status !== 200) fail(`/healthz answered ${String(health.status)}`)

server.kill('SIGTERM')
const code = await exited
if (code !== 0) fail(`exit code ${String(code)} after SIGTERM`)
console.log('smoke: home pages, policy, health and shutdown ok')
