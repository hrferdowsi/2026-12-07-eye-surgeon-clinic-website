// Parts of the reading pages (design-spec S3, S4, S21): the dark page head with breadcrumbs, the
// notices at the top of the text, the contents chips, link lists and the one visit panel.
import { paths } from '@clinic/shared/core'
import { Fragment, type ReactElement } from 'react'
import { absolute, jsonLdText } from '../build/seo.js'
import type { Block, Inline } from '../content/markdown.js'
import { questionsOf } from '../content/questions.js'
import { BookByPhone, bookingOff, CantFind } from './cant-find.js'
import { LanguagesLine } from './footer.js'
import { cityLine, formatDay, formatPhone, hoursLine, telHref } from '../format.js'
import { coreDict, dict } from '../i18n/index.js'
import { coreLang, isCoreLang } from '../i18n/langs.js'
import type { PageContext } from './context.js'
import { Branch, Sketch, type Drawing } from './drawings.js'
import { Icon } from './icons.js'
import { BlockEl, InlineText, Prose } from './prose.js'
import { Notice } from './notice.js'
import { requestPath } from './whom.js'

export interface Crumb {
  label: string
  href?: string
}

/** The visible trail as a `BreadcrumbList` (seo-3), from the same list, so names and addresses
 *  cannot differ; the last item, the page itself, is not a link and carries no `item`. */
function trailData(ctx: PageContext, all: readonly Crumb[]): string {
  return jsonLdText({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: all.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.label,
      ...(c.href === undefined ? {} : { item: absolute(ctx.config, c.href) }),
    })),
  })
}

/** The breadcrumbs from the home page; the last crumb is the page itself and is not a link. */
export function Crumbs({
  ctx,
  crumbs,
}: {
  ctx: PageContext
  crumbs: readonly Crumb[]
}): ReactElement {
  const t = dict(ctx.lang).reading
  const all: Crumb[] = [{ label: t.home, href: paths.home(ctx.lang) }, ...crumbs]
  return (
    <nav className="crumbs" aria-label={t.crumbs}>
      {all.map((c, i) => (
        <Fragment key={i}>
          {i > 0 ? <Icon name="chev" /> : null}
          {c.href === undefined ? <span>{c.label}</span> : <a href={c.href}>{c.label}</a>}
        </Fragment>
      ))}
      <script type="application/ld+json">{trailData(ctx, all)}</script>
    </nav>
  )
}

/** The page head; the last crumb is the page itself and is not a link. */
export function PageHead({
  ctx,
  crumbs,
  heading,
  secondLine,
  drawing,
}: {
  ctx: PageContext
  crumbs: readonly Crumb[]
  heading: string
  secondLine?: string | null
  drawing?: Drawing | null
}): ReactElement {
  return (
    <div className="phead on-dark">
      <div className="wrap phead__in">
        <Crumbs ctx={ctx} crumbs={crumbs} />
        <h1>
          {heading}
          {secondLine === null || secondLine === undefined ? null : (
            <>
              {' '}
              <small>{secondLine}</small>
            </>
          )}
        </h1>
        {drawing === null || drawing === undefined ? null : <Sketch drawing={drawing} id="ph" />}
      </div>
    </div>
  )
}

/** R13: the configured two-part age line, on children's pages; nothing when unset (M5).
 *  (cr-2-T8) The Arabic and Tajik booking pages show it without the bold label: the content
 *  gives no Arabic or Tajik word for it (raised in the cycle report), and the configured line
 *  reads whole without it. */
export function AgeLine({ ctx }: { ctx: PageContext }): ReactElement | null {
  const line = ctx.config.booking.age_line
  if (line === null || ctx.config.booking.minimum_age === null) return null
  const label = isCoreLang(ctx.lang) ? coreDict(ctx.lang).reading.ageLabel : null
  return (
    <Notice line lang={ctx.lang} kind="warning">
      {label === null ? null : <b>{label}</b>}
      {label === null ? null : ' '}
      {line.rule[ctx.lang]} {line.younger[ctx.lang]}
    </Notice>
  )
}

/** The general-information sentence (the body's first paragraph) with the date, then the
 *  author or reviewer line when the content file names one (R12; never filled by default). */
export function InfoNotices({
  ctx,
  intro,
  date,
  author,
  reviewer,
}: {
  ctx: PageContext
  intro: readonly Inline[]
  date: string | null
  author: string | null
  reviewer: string | null
}): ReactElement {
  // Topics and articles: Persian and English pages only.
  const t = coreDict(coreLang(ctx.lang)).reading
  const p = { config: ctx.config, lang: ctx.lang }
  return (
    <>
      <Notice line lang={ctx.lang}>
        <InlineText c={intro} p={p} /> {date === null ? null : t.updated(formatDay(date, ctx.lang))}
      </Notice>
      {author === null ? null : <p className="small">{t.author(author)}</p>}
      {reviewer === null ? null : <p className="small">{t.reviewer(reviewer)}</p>}
    </>
  )
}

