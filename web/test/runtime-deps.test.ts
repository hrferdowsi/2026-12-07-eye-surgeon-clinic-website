// T5 / cycle 3: the backend imports createRenderer from @clinic/web at run time, and the build-only
// packages are web devDependencies, so the production image does not hold them. This loads the
// built entry (dist/index.js, made by `npm run typecheck` or `npm run build`) in a child Node
// whose resolver refuses those packages, and calls the renderer factory's import.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'

const web = fileURLToPath(new URL('../', import.meta.url))
const entry = join(web, 'dist', 'index.js')
const pkg = JSON.parse(readFileSync(join(web, 'package.json'), 'utf8')) as {
  dependencies: Record<string, string>
  devDependencies: Record<string, string>
}

const BUILD_ONLY = [
  'sharp',
  'markdown-it',
  'yaml',
  'subset-font',
  'vazirmatn',
  '@fontsource-variable/atkinson-hyperlegible-next',
]

// A resolve hook that fails for a build-only package imported from web's own code. (yaml is
// also a dependency of @clinic/shared, which may load it for itself.)
function hooks(dir: string): string {
  const file = join(dir, 'hooks.mjs')
  writeFileSync(
    file,
    `import { registerHooks } from 'node:module'
const banned = ${JSON.stringify(BUILD_ONLY)}
const webDist = ${JSON.stringify(pathToFileURL(join(web, 'dist')).href)}
registerHooks({
  resolve(specifier, context, next) {
    const name = banned.find((b) => specifier === b || specifier.startsWith(b + '/'))
    if (name && (context.parentURL ?? '').startsWith(webDist))
      throw new Error('build-only package loaded at run time: ' + specifier + ' from ' + context.parentURL)
    return next(specifier, context)
  },
})
`,
  )
  return file
}

function load(code: string) {
  const dir = mkdtempSync(join(tmpdir(), 'web-runtime-'))
  return spawnSync(process.execPath, ['--import', hooks(dir), '--input-type=module', '-e', code], {
    encoding: 'utf8',
  })
}

describe('runtime dependencies', () => {
  it('the build-only packages are devDependencies; react and react-dom stay dependencies', () => {
    for (const name of BUILD_ONLY) {
      expect(pkg.dependencies[name], name).toBeUndefined()
      expect(pkg.devDependencies[name], name).toBeDefined()
    }
    expect(Object.keys(pkg.dependencies).sort()).toEqual(['@clinic/shared', 'react', 'react-dom'])
  })

  it('importing the built @clinic/web entry loads neither sharp, markdown-it, yaml nor the fonts', () => {
    expect(existsSync(entry), 'run `npm run build -w web` first').toBe(true)
    const run = load(
      `const m = await import(${JSON.stringify(pathToFileURL(entry).href)}); console.log(typeof m.createRenderer)`,
    )
    expect(run.stderr).toBe('')
    expect(run.stdout.trim()).toBe('function')
  })

  it('companion: the same check fails when a build-only module is imported', () => {
    const pipeline = pathToFileURL(join(web, 'dist', 'images', 'pipeline.js')).href
    const run = load(`await import(${JSON.stringify(pipeline)})`)
    expect(run.status).not.toBe(0)
    expect(run.stderr).toContain('build-only package loaded at run time: sharp')
  })
})
