// OUT_DIR/web-render.json, read and written on disk. The format and its check are in
// ../render-data.ts (cr-7-T1: node-free, for the Worker).
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseRenderData, RENDER_DATA_FILE, type RenderData } from '../render-data.js'

export function writeRenderData(outDir: string, data: RenderData): void {
  writeFileSync(join(outDir, RENDER_DATA_FILE), JSON.stringify(data))
}

export function readRenderData(outDir: string): RenderData {
  return parseRenderData(JSON.parse(readFileSync(join(outDir, RENDER_DATA_FILE), 'utf8')))
}
