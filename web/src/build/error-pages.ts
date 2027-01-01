// The built not-found and fault pages (W12; design-spec state 13; R19), in every language, at
// the paths the manifest's `errorPages` names, for the proxy and for unknown static paths. They
// are the renderer's own `error` documents, so the server's answer and the file are the same.
// There is one file for each, whatever online service is off: nothing on it may depend on that
// (BA-161), so its footer has no line about patients abroad.
import { ALL_LANGS, type BuildManifest, type Lang } from '@clinic/shared'
import { createRenderer } from '../renderer.js'
import type { PublicDir } from './assets.js'
import type { PageWeight } from './budget.js'

/** Writes the eight files (with Brotli and gzip copies) and returns their weights. Run after
 *  manifest.json, site.config.json and web-render.json are written. */
export function writeErrorPages(
  outDir: string,
  out: PublicDir,
  manifest: BuildManifest,
  /** Compressed size of site.js, which every page defers. */
  scripts: number,
  /** The font bytes of a page in each language. */
  fonts: Record<Lang, number>,
): PageWeight[] {
  const renderer = createRenderer(outDir)
  const weights: PageWeight[] = []
  for (const lang of ALL_LANGS) {
    const files = manifest.errorPages[lang]
    for (const [file, status] of [
      [files.notFound, 404],
      [files.fault, 500],
    ] as const) {
      const html = renderer.error({ status }, lang)
      const served = file.slice(manifest.publicDir.length)
      weights.push({
        path: served,
        lang,
        type: 'error',
        html: out.writePage(served, html),
        scripts,
        fonts: fonts[lang],
        firstLoad: null,
      })
    }
  }
  return weights
}
