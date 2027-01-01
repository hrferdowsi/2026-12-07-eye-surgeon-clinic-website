// (cr-11-T38, cr-11-20, R98, DS-113; mockups portal.*.html) The home of cards. A card is one link:
// a 44 px icon tile, the name, one line and a chevron. A card with something waiting has the ochre
// tile and bar, and its count in a disc. The grid is one column at 320 px, two from 30rem, three
// from 60rem, four from 80rem.
import { Decor } from './drawings.js'
import type { CoreLang } from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { Icon, type IconName } from './icons.js'
import { HOME_HEADING, num } from './portal-chrome.js'

export function Card({
  href,
  icon,
  name,
  line,
  lang,
  waits = false,
  count = 0,
  wide = false,
  next = false,
}: {
  href: string
  icon: IconName
  name: string
  line: ReactNode
  lang: CoreLang
  /** Something needs the reader: the ochre tile and bar. */
  waits?: boolean
  /** The disc beside the name; 0 draws none. The line says the number in words. */
  count?: number
  wide?: boolean
  /** The patient's next visit: the dark card. */
  next?: boolean
}): ReactElement {
  return (
    <li className={wide ? 'card--wide' : undefined}>
      <a
        className={['card', next && 'card--next', waits && 'card--act'].filter(Boolean).join(' ')}
        href={href}
      >
        {next ? <Decor name="sprig" /> : null}
        <span className="card__ic">
          <Icon name={icon} />
        </span>
        <b>
          {name}
          {count > 0 ? (
            <>
              {' '}
              <span className="count" aria-hidden="true">
                {num(count, lang)}
              </span>
            </>
          ) : null}
        </b>
        <span className="line">{line}</span>
        <Icon name="chev" />
      </a>
    </li>
  )
}

/** The page's heading with a line at its end side. */
export function HomeHead({ title, line }: { title: string; line?: ReactNode }): ReactElement {
  return (
    <div className="phead-p">
      <h1 id={HOME_HEADING} tabIndex={-1}>
        {title}
      </h1>
      {line === undefined ? null : <p>{line}</p>}
    </div>
  )
}

export function Cards({ children }: { children: ReactNode }): ReactElement {
  return <ul className="cards">{children}</ul>
}
