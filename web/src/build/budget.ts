// Build-time budgets (standards section 10; architecture section 8), Brotli-compressed bytes.
// The build fails over budget and prints the measured size of every page.

export interface Budgets {
  /** HTML with its inlined stylesheet, any public page. */
  html: number
  /** Scripts on any public page, together (inlined and linked). */
  scripts: number
  /** Home page first load: HTML, scripts, font and the images it fetches at once. */
  homeTotal: number
}

export const BUDGETS: Budgets = { html: 25_000, scripts: 5_000, homeTotal: 200_000 }

export interface PageWeight {
  path: string
  type: string
  html: number
  scripts: number
  /** Home pages: what a first load fetches at once, in bytes (font and hero image included). */
  firstLoad: number | null
}

export class BudgetError extends Error {}

export function checkBudgets(weights: readonly PageWeight[], budgets: Budgets): string[] {
  const over: string[] = []
  for (const w of weights) {
    if (w.html > budgets.html)
      over.push(`${w.path}: HTML with CSS ${String(w.html)} B over ${String(budgets.html)} B`)
    if (w.scripts > budgets.scripts)
      over.push(`${w.path}: scripts ${String(w.scripts)} B over ${String(budgets.scripts)} B`)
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
      `  ${w.path.padEnd(14)} ${w.type.padEnd(6)} html+css ${kb(w.html).padStart(8)}  scripts ${kb(w.scripts).padStart(7)}` +
      (w.firstLoad === null ? '' : `  first load ${kb(w.firstLoad)}`),
  )
  return ['budget (Brotli):', ...lines].join('\n')
}
