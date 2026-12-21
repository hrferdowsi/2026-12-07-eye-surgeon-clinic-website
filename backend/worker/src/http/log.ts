// One JSON line per event, at the levels of the Node server's logger (R37a: the request line holds
// the method, the route pattern, the status and the duration; never the path, the query, the
// address or a body value). The sink is the Workers console unless a test gives its own.

const LEVELS = { trace: 10, debug: 20, info: 30, warn: 40, error: 50, fatal: 60 } as const
type Level = keyof typeof LEVELS

export type Sink = (line: string, level: number) => void

export interface Log {
  debug(fields: Record<string, unknown>, msg: string): void
  info(fields: Record<string, unknown>, msg: string): void
  error(fields: Record<string, unknown>, msg: string): void
}

/** The Workers console: errors to console.error, the rest to console.info. */
export const consoleSink: Sink = (line, level) => {
  if (level >= LEVELS.error) console.error(line)
  else console.info(line)
}

/** LOG_LEVEL (standards section 4): a level name or `silent`; info when unset or unknown. */
export function threshold(value: string | undefined): number {
  if (value === 'silent') return Infinity
  return value !== undefined && value in LEVELS ? LEVELS[value as Level] : LEVELS.info
}

export function logger(sink: Sink, min: number, reqId: string): Log {
  const at =
    (level: Level) =>
    (fields: Record<string, unknown>, msg: string): void => {
      const n = LEVELS[level]
      if (n >= min) sink(JSON.stringify({ level: n, reqId, ...fields, msg }), n)
    }
  return { debug: at('debug'), info: at('info'), error: at('error') }
}

/** An error as the log holds it: its name, message and stack (never sent to the client). */
export function errorFields(err: unknown): Record<string, unknown> {
  return err instanceof Error
    ? { type: err.name, message: err.message, stack: err.stack }
    : { type: typeof err, message: String(err) }
}
