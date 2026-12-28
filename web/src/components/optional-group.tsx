// (cr-11-T119; R20e, BA-138, DS-160) Every optional field of a form behind one line, after every
// required one: a native `details`, so it opens without script. Closed at first; open when a field
// in it holds a value or an error, so nothing typed, remembered or refused is out of sight.
import type { FieldName } from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { errorOf, values, type FormCtx } from './form-parts.js'
import { Icon } from './icons.js'

/** One of these fields holds something the reader has to see. */
export const inUse = (f: FormCtx, fields: readonly FieldName[]): boolean =>
  fields.some((k) => errorOf(f, k) !== undefined || values(f, k).some((v) => v !== ''))

/** `words`: the line that names what is inside, and the line under it (content/messages.md, "The
 *  optional group, and the likely record"). `data-kept` tells forms.js that the page itself opened
 *  the group, not its reader. */
export function OptionalGroup({
  f,
  fields,
  words: [line, under],
  children,
}: {
  f: FormCtx
  fields: readonly FieldName[]
  words: readonly [string, string]
  children: ReactNode
}): ReactElement {
  const open = inUse(f, fields)
  return (
    <details className="optgroup" open={open} data-kept={open ? '' : undefined}>
      <summary>
        <b>{line}</b>
        <small>{under}</small>
        <Icon name="down" />
      </summary>
      <div className="optgroup__in">{children}</div>
    </details>
  )
}
