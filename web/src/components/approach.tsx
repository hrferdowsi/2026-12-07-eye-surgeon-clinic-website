// Message 11 (cr-1-2; design-spec S1/S2, S7/S22, Decisions cr-1 8): one paragraph of body text,
// never a heading. The configuration requires it (class 2); a value an override leaves out
// renders nothing and leaves no gap (M5), so the line is taken as possibly absent here.
import type { Lang } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import type { PageContext } from './context.js'

function Line({ line, lang }: { line: Record<Lang, string> | null; lang: Lang }) {
  return line === null ? null : <p>{line[lang]}</p>
}

export function Approach({ ctx }: { ctx: PageContext }): ReactElement {
  return <Line line={ctx.config.doctor.approach_line} lang={ctx.lang} />
}
