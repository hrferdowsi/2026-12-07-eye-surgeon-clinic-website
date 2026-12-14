// `npm run build -w web` after tsc: the static build into OUT_DIR from SITE_CONFIG (standards
// section 4). Relative values are taken from the product root, where the root build runs.
import { isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSite } from './build.js'

const productRoot = fileURLToPath(new URL('../../../', import.meta.url))
const fromRoot = (value: string) => (isAbsolute(value) ? value : join(productRoot, value))

function env(name: string, fallback: string): string {
  const value = process.env[name]
  return value === undefined || value === '' ? fallback : value
}

// (cr-4-T8, standards 4) SW_KILL=1 writes the service worker that removes itself.
function swKill(): boolean {
  const value = process.env.SW_KILL ?? ''
  if (value !== '' && value !== '0' && value !== '1')
    throw new Error(`SW_KILL must be 1, 0 or unset, not ${JSON.stringify(value)}`)
  return value === '1'
}

try {
  const result = await buildSite({
    swKill: swKill(),
    productRoot,
    configPath: fromRoot(env('SITE_CONFIG', 'config/site.yaml')),
    outDir: fromRoot(env('OUT_DIR', 'out')),
  })
  process.stdout.write(`${result.report}\n`)
} catch (error) {
  process.stderr.write(`build failed: ${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
}
