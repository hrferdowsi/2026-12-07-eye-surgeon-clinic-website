// Prepared statements are made once per connection and reused.
import type BetterSqlite3 from 'better-sqlite3'

/** Wraps `make` so it runs once per connection; later calls return the same statements. */
export function perConnection<T>(
  make: (db: BetterSqlite3.Database) => T,
): (db: BetterSqlite3.Database) => T {
  const cache = new WeakMap<BetterSqlite3.Database, T>()
  return (db) => {
    let made = cache.get(db)
    if (made === undefined) {
      made = make(db)
      cache.set(db, made)
    }
    return made
  }
}
