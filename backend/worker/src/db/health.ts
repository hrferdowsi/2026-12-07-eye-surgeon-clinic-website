// For /healthz: true when the database answers a read.
import type { D1Database } from '../bindings.js'
import { first } from './run.js'

export async function readable(db: D1Database): Promise<boolean> {
  try {
    return (await first<{ ok: number }>(db, 'SELECT 1 AS ok'))?.ok === 1
  } catch {
    return false
  }
}
