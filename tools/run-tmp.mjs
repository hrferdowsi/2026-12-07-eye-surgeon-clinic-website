// (cr-11-T167) One temporary folder for a run of tests. Importing this file makes it, points
// TMPDIR (what os.tmpdir() answers) at it for this process and every program it starts, and
// removes it, with all inside, when this process ends, its tests passed or not. A process started
// by one that has done this already does nothing. KEEP_TMP=1 keeps the folder, to look into a
// failure. A run that is killed outright leaves one `clinic-run-*` folder behind. At the same
// moment the run removes what its ended servers left in .wrangler/tmp (tools/wrangler-tmp.mjs).
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { removeDeadWranglerTmp } from './wrangler-tmp.mjs'

if (!process.env.CLINIC_RUN_TMP) {
  const dir = mkdtempSync(join(tmpdir(), 'clinic-run-'))
  process.env.CLINIC_RUN_TMP = dir
  process.env.TMPDIR = dir
  process.on('exit', () => {
    removeDeadWranglerTmp()
    if (process.env.KEEP_TMP) process.stderr.write(`kept: ${dir}\n`)
    else rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  })
}
