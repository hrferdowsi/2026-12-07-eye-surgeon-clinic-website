// The Cloudflare Worker's entry (cr-7-T3): the real renderer from the build output, made once per
// isolate. The three JSON files are bundled from out/ (npm run build) when the Worker is built;
// the type check reads them only through build-output.d.ts, so it passes before any build.
import { BUILT_CONFIG_FILE, parseConfig, type BuildManifest } from '@clinic/shared/core'
import { createRendererFrom, parseRenderData } from '@clinic/web/renderer'
import manifestFile from '../../../out/manifest.json' with { type: 'json' }
import siteConfigFile from '../../../out/site.config.json' with { type: 'json' }
import webRenderFile from '../../../out/web-render.json' with { type: 'json' }
import { createWorker } from './app.js'

// The manifest is the build's own; its CSP hashes are checked by createWorker.
const manifest = manifestFile as BuildManifest
const config = parseConfig(siteConfigFile, BUILT_CONFIG_FILE)
// (cr-8-T4) One renderer serves the public, staff and portal pages (web's Renderer & PortalRenderer).
const renderer = createRendererFrom({
  manifest,
  config,
  renderData: parseRenderData(webRenderFile),
})
const worker = createWorker({
  renderer,
  portal: renderer,
  config,
  manifest,
})

// eslint-disable-next-line no-restricted-syntax -- Workers need a default export
export default { fetch: worker.fetch, scheduled: worker.scheduled }
