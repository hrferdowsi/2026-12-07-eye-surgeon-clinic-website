// References and view keys (D6, D7) for bookings and requests alike (ported from
// backend/src/diary/keys.ts). A reference is checked for use inside the insert that takes it
// (db/bookings.ts, db/requests.ts); the caller draws again on a collision.
import { randomBytes, randomInt, toBase64Url } from '../bytes.js'

/** D7: 8 digits, never starting with 0. */
export const newReference = (): string => String(randomInt(10_000_000, 100_000_000))

/** 128 random bits, base64url, 22 characters (openapi.yaml `view_key`). */
export const newViewKey = (): string => toBase64Url(randomBytes(16))

/** The shape of a view key; anything else answers 404 without a lookup (rule 4). */
export const isViewKey = (value: string): boolean => /^[A-Za-z0-9_-]{22}$/.test(value)

/** Draws of a fresh reference and view key before a write gives up as a fault. */
export const KEY_TRIES = 5
