// The built stylesheets (architecture section 3.5): public, staff and (cr-8-T6) portal. Each is inlined in a
// <style> element by the shell, and its SHA-256 goes into the policy (D1).
import { readFileSync } from 'node:fs'
import { fontFaces } from './fonts.js'
import { pruneStylesheet } from './prune.js'

export type StyleKind =
  'public' | 'staff' | 'portal' | 'switches' | 'hours' | 'book' | 'erase' | 'record'

const PORTAL: readonly string[] = [
  'base.css',
  'parts.css',
  'staff.css',
  'portal.css',
  'portal-messages.css',
  'portal-days.css',
  'reminder.css',
  'staff-motion.css',
  'print.css',
]

const PARTS: Record<StyleKind, readonly string[]> = {
  public: [
    'base.css',
    'public.css',
    'slots.css',
    'parts.css',
    'motion.css',
    'tail.css',
    'print.css',
  ],
  staff: ['base.css', 'parts.css', 'staff.css', 'staff-old.css', 'staff-motion.css'],
  // (cr-8) The staff parts and the design's (cr-8) block: one system (design-spec "Change request cr-8").
  portal: PORTAL,
  // (cr-11-T128, T145) The list of online services with its question, and the weekly hours' form: the
  // other portal pages are at their budget (standards 13h) and never have these rules.
  switches: [...PORTAL, 'switches.css'],
  hours: [...PORTAL, 'portal-hours.css'],
  // (cr-11-T56) The patient page's booking: whom to see and the weeks, as on the public page.
  book: [...PORTAL, 'slots.css', 'portal-book.css'],
  // (cr-11-T55) the two lists of the page that deletes a patient's information
  erase: [...PORTAL, 'portal-erase.css'],
  // (cr-11-T55) A patient's record, the fullest page, has neither a conversation nor a calendar.
  record: PORTAL.filter((x) => x !== 'portal-messages.css' && x !== 'portal-days.css'),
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

/** (cr-11, standards 13h) Classes that stand on built pages only: the home page, the page heads, the
 *  reading pages, the office page, the phone's action bar and Dushanbe. A page the server renders
 *  (booking, request, check, the confirmation, an error) never has them; served-styles.test.ts
 *  reads every such page of the gallery and fails when one does. */
const BUILT_ONLY =
  /^(?:hero|top--over|sheet|sec|article-grid|prose|facts|split|areas?|band|week|about|life|plate|snap|office-strip|shot|maps|bar|has-bar|phead|crumbs|progress|aside|h-list|toc|visit|pad|linklist--desc|services|addr-fa|langnote|autolang|dush)(?:$|__|--)/

/** The stylesheet of the public pages the server renders. */
export function taskStylesheet(css: string): string {
  return pruneStylesheet(css, (name) => !BUILT_ONLY.test(name))
}
