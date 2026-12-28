// (cr-11, standards 13h) Leaves out of a stylesheet the rules a group of pages cannot use, so that a
// reading page does not carry the forms, nor a form the home page. A rule goes only when each of
// its selectors asks for a class those pages never have; what stands in brackets (`:not(…)`,
// `:is(…)`, `:has(…)`) is not read, so a doubtful rule stays. The order never changes.

/** The top-level rules of `css`: `selector{…}`, `@media …{…}`, `@import …;`. */
function rulesOf(css: string): string[] {
  const rules: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < css.length; i++) {
    const c = css[i]
    if (c === '"' || c === "'") {
      i = css.indexOf(c, i + 1)
      if (i < 0) throw new Error('stylesheet: a string is not closed')
    } else if (c === '{') depth++
    else if (c === '}') depth--
    if (depth === 0 && (c === '}' || c === ';')) {
      rules.push(css.slice(start, i + 1).trim())
      start = i + 1
    }
  }
  if (depth !== 0 || css.slice(start).trim() !== '')
    throw new Error('stylesheet: unbalanced braces')
  return rules
}

/** The selectors of a list, split at the commas outside brackets. */
function selectorsOf(list: string): string[] {
  const found: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < list.length; i++) {
    if (list[i] === '(') depth++
    else if (list[i] === ')') depth--
    else if (list[i] === ',' && depth === 0) {
      found.push(list.slice(start, i))
      start = i + 1
    }
  }
  return [...found, list.slice(start)].map((s) => s.trim())
}

/** The classes a selector cannot do without. */
function classesOf(selector: string): string[] {
  let bare = selector
  for (let before = ''; before !== bare;) {
    before = bare
    bare = bare.replace(/\([^()]*\)/g, '')
  }
  return [...bare.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1] ?? '')
}

function keep(css: string, has: (className: string) => boolean): string {
  return rulesOf(css)
    .map((rule) => {
      const open = rule.indexOf('{')
      const head = rule.slice(0, open).trim()
      if (/^@(?:media|supports|container|layer)\b/.test(head)) {
        const inner = keep(rule.slice(open + 1, -1), has)
        return inner === '' ? '' : `${head}{${inner}}`
      }
      if (open < 0 || head.startsWith('@')) return rule
      const used = selectorsOf(head).filter((s) => classesOf(s).every(has))
      return used.length === 0 ? '' : `${used.join(',')}${rule.slice(open)}`
    })
    .filter((rule) => rule !== '')
    .join('\n')
}

/** `css` without the rules that need a class `has` refuses, nor the keyframes nothing names then. */
export function pruneStylesheet(css: string, has: (className: string) => boolean): string {
  const kept = keep(css, has)
  const named = kept.replace(
    /@keyframes ([\w-]+)\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}\n?/g,
    (rule, name: string) =>
      kept.replace(rule, '').match(new RegExp(`(?<![\\w-])${name}(?![\\w-])`)) === null ? '' : rule,
  )
  // A block that held keyframes only is empty now.
  return keep(named, () => true)
}

/** Every class in the markup of `pages`, and every word in the strings of the (minified)
 *  scripts that run on them. */
export function classesIn(pages: readonly string[], scripts: readonly string[]): Set<string> {
  const names = new Set<string>()
  for (const html of pages)
    for (const m of html
      .replace(/<(style|script)\b[\s\S]*?<\/\1>/g, '')
      .matchAll(/ class="([^"]*)"/g))
      for (const name of (m[1] ?? '').split(/\s+/)) names.add(name)
  for (const js of scripts)
    for (const [text] of js.matchAll(/'[^'\n]*'|"[^"\n]*"|`[^`]*`/g))
      for (const [name] of text.matchAll(/[a-zA-Z][\w-]*/g)) names.add(name)
  return names
}