export function Toc({
  ctx,
  items,
}: {
  ctx: PageContext
  items: readonly { id: string; label: string }[]
}): ReactElement | null {
  if (items.length < 2) return null
  return (
    <nav aria-label={dict(ctx.lang).reading.toc}>
      <ul className="toc">
        {items.map((i) => (
          <li key={i.id}>
            <a className="chip" href={`#${i.id}`}>
              {i.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

export interface LinkItem {
  href: string
  label: string
  line?: string
  current?: boolean
  /** (cr-2, D18) The language of the page the link leads to, when not the page's own. */
  hrefLang?: string | undefined
}

export function LinkList({ items }: { items: readonly LinkItem[] }): ReactElement {
  const desc = items.some((i) => i.line !== undefined)
  return (
    <ul className={desc ? 'linklist linklist--desc' : 'linklist'}>
      {items.map((i) => (
        <li key={i.href}>
          <a
            href={i.href}
            hrefLang={i.hrefLang}
            aria-current={i.current === true ? 'page' : undefined}
          >
            {i.line === undefined ? (
              i.label
            ) : (
              <span>
                {i.label}
                <span>{i.line}</span>
              </span>
            )}
            <Icon name="chev" />
          </a>
        </li>
      ))}
    </ul>
  )
}

/** A titled list of links, or nothing when the list is empty (F2, "Empty"). */
export function LinkSection({
  id,
  heading,
  items,
  small = false,
}: {
  id: string
  heading: string
  items: readonly LinkItem[]
  /** The aside's list: its heading is set at the h3 size (topic mockup). */
  small?: boolean
}): ReactElement | null {
  if (items.length === 0) return null
  return (
    <nav aria-labelledby={id} className="stack">
      <h2 id={id} className={small ? 'h-list' : undefined}>
        {heading}
      </h2>
      <LinkList items={items} />
    </nav>
  )
}

/** The one visit panel of a reading page. `reason` hands the area to the booking form as the
 *  address fragment (R29), never as something typed. */
/** `wide` (cr-11-71): the about page's card, across the whole width under the account. */
export function VisitPanel({
  ctx,
  reason,
  wide = false,
}: {
  ctx: PageContext
  reason?: string
  wide?: boolean
}): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  const booking = paths.booking(lang)
  const branch = config.identity.sprig ? <Branch /> : null
  const off = bookingOff(ctx)
  const head = (
    <>
      <h2>{t.reading.visitHeading}</h2>
      {off ? null : <p>{t.reading.visitLead}</p>}
    </>
  )
  const ways = off ? (
    <BookByPhone ctx={ctx} />
  ) : (
    <>
      <div className="btn-row">
        <a className="btn" href={reason === undefined ? booking : `${booking}#${reason}`}>
          <Icon name="calendar" />
          {t.book}
        </a>
        {/* R43, manager decision 5: no call request on Arabic and Tajik pages. */}
        {isCoreLang(lang) && ctx.switches?.call !== 'off' ? (
          <a className="btn btn--line" href={requestPath(lang)}>
            {coreDict(lang).reading.request}
          </a>
        ) : null}
      </div>
      <p className="visit__office">
        <b>{t.officeLabel}</b>{' '}
        {`${cityLine(config, lang)}. ${hoursLine(config, lang, 'full stop')}.`}
        <br />
        {`${t.reading.phone} `}
        <a href={telHref(config.office.phone)}>
          <bdi dir="ltr">{formatPhone(config.office.phone, lang)}</bdi>
        </a>
        <LanguagesLine ctx={ctx} />
      </p>
    </>
  )
  return wide ? (
    <aside className="visit visit--wide on-dark" aria-label={t.reading.asideArea}>
      {branch}
      <div className="stack">{head}</div>
      <div className="stack">{ways}</div>
    </aside>
  ) : (
    <div className="visit on-dark stack">
      {branch}
      {head}
      {ways}
    </div>
  )
}

/** (cr-11-T51, DS-125) Practical questions, each a native disclosure: it opens without script, and
 *  the browser's own search in the page opens the answer it finds. The answer holds the address's
 *  fragment, so a link to a question opens it too. Under the list, the booking page's box. */
export function QuestionList({
  ctx,
  blocks,
}: {
  ctx: PageContext
  blocks: readonly Block[]
}): ReactElement {
  const p = { config: ctx.config, lang: ctx.lang }
  const { before, questions } = questionsOf(blocks, ctx)
  return (
    <div className="stack-l">
      {before.length === 0 ? null : <Prose blocks={before} p={p} />}
      <ul className="qa">
        {questions.map((q) => (
          <li key={q.id}>
            <details>
              <summary>
                <h2>
                  <InlineText c={q.heading} p={p} />
                </h2>
                <Icon name="down" />
              </summary>
              <div id={q.id} className="prose">
                {q.answer.map((b, i) => (
                  <BlockEl key={i} b={b} p={p} />
                ))}
              </div>
            </details>
          </li>
        ))}
      </ul>
      <CantFind ctx={ctx} />
    </div>
  )
}
