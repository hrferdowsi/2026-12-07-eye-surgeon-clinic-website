// For the seed command only (B13): empties the diary so a scenario is written from nothing.
import type { Db } from './open.js'

/** Deletes every request, booking, closure and attempt. Staff accounts and sessions stay. */
export function clearDiary(db: Db): void {
  db.exec('DELETE FROM request; DELETE FROM booking; DELETE FROM closure; DELETE FROM attempt;')
}
