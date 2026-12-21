// cr-7-T2 (standards 13f): the Worker's import graph, walked from its sources, holds no Fastify,
// better-sqlite3, yaml or node: import, and reaches only the node-free entries of the workspace
// packages. Modelled on web/test/renderer-core.test.ts, with a control case. A type-only import is
// erased at build time (verbatimModuleSyntax), so it is not followed.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const worker = fileURLToPath(new URL('../', import.meta.url))
const backend = join(worker, '..')
const product = join(backend, '..')
const pure = join(backend, 'src', 'pure.ts')

/** The workspace entries the Worker may import; @clinic/backend/pure is followed into its source. */
const ALLOWED = ['@clinic/shared/core', '@clinic/web/renderer', '@clinic/backend/pure']
const FORBIDDEN =
  /^(node:|fastify|@fastify\/|better-sqlite3|yaml$|yaml\/|fs$|path$|crypto$|net$|url$)/

/** Module specifiers a TypeScript source loads at run time: imports and re-exports that are not
 *  `import type` or `export type`, side-effect imports, and dynamic imports with a literal. */
function specifiers(ts: string): string[] {
  const found: string[] = []
  for (const m of ts.matchAll(
    /^\s*(import|export)(\s[^'"]*?\s|\s*\*\s*)from\s*['"]([^'"]+)['"]/gm,
  )) {
    if (!/^\s*type\s/.test(m[2] ?? '')) found.push(m[3] ?? '')
  }
  for (const m of ts.matchAll(/^\s*import\s*['"]([^'"]+)['"]/gm)) found.push(m[1] ?? '')
  for (const m of ts.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) found.push(m[1] ?? '')
  return found
}

interface Edge {
  from: string
  spec: string
}

/** Walks from `entries`: relative imports followed (`.js` names the `.ts` source; `.json` files
 *  are data and end there), @clinic/backend/pure followed into backend/src/pure.ts, every other
 *  bare specifier recorded and not followed. */
function walk(entries: string[]): { files: string[]; bare: Edge[] } {
  const seen = new Set<string>()
  const bare: Edge[] = []
  const queue = [...entries]
  for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
    if (seen.has(file)) continue
    seen.add(file)
    for (const spec of specifiers(readFileSync(file, 'utf8'))) {
      if (spec.startsWith('.')) {
        if (spec.endsWith('.json')) bare.push({ from: relative(product, file), spec })
        else queue.push(join(dirname(file), spec.replace(/\.js$/, '.ts')))
      } else {
        bare.push({ from: relative(product, file), spec })
        if (spec === '@clinic/backend/pure') queue.push(pure)
      }
    }
  }
  return { files: [...seen], bare }
}

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith('.ts'))
    .map((e) => join(e.parentPath, e.name))

describe('cr-7-T2: the Worker loads no Node-only module', () => {
  const graph = walk(sources(join(worker, 'src')))

  it('walks the Worker and the shared backend modules it imports', () => {
    const rel = graph.files.map((f) => relative(product, f))
    expect(rel).toContain('backend/worker/src/index.ts')
    expect(rel).toContain('backend/worker/src/db/bookings.ts')
    expect(rel).toContain('backend/src/pure.ts')
    expect(rel).toContain('backend/src/diary/grid.ts')
    expect(rel).toContain('backend/src/http/path-rules.ts')
    // grid.ts and rows.ts import only types from backend/src/db: erased, so not followed.
    expect(rel.filter((f) => f.startsWith('backend/src/db/'))).toEqual([])
  })

  it('no file in the graph imports fastify, better-sqlite3, yaml or a node: module', () => {
    expect(graph.bare.filter((e) => FORBIDDEN.test(e.spec))).toEqual([])
  })

  it('package imports are only the node-free entries; JSON only from the build output', () => {
    const outside = graph.bare.filter((e) =>
      e.spec.endsWith('.json')
        ? !/^(\.\.\/)+out\/[a-z.-]+\.json$/.test(e.spec)
        : !ALLOWED.includes(e.spec),
    )
    expect(outside).toEqual([])
  })

  it('no Worker source uses a Node global (Buffer, process, require, __dirname)', () => {
    const uses = sources(join(worker, 'src')).filter((f) =>
      /\b(Buffer\.|process\.|require\(|__dirname|__filename|setImmediate\()/.test(
        readFileSync(f, 'utf8'),
      ),
    )
    expect(uses.map((f) => relative(product, f))).toEqual([])
  })

  it('control: the same walk finds node: and better-sqlite3 where they are (the Node server)', () => {
    const node = walk([
      join(backend, 'src', 'http', 'paths.ts'),
      join(backend, 'src', 'db', 'open.ts'),
    ])
    const specs = node.bare.map((e) => e.spec)
    expect(specs).toEqual(expect.arrayContaining(['node:fs', 'better-sqlite3']))
    expect(node.bare.filter((e) => FORBIDDEN.test(e.spec)).length).toBeGreaterThan(0)
  })
})

/** Type-checks `code` as a Worker source would be: a file beside worker/src, under a tsconfig that
 *  extends worker/tsconfig.json. Returns tsc's exit code and output. */
function typecheckAsWorker(code: string): { status: number | null; output: string } {
  const dir = mkdtempSync(join(worker, '.probe-'))
  try {
    writeFileSync(join(dir, 'probe.ts'), code)
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({ extends: '../tsconfig.json', include: ['probe.ts'] }),
    )
    const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc')
    const run = spawnSync(process.execPath, [tsc, '-p', join(dir, 'tsconfig.json')], {
      encoding: 'utf8',
    })
    return { status: run.status, output: run.stdout + run.stderr }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('cr-7-T4 (change request backend-pure-types): no Node types reach the Worker', () => {
  const IMPORTS = "import { gridOf, bookingRowVM } from '@clinic/backend/pure'\n"
  const USES = 'export const used = [gridOf, bookingRowVM]\n'

  it('a Worker source that imports @clinic/backend/pure and uses Buffer fails the type check', () => {
    const probe = typecheckAsWorker(
      `${IMPORTS}${USES}export const leak: Buffer | undefined = undefined\n`,
    )
    expect(probe.status).not.toBe(0)
    expect(probe.output).toMatch(/Cannot find name 'Buffer'/)
  }, 60_000)

  it('control: the same source without Buffer passes, so Buffer is what failed', () => {
    const probe = typecheckAsWorker(`${IMPORTS}${USES}`)
    expect(probe.output).toBe('')
    expect(probe.status).toBe(0)
  }, 60_000)
})
