// Listening and clean shutdown (standards section 11 item 3): on SIGTERM or SIGINT stop accepting,
// finish the requests in flight, close the database (checkpointing the write-ahead file), exit 0.
import type { AddressInfo } from 'node:net'
import type { FastifyInstance } from 'fastify'
import { closeDatabase, type Db } from './db/index.js'
import { everyDay } from './jobs/index.js'

/** Past this the process gives up waiting and exits 1 (the limit is 10 s). */
const SHUTDOWN_LIMIT_MS = 9_000

export interface Listening {
  port: number
  /** Stops as a signal would; resolves when the server and the database are closed. */
  stop(): Promise<void>
}

export async function start(
  app: FastifyInstance,
  options: { host: string; port: number; db: Db; daily?: () => void },
): Promise<Listening> {
  await app.listen({ host: options.host, port: options.port })
  const { daily } = options
  const jobs =
    daily === undefined
      ? null
      : everyDay(daily, (err: unknown) => {
          app.log.error({ err }, 'daily job failed')
        })
  let stopping: Promise<void> | null = null
  const stop = () => {
    stopping ??= (async () => {
      jobs?.stop()
      const limit = setTimeout(() => {
        app.log.error('shutdown took too long')
        process.exit(1)
      }, SHUTDOWN_LIMIT_MS)
      limit.unref()
      // A keep-alive connection whose request finishes after close began would otherwise stay
      // open until its idle timeout; close each one as soon as it falls idle.
      const sweep = setInterval(() => {
        app.server.closeIdleConnections()
      }, 50)
      try {
        await app.close()
      } finally {
        clearInterval(sweep)
        closeDatabase(options.db)
        clearTimeout(limit)
      }
    })()
    return stopping
  }
  const onSignal = (signal: NodeJS.Signals) => {
    app.log.info({ signal }, 'stopping')
    stop().catch((err: unknown) => {
      app.log.error({ err }, 'shutdown failed')
      process.exitCode = 1
    })
  }
  process.once('SIGTERM', onSignal)
  process.once('SIGINT', onSignal)
  const address: AddressInfo | string | null = app.server.address()
  return {
    port: typeof address === 'object' && address !== null ? address.port : options.port,
    stop,
  }
}
