// (cr-11, cycle 12) Wrangler keeps its bundles in .wrangler/tmp/<name>, each with <name>.pid
// naming the process that owns it, and removes them when that process ends by itself. A server
// that a test runner kills leaves its own behind, and Wrangler sweeps those only after a day:
// hundreds of megabytes in a busy working copy. An entry whose owner is gone is used by nobody,
// so it goes at the end of a run; one whose owner lives, of this run or another, stays.
import { readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const PRODUCT = fileURLToPath(new URL('../', import.meta.url))

function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return err.code !== 'ESRCH'
  }
}

/** Removes `<root>/.wrangler/tmp`'s entries whose owner has ended. Never fails a run. */
export function removeDeadWranglerTmp(root = PRODUCT) {
  const tmp = join(root, '.wrangler', 'tmp')
  let names
  try {
    names = readdirSync(tmp)
  } catch {
    return
  }
  for (const name of names) {
    if (!name.endsWith('.pid') || name === '.pid') continue
    try {
      const pid = Number(readFileSync(join(tmp, name), 'utf8').trim())
      if (!Number.isInteger(pid) || pid <= 0 || alive(pid)) continue
      const entry = name.slice(0, -'.pid'.length)
      if (entry !== '.' && entry !== '..')
        rmSync(join(tmp, entry), { recursive: true, force: true })
      rmSync(join(tmp, name), { force: true })
    } catch {
      /* gone meanwhile, or held: the next run takes it */
    }
  }
}
