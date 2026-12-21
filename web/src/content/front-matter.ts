// Front matter (contracts/content-and-config.md section 1, "Front matter"): which fields each
// kind of file may hold, which it must, and their shapes. Every problem names its field.
import { isTehranDate, lengthOf } from '@clinic/shared/core'
import { parse } from 'yaml'

export type Kind = 'area' | 'topic' | 'article' | 'page'

export interface FrontMatter {
  title: string
  description: string
  heading: string
  secondLine: string | null
  forWhom: string | null
  name: string | null
  line: string | null
  children: boolean
  date: string | null
  order: number | null
  reviewer: string | null
  author: string | null
  related: string[]
}

const COMMON = ['title', 'description', 'heading']
const ALLOWED: Record<Kind, readonly string[]> = {
  area: [...COMMON, 'second_line', 'name', 'line', 'order'],
  topic: [
    ...COMMON,
    ...['second_line', 'for_whom', 'children', 'date', 'order', 'reviewer', 'author', 'related'],
  ],
  article: [...COMMON, 'children', 'date', 'reviewer', 'author', 'related'],
  page: COMMON,
}
const REQUIRED: Record<Kind, readonly string[]> = {
  area: [...COMMON, 'name', 'line'],
  topic: [...COMMON, 'for_whom', 'date'],
  article: [...COMMON, 'date'],
  page: COMMON,
}
export const DESCRIPTION_MAX = 160

const FRONT = /^---\n([\s\S]*?)\n---\n?/

/** Splits a file into its front matter record and body; problems name the field. */
export function splitFile(
  source: string,
  kind: Kind,
): { fm: FrontMatter; body: string; problems: string[] } {
  const problems: string[] = []
  const text = source.replace(/\r\n/g, '\n')
  const match = FRONT.exec(text)
  let raw: unknown = null
  try {
    raw = match?.[1] === undefined ? null : parse(match[1])
  } catch (e) {
    problems.push(`front matter: ${e instanceof Error ? (e.message.split('\n')[0] ?? '') : ''}`)
  }
  const rec: Record<string, unknown> =
    typeof raw === 'object' && raw !== null && !Array.isArray(raw)
      ? Object.fromEntries(Object.entries(raw))
      : {}
  if (match === null) problems.push('front matter: missing (--- … --- at the top)')
  for (const key of Object.keys(rec))
    if (!ALLOWED[kind].includes(key)) problems.push(`${key}: unknown field for a ${kind} file`)
  for (const key of REQUIRED[kind])
    if (rec[key] === undefined || rec[key] === null || rec[key] === '')
      problems.push(`${key}: required`)

  const str = (key: string): string | null => {
    const v = rec[key]
    if (v === undefined || v === null) return null
    if (typeof v === 'string' && v.trim() !== '') return v.trim()
    problems.push(`${key}: expected text`)
    return null
  }
  const date = (): string | null => {
    const v = rec.date
    const s = v instanceof Date ? v.toISOString().slice(0, 10) : v
    if (s === undefined || s === null) return null
    if (typeof s === 'string' && isTehranDate(s)) return s
    problems.push('date: expected a real date written YYYY-MM-DD')
    return null
  }
  const children = rec.children
  if (children !== undefined && typeof children !== 'boolean')
    problems.push('children: expected true or false')
  const order = rec.order
  if (order !== undefined && !(typeof order === 'number' && Number.isInteger(order)))
    problems.push('order: expected a whole number')
  const related = rec.related
  const relatedList =
    related === undefined
      ? []
      : Array.isArray(related) && related.every((r) => typeof r === 'string')
        ? related
        : (problems.push('related: expected a list of site paths'), [])
  const description = str('description')
  if (description !== null && lengthOf(description) > DESCRIPTION_MAX)
    problems.push(`description: longer than ${String(DESCRIPTION_MAX)} characters`)

  const fm: FrontMatter = {
    title: str('title') ?? '',
    description: description ?? '',
    heading: str('heading') ?? '',
    secondLine: str('second_line'),
    forWhom: str('for_whom'),
    name: str('name'),
    line: str('line'),
    children: children === true,
    date: date(),
    order: typeof order === 'number' ? order : null,
    reviewer: str('reviewer'),
    author: str('author'),
    related: relatedList,
  }
  return { fm, body: match === null ? text : text.slice(match[0].length), problems }
}
