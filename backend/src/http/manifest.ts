// The parts of OUT_DIR/manifest.json the server uses (BuildManifest, shared-types.ts).
import { readFileSync } from 'node:fs'
import { isAbsolute, join, normalize } from 'node:path'

export interface ServedManifest {
  /** Absolute directory of servable files. */
  publicRoot: string
  styleHashes: string[]
  scriptHashes: string[]
}

const SHA256_BASE64 = /^[A-Za-z0-9+/]{43}=$/

function field(node: unknown, key: string): unknown {
  return typeof node === 'object' && node !== null ? Reflect.get(node, key) : undefined
}

function hashes(node: unknown, label: string): string[] {
  if (!Array.isArray(node)) throw new Error(`manifest.json: ${label} must be a list`)
  const list: unknown[] = node
  return list.map((h) => {
    if (typeof h !== 'string' || !SHA256_BASE64.test(h)) {
      throw new Error(`manifest.json: ${label} holds a value that is not a base64 SHA-256`)
    }
    return h
  })
}

/** Reads and checks the manifest the static build wrote. Throws naming the faulty field. */
export function readManifest(outDir: string): ServedManifest {
  const raw: unknown = JSON.parse(readFileSync(join(outDir, 'manifest.json'), 'utf8'))
  if (field(raw, 'version') !== 1) throw new Error('manifest.json: version must be 1')
  const publicDir = field(raw, 'publicDir')
  if (
    typeof publicDir !== 'string' ||
    isAbsolute(publicDir) ||
    normalize(publicDir).startsWith('..')
  ) {
    throw new Error('manifest.json: publicDir must be a directory inside OUT_DIR')
  }
  const csp = field(raw, 'csp')
  return {
    publicRoot: join(outDir, publicDir),
    styleHashes: hashes(field(csp, 'styleHashes'), 'csp.styleHashes'),
    scriptHashes: hashes(field(csp, 'scriptHashes'), 'csp.scriptHashes'),
  }
}

/** Architecture section 7: the policy sent on every response, built files and dynamic alike. */
export function contentSecurityPolicy(m: ServedManifest): string {
  const sources = (list: string[]) => list.map((h) => `'sha256-${h}'`).join(' ')
  const style = m.styleHashes.length > 0 ? sources(m.styleHashes) : "'none'"
  const script = ["'self'", ...(m.scriptHashes.length > 0 ? [sources(m.scriptHashes)] : [])]
  return [
    "default-src 'none'",
    `style-src ${style}`,
    `script-src ${script.join(' ')}`,
    "img-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "worker-src 'self'",
  ].join('; ')
}
