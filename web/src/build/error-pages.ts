// The built not-found and fault pages (W12; design-spec state 13; R19), in every language, at
// the paths the manifest's `errorPages` names, for the proxy and for unknown static paths. They
// are the renderer's own `error` documents, so the server's answer and the file are the same.
import { ALL_LANGS, type BuildManifest, type Lang } from '@clinic/shared'
import { createRenderer } from '../renderer.js'
import { brotliSize, type PublicDir } from './assets.js'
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
      out.write(served, html)
      weights.push({
        path: served,
        lang,
        type: 'error',
        html: brotliSize(html),
        scripts,
        fonts: fonts[lang],
        firstLoad: null,
      })
    }
  }
  return weights
}
