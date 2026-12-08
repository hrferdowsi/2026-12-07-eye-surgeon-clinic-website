// The server process: reads the environment, opens the database, wires the web renderer and starts
// listening. The only backend module that imports @clinic/web (standards section 2).
import { readBuiltConfig } from '@clinic/shared'
import { createRenderer } from '@clinic/web'
import { processClock } from './clock.js'
import { openDatabase } from './db/index.js'
import { EnvError, readEnv } from './env.js'
import { createApp } from './http/app.js'
import { readManifest } from './http/manifest.js'
import { cleanup } from './jobs/index.js'
import { start } from './server.js'

async function main(): Promise<void> {
  const env = readEnv(process.env)
  const config = readBuiltConfig(env.outDir)
  const manifest = readManifest(env.outDir)
  const db = openDatabase(env.databasePath)
  const clock = processClock(env.fakeNow)
  const app = await createApp({
    config,
    clock,
    db,
    renderer: createRenderer(env.outDir),
    manifest,
    logLevel: env.logLevel,
    clientHashKey: env.clientHashKey,
    trustedProxy: env.trustedProxy,
    production: env.production,
  })
  await start(app, {
    host: env.host,
    port: env.port,
    db,
    // R37: the clean-up runs daily; only counts are logged.
    daily: () => {
      app.log.info(cleanup(db, config, clock), 'cleanup')
    },
  })
}

main().catch((err: unknown) => {
  const line = err instanceof EnvError ? err.message : `start failed: ${String(err)}`
  process.stderr.write(`${line.split('\n')[0] ?? line}\n`)
  process.exitCode = 1
})
