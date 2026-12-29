// Build-time budgets (standards section 10; architecture section 8), Brotli-compressed bytes.
// The build fails over budget and prints the measured size of every page.
import type { Lang } from '@clinic/shared/core'

export interface Budgets {
  /** HTML with its inlined stylesheet, any public page. */
  html: number
  /** Scripts on any public page, together (inlined and linked). */
  scripts: number
  /** (cr-11-T16, standards 13h) A built page that holds a patient form: the abroad page. */
  form: { html: number; scripts: number }
  /** (cr-11-T6, standards 13h) The font files a page in each language draws with, together. */
  fonts: Record<Lang, number>
  /** Home page first load: HTML, scripts, font and the images it fetches at once. */
  homeTotal: number
}

export const BUDGETS: Budgets = {
  html: 25_000,
  scripts: 5_000,
  form: { html: 28_000, scripts: 9_000 },
  fonts: { fa: 26_000, en: 34_000, ar: 60_000, tg: 65_000 },
  homeTotal: 200_000,
}

export interface PageWeight {
  path: string
  lang: Lang
  type: string
  html: number
  scripts: number
  fonts: number
  /** Home pages: what a first load fetches at once, in bytes (font and hero image included). */
  firstLoad: number | null
}

export class BudgetError extends Error {}

export function checkBudgets(weights: readonly PageWeight[], budgets: Budgets): string[] {
  const over: string[] = []
  for (const w of weights) {
    const page = w.type === 'abroad' ? budgets.form : budgets
    if (w.html > page.html)
      over.push(`${w.path}: HTML with CSS ${String(w.html)} B over ${String(page.html)} B`)
    if (w.scripts > page.scripts)
      over.push(`${w.path}: scripts ${String(w.scripts)} B over ${String(page.scripts)} B`)
    if (w.fonts > budgets.fonts[w.lang])
      over.push(`${w.path}: fonts ${String(w.fonts)} B over ${String(budgets.fonts[w.lang])} B`)
    if (w.firstLoad !== null && w.firstLoad > budgets.homeTotal)
      over.push(
        `${w.path}: first load ${String(w.firstLoad)} B over ${String(budgets.homeTotal)} B`,
      )
  }
  return over
}

export function report(weights: readonly PageWeight[]): string {
  const kb = (n: number) => `${(n / 1000).toFixed(1)} kB`
  const lines = weights.map(
    (w) =>
      `  ${w.path.padEnd(14)} ${w.type.padEnd(6)} html+css ${kb(w.html).padStart(8)}  scripts ${kb(w.scripts).padStart(7)}  fonts ${kb(w.fonts).padStart(7)}` +
      (w.firstLoad === null ? '' : `  first load ${kb(w.firstLoad)}`),
  )
  return ['budget (Brotli):', ...lines].join('\n')
}
