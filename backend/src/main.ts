// The server process: reads the environment, opens the database and starts listening.
// Cycle 3 replaces `statusRenderer` with `createRenderer(outDir)` from @clinic/web (standards 2).
import { readBuiltConfig, type Lang, type Renderer } from '@clinic/shared'
import { processClock } from './clock.js'
import { openDatabase } from './db/index.js'
import { EnvError, readEnv } from './env.js'
import { createApp } from './http/app.js'
import { readManifest } from './http/manifest.js'
import { start } from './server.js'

/** Until the web renderer is wired in: a document carrying only the page's code, no wording (standards section 5). */
function statusRenderer(): Renderer {
  const doc = (lang: Lang, code: string) =>
    `<!doctype html><html lang="${lang}" dir="${lang === 'fa' ? 'rtl' : 'ltr'}"><head>` +
    `<meta charset="utf-8"><title>${code}</title></head><body><h1>${code}</h1></body></html>`
  const fa = (code: string) => () => doc('fa', code)
  return {
    booking: (_vm, lang) => doc(lang, 'booking'),
    ticket: (_vm, lang) => doc(lang, 'ticket'),
    visitIcs: () => '',
    requestForm: (_vm, lang) => doc(lang, 'request'),
    requestDone: (_vm, lang) => doc(lang, 'request-done'),
    check: (_vm, lang) => doc(lang, 'check'),
    error: (vm, lang) => doc(lang, String(vm.status)),
    staff: {
      signIn: fa('sign-in'),
      day: fa('day'),
      find: fa('find'),
      requests: fa('requests'),
      bookingForm: fa('booking-form'),
      confirm: fa('confirm'),
      edit: fa('edit'),
      closures: fa('closures'),
      week: fa('week'),
    },
  }
}

async function main(): Promise<void> {
  const env = readEnv(process.env)
  const config = readBuiltConfig(env.outDir)
  const manifest = readManifest(env.outDir)
  const db = openDatabase(env.databasePath)
  const app = await createApp({
    config,
    clock: processClock(env.fakeNow),
    db,
    renderer: statusRenderer(),
    manifest,
    logLevel: env.logLevel,
    clientHashKey: env.clientHashKey,
    trustedProxy: env.trustedProxy,
    production: env.production,
  })
  await start(app, { host: env.host, port: env.port, db })
}

main().catch((err: unknown) => {
  const line = err instanceof EnvError ? err.message : `start failed: ${String(err)}`
  process.stderr.write(`${line.split('\n')[0] ?? line}\n`)
  process.exitCode = 1
})
