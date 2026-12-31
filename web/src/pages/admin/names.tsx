// (cr-11-T176, DS-202, BA-167) Where the admin chooses or confirms one person, an English page shows
// the English spelling in the name's place and, as the first item of the soft line with it, the name
// as typed. Nothing on a Persian page, and nothing when the typed name is the one already shown.
import { typedBeside, type PersonNames } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { useStaff } from '../staff/view.js'

/** The name as typed, always read from the right. */
export const Typed = ({ children }: { children: string }): ReactElement => (
  <bdi lang="fa" dir="rtl">
    {children}
  </bdi>
)

/** The first item of a soft line that goes on. */
export function TypedFirst({ person }: { person: PersonNames }): ReactElement | null {
  const typed = typedBeside(useStaff().lang, person)
  return typed === '' ? null : (
    <>
      <Typed>{typed}</Typed>
      {' · '}
    </>
  )
}

/** A soft line of its own under a name or a heading that has none. */
export function TypedLine({ person }: { person: PersonNames }): ReactElement | null {
  const typed = typedBeside(useStaff().lang, person)
  return typed === '' ? null : (
    <p className="small soft">
      <Typed>{typed}</Typed>
    </p>
  )
}
