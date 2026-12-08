// The two built stylesheets (architecture section 3.5): public and staff. Each is inlined in a
// <style> element by the shell, and its SHA-256 goes into the policy (D1).
import { readFileSync } from 'node:fs'
import { fontFaces } from './fonts.js'

export type StyleKind = 'public' | 'staff'

const PARTS: Record<StyleKind, readonly string[]> = {
  public: ['base.css', 'public.css', 'parts.css', 'motion.css', 'tail.css'],
  staff: ['base.css', 'parts.css', 'staff.css', 'staff-motion.css'],
}

const dir = new URL('../../src/styles/', import.meta.url)

/** Comments and line breaks go; nothing else is rewritten. */
export function minify(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join('\n')
}

export function buildStylesheet(kind: StyleKind, served: (name: string) => string): string {
  const parts = PARTS[kind].map((name) => readFileSync(new URL(name, dir), 'utf8'))
  return minify([fontFaces(served), ...parts].join('\n'))
}
