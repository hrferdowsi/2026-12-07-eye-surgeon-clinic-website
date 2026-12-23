// cr-7-sit1-functional-1 (cr-7-T6 criterion 3): the guide's commands against the live database
// must not resolve `clinic` to the placeholder id of wrangler.toml. Offline: it reads the
// configuration with Wrangler's own reader and the guide's text; it runs no Wrangler command.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { unstable_readConfig } from 'wrangler'

const root = fileURLToPath(new URL('../../', import.meta.url))
const guide = readFileSync(`${root}deploy/CLOUDFLARE.md`, 'utf8')
const CONFIG = 'deploy/d1-remote.toml'
const FLAG = `-c ${CONFIG}`

/** The lines of the guide that are a `d1` command acting on the live database. */
const liveCommands = (text) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^npx wrangler d1 (execute|export|time-travel)\b/.test(line))

const faults = (text) => liveCommands(text).filter((line) => !`${line} `.includes(` ${FLAG} `))

test('the remote configuration leaves the database id for Cloudflare to look up', () => {
  const config = unstable_readConfig({ config: `${root}${CONFIG}` })
  assert.equal(config.name, 'clinic')
  // A configured id is used without asking the API; an entry here would bring the fault back.
  assert.deepEqual(config.d1_databases, [])
})

test('every live D1 command in the guide passes the remote configuration', () => {
  const commands = liveCommands(guide)
  for (const kind of ['execute', 'export', 'time-travel info', 'time-travel restore'])
    assert.ok(
      commands.some((line) => line.startsWith(`npx wrangler d1 ${kind} clinic `)),
      `no "${kind}" command in the guide`,
    )
  assert.deepEqual(faults(guide), [])
})

test('the check fails on a live command without the configuration', () => {
  const bare = 'npx wrangler d1 time-travel info clinic'
  assert.deepEqual(faults(`   ${bare}`), [bare])
  assert.deepEqual(faults(`${bare} ${FLAG}`), [])
})
