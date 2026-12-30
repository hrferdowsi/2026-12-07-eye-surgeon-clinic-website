// web-render.json: what the renderer needs at request time beside manifest.json and
// site.config.json, written by the static build: the two stylesheets exactly as hashed into the
// manifest, the area names per language (the header, footer and the reason choices) with, on
// each, the topics the menu lists under it (cr-4-2, D26: empty in ar and tg and with
// `menu.show_topics` false), and the licence box images. Only web/ writes and reads it (change
// request 2-frontend-developer-render-data). (cr-7-T1) The type and its check load no `node:`
// module, so the Worker parses the file it imported; build/render-data.ts reads and writes it.
// (cr-7-T14, standards 13f) `locale.tg`: the Tajik weekday, month and country names and the
// country order, made in Node at build time, for a runtime whose Intl has no Tajik (the Worker).
import type { Lang } from '@clinic/shared/core'
import type { AreaSummary } from './components/context.js'
import type { ImageSet } from './images/pipeline.js'
import type { TgWords } from './locale-words.js'

export const RENDER_DATA_FILE = 'web-render.json'

export interface RenderData {
  version: 1
  /** (cr-8-T6) `portal`: the portal pages' stylesheet. Absent in a file written before cr-8 (and
   *  in the backend's test fixture): the renderer then uses the staff one. (cr-11-T128) `switches`:
   *  the portal's with the rules of the list of online services, for its two pages; `hours`: the
   *  same for the weekly hours' form, `book`: for the patient page's booking, `erase` and `record`:
   *  for the deletion page and a patient's record. */
  css: {
    public: string
    staff: string
    portal?: string
    switches?: string
    hours?: string
    book?: string
    erase?: string
    record?: string
  }
  areas: Record<Lang, AreaSummary[]>
  images: Record<string, ImageSet>
  /** Absent in a file written before cr-7-T14 (and in the backend's test fixture): the renderer
   *  then takes Tajik words from Intl, which is right in Node only. */
  locale?: { tg: TgWords }
}

/** The parsed JSON of web-render.json, checked to be this build's format. */
export function parseRenderData(raw: unknown): RenderData {
  if (typeof raw !== 'object' || raw === null || Reflect.get(raw, 'version') !== 1)
    throw new Error(`${RENDER_DATA_FILE}: not written by this build`)
  // Written by writeRenderData in the same build; the version check above guards the shape.
  return raw as RenderData
}
