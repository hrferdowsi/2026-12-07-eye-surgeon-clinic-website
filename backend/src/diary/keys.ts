// References and view keys (D6, D7) for bookings and requests alike.
import { randomBytes, randomInt } from 'node:crypto'
import { referenceUsed, type Db } from '../db/index.js'

/** D7: 8 digits, never starting with 0, unused by any booking or request. Call inside the
 *  transaction that inserts the row. */
export function newReference(db: Db): string {
  for (;;) {
    const reference = String(randomInt(10_000_000, 100_000_000))
    if (!referenceUsed(db, reference)) return reference
  }
}

/** 128 random bits, base64url, 22 characters (openapi.yaml `view_key`). */
export const newViewKey = (): string => randomBytes(16).toString('base64url')

/** The shape of a view key; anything else answers 404 without a lookup (rule 4). */
export const isViewKey = (value: string): boolean => /^[A-Za-z0-9_-]{22}$/.test(value)
