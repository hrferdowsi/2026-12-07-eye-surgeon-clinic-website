// `npm run gallery -w web` (standards section 8, S4): renders every fixture state with the real
// renderer into OUT_DIR/public/_gallery/<state>/ and /en/_gallery/<state>/, beside a build that
// already exists, plus the fixture ticket's calendar file and the staff views (W9). Never part of a production build: the
// static build empties public/ and does not run this. It reports the booking page's compressed
// size with every week of times (standards section 10) and fails over that budget.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { ALL_LANGS, CORE_LANGS, paths, readBuiltConfig, type Lang } from '@clinic/shared'
import { createElement } from 'react'
import { ComboBoard } from '../fixtures/combo.js'
import { portalStates } from '../fixtures/portal.js'
import { portalStaffStates, staffStates } from '../fixtures/staff.js'
import { fixtureTicket, galleryStates } from '../fixtures/states.js'
import { switchesStates } from '../fixtures/switches.js'
import { portalDict } from '../i18n/portal.js'
import { isCoreLang } from '../i18n/langs.js'
import { createRenderer, readManifest } from '../renderer.js'
import { renderDocument } from '../shell.js'
import { fontFor } from '../styles/fonts.js'
import { brotliSize } from './assets.js'
import { readRenderData } from './render-data.js'

export const GALLERY = '_gallery'
/** Standards section 10, the booking page with 45 days of times. */
export const BOOKING_BUDGET = 32_000
/** The fixture gallery's languages (cr-2-T8: Arabic and Tajik too, without the call request's
 *  states, which their pages do not offer, R43). */
const LANGS: readonly Lang[] = ALL_LANGS

export interface GalleryResult {
  pages: { id: string; lang: Lang; path: string; label: string }[]
  bookingBytes: Record<Lang, number>
}

export function writeGallery(outDir: string): GalleryResult {
  const renderer = createRenderer(outDir)
  const config = readBuiltConfig(outDir)
  const states = galleryStates(config)
  const result: GalleryResult = { pages: [], bookingBytes: { fa: 0, en: 0, ar: 0, tg: 0 } }
  const write = (path: string, text: string) => {
    const file = join(outDir, 'public', path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
  for (const lang of LANGS) {
    const base = paths.site(lang, `/${GALLERY}/`)
    for (const state of states) {
      if (state.coreOnly === true && !isCoreLang(lang)) continue
      const html = state.render(renderer, lang)
      write(`${base}${state.id}/index.html`, html)
      result.pages.push({ id: state.id, lang, path: `${base}${state.id}/`, label: state.label })
      if (state.id === 'booking') result.bookingBytes[lang] = brotliSize(html)
    }
    write(`${base}visit.ics`, renderer.visitIcs(fixtureTicket(config), lang))
  }
  // The staff pages are Persian only (R38 withdrawn): under /_gallery/ alone.
  for (const state of staffStates(config)) {
    const path = `/${GALLERY}/${state.id}/`
    write(`${path}index.html`, state.render(renderer))
    result.pages.push({ id: state.id, lang: 'fa', path, label: state.label })
  }
  writeFileSync(join(outDir, 'gallery.json'), `${JSON.stringify(result, null, 2)}\n`)
  return result
}

/** (cr-8-T6, T7) The portal's chrome and account pages, Persian and English (P1), under the same
 *  /_gallery/ and /en/_gallery/; (cr-8-T14a) every staff state in the portal chrome too. Apart
 *  from writeGallery, so the client preview (tools/preview), which has no rule yet for the
 *  portal's forms (cr-8-T9), does not take them in. */
export function writePortalGallery(outDir: string): GalleryResult['pages'] {
  const renderer = createRenderer(outDir)
  const config = readBuiltConfig(outDir)
  const pages: GalleryResult['pages'] = []
  for (const lang of CORE_LANGS) {
    const base = paths.site(lang, `/${GALLERY}/`)
    const write = (id: string, label: string, html: string) => {
      const file = join(outDir, 'public', `${base}${id}/index.html`)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, html)
      pages.push({ id, lang, path: `${base}${id}/`, label })
    }
    for (const state of portalStates()) write(state.id, state.label, state.render(renderer, lang))
    for (const state of [...portalStaffStates(config, lang), ...switchesStates(lang)])
      write(state.id, state.label, state.render(renderer))
    // (cr-11-T88) the look-up has no page of its own: its states, with its script
    const asset = (name: string) => readManifest(outDir).assets[name] ?? ''
    const { css } = readRenderData(outDir)
    write(
      'portal-combo',
      'DS-135 to DS-138: the look-up, every state',
      renderDocument({
        lang,
        title: portalDict(lang).combo.search,
        css: css.portal ?? css.staff,
        font: asset(fontFor(lang).name),
        scripts: [asset('session.js'), asset('combo.js')],
        noindex: true,
        bodyClass: 'staff portal',
        children: createElement(ComboBoard, { ctx: { config, lang } }),
      }),
    )
  }
  return pages
}
