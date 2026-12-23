// The renderer the server injects (contracts/shared-types.ts Renderer; architecture section 3,
// "The seam"), for the Node server. `createRenderer(outDir)` reads the build output once:
// manifest.json (served asset paths), site.config.json (the validated configuration) and
// web-render.json (the stylesheets as hashed, area names, licence images), and hands them to
// createRendererFrom (renderer-core.ts, which a Worker imports without these file reads).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  readBuiltConfig,
  type BuildManifest,
  type PortalRenderer,
  type Renderer,
} from '@clinic/shared'
import { readRenderData } from './build/render-data.js'
import { createRendererFrom } from './renderer-core.js'

function readManifest(outDir: string): BuildManifest {
  // Written by this package's build next to web-render.json; read once at start.
  return JSON.parse(readFileSync(join(outDir, 'manifest.json'), 'utf8')) as BuildManifest
}

export function createRenderer(outDir: string): Renderer & PortalRenderer {
  return createRendererFrom({
    manifest: readManifest(outDir),
    config: readBuiltConfig(outDir),
    renderData: readRenderData(outDir),
  })
}
