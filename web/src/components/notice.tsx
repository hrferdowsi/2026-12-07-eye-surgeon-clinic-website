// (cr-11-T117; design-spec "Messages (cr-11-59)", brand.md section 4) The one message box of the
// site: four kinds, each with its own ground, edge and icon outline, and a first word for a screen
// reader, so the kind is never told by colour alone.
import type { Lang } from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { dict } from '../i18n/index.js'
import { Icon, type IconName } from './icons.js'

export type NoticeKind = 'information' | 'success' | 'warning' | 'error'

const KINDS: Record<NoticeKind, { box: string; icon: IconName }> = {
  information: { box: '', icon: 'info' },
  success: { box: ' notice--ok', icon: 'ok' },
  warning: { box: ' notice--warn', icon: 'warn' },
  error: { box: ' notice--danger', icon: 'stop' },
}

/** The word of a message's kind, before its text, for a screen reader only. */
function KindWord({ kind, lang }: { kind: NoticeKind; lang: Lang }): ReactElement {
  return <span className="vh">{`${dict(lang).messageKind[kind]} `}</span>
}

export interface NoticeProps {
  /** The language of the page or block the message stands in: its hidden word is in it. */
  lang: Lang
  kind?: NoticeKind
  /** `alert` only for an error that answers a send; `status` for any other answer. */
  role?: 'alert' | 'status'
  /** The page's own name for a message that takes focus (forms.js, account.js). */
  focus?: string | undefined
  id?: string
  /** Focusable without a name of its own (the answer of a form, #done). */
  target?: boolean
  className?: string
  /** Takes the focus as the page loads, without a script (the answer to a refused send). */
  autoFocus?: boolean
  /** One sentence: a paragraph and not a box of paragraphs. */
  line?: boolean
  children: ReactNode
}

export function Notice(p: NoticeProps): ReactElement {
  const kind = p.kind ?? 'information'
  const Box = p.line === true ? 'p' : 'div'
  return (
    <Box
      className={`notice${KINDS[kind].box}${p.className === undefined ? '' : ` ${p.className}`}`}
      role={p.role}
      id={p.id}
      tabIndex={p.focus === undefined && p.target !== true ? undefined : -1}
      data-focus={p.focus}
      // eslint-disable-next-line jsx-a11y/no-autofocus -- only where a page asks for it
      autoFocus={p.autoFocus}
    >
      <Icon name={KINDS[kind].icon} />
      <KindWord kind={kind} lang={p.lang} />
      {p.line === true ? <span>{p.children}</span> : <div className="stack-s">{p.children}</div>}
    </Box>
  )
}

/** Red, but not an error (design review, round 10): it means "stop and check", so it has the
 *  triangle. The allergy line of a record says what it is itself; the last step before two
 *  records become one says "Warning". */
export function StopNotice({
  lang,
  kind,
  children,
}: {
  lang: Lang
  kind: 'allergy' | 'last'
  children: ReactNode
}): ReactElement {
  return (
    <div className={`notice notice--danger notice--${kind}`}>
      <Icon name="warn" />
      {kind === 'last' ? <KindWord kind="warning" lang={lang} /> : null}
      <div className="stack-s">{children}</div>
    </div>
  )
}

/** A message beside a control: the icon and small bold words in the kind's colour. An error of a
 *  field stays a `.error` line. */
export function Say({
  lang,
  kind = 'information',
  id,
  children,
}: {
  lang: Lang
  kind?: Exclude<NoticeKind, 'error'>
  id?: string
  children: ReactNode
}): ReactElement {
  const box = { information: '', success: ' say--ok', warning: ' say--warn' }[kind]
  return (
    <p className={`say${box}`} id={id}>
      <Icon name={KINDS[kind].icon} />
      <KindWord kind={kind} lang={lang} />
      <span>{children}</span>
    </p>
  )
}
