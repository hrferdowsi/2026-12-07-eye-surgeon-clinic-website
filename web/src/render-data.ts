// web-render.json: what the renderer needs at request time beside manifest.json and
// site.config.json, written by the static build: the two stylesheets exactly as hashed into the
// manifest, the area names per language (the header, footer and the reason choices) with, on
// each, the topics the menu lists under it (cr-4-2, D26: empty in ar and tg and with
// `menu.show_topics` false), and the licence box images. Only web/ writes and reads it (change
// request 2-frontend-developer-render-data). (cr-7-T1) The type and its check load no `node:`
// module, so the Worker parses the file it imported; build/render-data.ts reads and writes it.
import type { Lang } from '@clinic/shared/core'
import type { AreaSummary } from './components/context.js'
import type { ImageSet } from './images/pipeline.js'

export const RENDER_DATA_FILE = 'web-render.json'

export interface RenderData {
  version: 1
  css: { public: string; staff: string }
  areas: Record<Lang, AreaSummary[]>
  images: Record<string, ImageSet>
}

/** The parsed JSON of web-render.json, checked to be this build's format. */
export function parseRenderData(raw: unknown): RenderData {
  if (typeof raw !== 'object' || raw === null || Reflect.get(raw, 'version') !== 1)
    throw new Error(`${RENDER_DATA_FILE}: not written by this build`)
  // Written by writeRenderData in the same build; the version check above guards the shape.
  return raw as RenderData
}
