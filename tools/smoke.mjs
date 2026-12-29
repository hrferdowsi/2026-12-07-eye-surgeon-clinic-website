#!/usr/bin/env node
// The served-site smoke test (T3; cr-11-T10): the Worker on the real build, in Wrangler's local
// mode, answers the home pages with the policy built from the manifest, and /healthz and the
// booking page answer. Run after `npm run build`. Uses a scratch local database.
import { readFileSync } from 'node:fs'
import { startWorker } from './worker-server.mjs'

const manifest = JSON.parse(readFileSync('out/manifest.json', 'utf8'))
const { base, stop } = await startWorker()
const failures = []
const get = (path) => fetch(base + path, { redirect: 'manual' })

try {
  for (const path of ['/', '/fa/', '/en/']) {
    const res = await get(path)
    if (res.status !== 200) failures.push(`${path} answered ${String(res.status)}`)
    const policy = res.headers.get('content-security-policy') ?? ''
    for (const h of [...manifest.csp.styleHashes, ...manifest.csp.scriptHashes]) {
      if (!policy.includes(`'sha256-${h}'`))
        failures.push(`${path}: the policy lacks the manifest hash ${h}`)
    }
    if (!(await res.text()).includes('<style>')) failures.push(`${path}: no inlined stylesheet`)
  }
  for (const path of ['/healthz', '/booking/']) {
    const res = await get(path)
    if (res.status !== 200) failures.push(`${path} answered ${String(res.status)}`)
  }
} finally {
  await stop()
}

if (failures.length > 0) {
  console.error(`smoke: ${failures.join('; ')}`)
  process.exit(1)
}
console.log('smoke: home pages, policy, health and booking ok on the Worker')
