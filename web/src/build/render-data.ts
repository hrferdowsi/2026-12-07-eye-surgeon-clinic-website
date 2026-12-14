// OUT_DIR/web-render.json: what the renderer needs at request time beside manifest.json and
// site.config.json, written by the static build: the two stylesheets exactly as hashed into the
// manifest, the area names per language (the header, footer and the reason choices) with, on
// each, the topics the menu lists under it (cr-4-2, D26: empty in ar and tg and with
// `menu.show_topics` false), and the licence box images. Only web/ writes and reads it (change request 2-frontend-developer-render-data).
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Lang } from '@clinic/shared'
import type { AreaSummary } from '../components/context.js'
import type { ImageSet } from '../images/pipeline.js'

export const RENDER_DATA_FILE = 'web-render.json'

export interface RenderData {
  version: 1
  css: { public: string; staff: string }
  areas: Record<Lang, AreaSummary[]>
  images: Record<string, ImageSet>
}

export function writeRenderData(outDir: string, data: RenderData): void {
  writeFileSync(join(outDir, RENDER_DATA_FILE), JSON.stringify(data))
}

export function readRenderData(outDir: string): RenderData {
  const raw: unknown = JSON.parse(readFileSync(join(outDir, RENDER_DATA_FILE), 'utf8'))
  if (typeof raw !== 'object' || raw === null || Reflect.get(raw, 'version') !== 1)
    throw new Error(`${RENDER_DATA_FILE}: not written by this build`)
  // Written by writeRenderData in the same build; the version check above guards the shape.
  return raw as RenderData
}
