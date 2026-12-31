// (cr-8-T27) The patient page (F13, F17; S41, S66 to S70; mockups/patient.fa.html, patient.en.html;
// states P1 to P12): home, visits, cancel, details, the change request and adding a person.
//
// Every page starts with "People on this account" (DS-65): one card per person; the open one has
// a tick, a heavier border and "(this record is open)" for a screen reader; another is a button
// that POSTs /portal/switch/ with `back`, so the switch keeps the page. Every heading names the
// open person. The home follows DS-82's order. Past visits list only checked-in ones, marked
// "Visited" (DS-87). Beside every box where a patient writes, the safety line with the office
// number (DS-83). No payment, private note, colleague message or pathway word (DS-82, MK-47).
// Every control is a plain form or link; nothing needs script.
// (cr-11-T56) While online booking is off in the page's language the booking card and the next step
// give the office number (BA-148, BA-160, DS-192). The change request asks for each name in two fields and each phone in
// three parts (DS-100, DS-158); it and the reply carry the record they were drawn for (openapi 1.27.9).
import {
  nameFor,
  portalPaths,
  type CoreLang,
  type FieldError,
  type FormValues,
  type HomeCardVM,
  type PersonCardVM,
  type Phone,
  type PortalAddPersonVM,
  type PortalBaseVM,
  type PortalCancelVM,
  type PortalChangeVM,
  type PortalChromeVM,
  type PortalDetailsVM,
  type PortalHomeVM,
  type PortalVisitRowVM,
  type PortalVisitsVM,
  type RecordDetailsVM,
  type Relationship,
  type StaffRef,
  jalaliOf,
  tehranDate,
  paths,
} from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import type { AreaSummary } from '../../components/context.js'
import { Card, Cards, HomeHead } from '../../components/cards.js'
import { Icon } from '../../components/icons.js'
import type { FormCtx } from '../../components/form-parts.js'
import { EnglishName } from '../../components/name-pair.js'
import { PhoneField, foreignLandline } from '../../components/phone-field.js'
import { serviceOn } from '../../components/service.js'
import { formatPhone, telHref } from '../../format.js'
import {
  Count,
  Csrf,
  OfficeTel,
  PatientNo,
  PortalFrame,
  type PortalCtx,
} from '../../components/portal-chrome.js'
import { homeDict } from '../../i18n/home.js'
import { dict } from '../../i18n/index.js'
import { patientDict, type CardRel, type PatientDict } from '../../i18n/patient.js'
import { portalDict, type PortalSection } from '../../i18n/portal.js'
import type { PhoneFieldName } from '../../i18n/staff.js'
import { reasonName as staffReasonName } from '../staff/parts.js'
import { staffPhone } from '../staff/record-fields.js'
import { staffView, type StaffView } from '../staff/view.js'
import { Notice } from '../../components/notice.js'

export type Back = 'home' | 'visits' | 'record' | 'details' | 'book'

/** (bugs cr-11-sit4-accessibility-1, -2-8; design-spec "Keyboard order") Where a form that can be
 *  accepted is sent: the 303 keeps #done, so the next page opens at its success message, which takes
 *  the focus. A refused form has no such message, and its summary or problem takes it as before. */
const answered = (path: string) => `${path}#done`

/** The card's word for a person, from the link's relationship: the account holder's relation to
 *  the person (as the staff forms set it), so "mother" on the link is "Child" on the card. */
export function cardRel(r: Relationship): CardRel {
  switch (r) {
    case 'self':
      return 'self'
    case 'mother':
    case 'father':
    case 'guardian':
      return 'child'
    case 'spouse':
      return 'spouse'
    case 'child':
      return 'parent'
    default:
      return 'other'
  }
}

/** The relationship sent for each choice of the add-person form, in the same sense. */
const ADD_RELS: readonly (readonly [CardRel, Relationship])[] = [
  ['child', 'guardian'],
  ['spouse', 'spouse'],
  ['parent', 'child'],
  ['other', 'other'],
]

export interface Page {
  ctx: PortalCtx
  t: PatientDict
  v: StaffView
  lang: CoreLang
  areas: readonly AreaSummary[]
}
export function usePage(
  ctx: PortalCtx,
  chrome: PortalChromeVM,
  areas: readonly AreaSummary[],
): Page {
  return {
    ctx,
    t: patientDict(ctx.lang),
    v: staffView(ctx.config, ctx.lang, chrome),
    lang: ctx.lang,
    areas,
  }
}

/** DS-65: the people on this account; the open one marked, each other one a switch. */
function People({ p, vm, back }: { p: Page; vm: PortalBaseVM; back: Back }): ReactElement | null {
  const { t, lang } = p
  if (vm.people.length === 0) return null
  const line = (c: PersonCardVM) => (
    <small>
      {t.rels[cardRel(c.relationship)]} · {t.number} <PatientNo value={c.number} lang={lang} />
      {c.verified ? null : <span>{t.unverified}</span>}
    </small>
  )
  return (
    <nav aria-label={t.people} id="people" tabIndex={-1}>
      <ul className="people">
        {vm.people.map((c) =>
          c.open ? (
            <li key={c.id}>
              <p className="people__card" aria-current="true">
                <b>
                  <Icon name="check" />
                  <bdi>{nameFor(lang, c)}</bdi> <span className="vh">{t.openHidden}</span>
                </b>
                {line(c)}
              </p>
            </li>
          ) : (
            <li key={c.id}>
              <form data-account="" method="post" action={portalPaths.portal.switchPerson(lang)}>
                <Csrf value={vm.chrome.csrf} />
                <input type="hidden" name="patient" value={String(c.id)} />
                <input type="hidden" name="back" value={back} />
                <button type="submit" className="people__card">
                  <b>
                    <bdi>{nameFor(lang, c)}</bdi>
                  </b>
                  {line(c)}
                </button>
              </form>
            </li>
          ),
        )}
      </ul>
    </nav>
  )
}

/** DS-83: beside every box where a patient writes, with the office number. */
export function Safety({ p, id }: { p: Page; id: string }): ReactElement {
  return (
    <p className="safety" id={id}>
      {p.t.safety} <OfficeTel ctx={p.ctx} />
    </p>
  )
}

export function Frame({
  p,
  vm,
  section,
  back,
  head,
  paper,
  children,
}: {
  p: Page
  vm: PortalBaseVM
  section: PortalSection
  back: Back
  /** (cr-11-T38) The home's heading, before the people. */
  head?: ReactNode
  /** (cr-11-T124) What only prints: beside the page's content, so that the rest can go. */
  paper?: ReactNode
  children: ReactNode
}): ReactElement {
  return (
    <PortalFrame ctx={p.ctx} chrome={vm.chrome} section={section}>
      <div className="stack">
        {head}
        <People p={p} vm={vm} back={back} />
        {children}
      </div>
      {paper}
      {/* (cr-9-T4, bug cr-8-audience-2-p1-4) P11: account.js puts this at the top of a form
          sent while offline, on the same page, so what was typed stays */}
      <template data-notice="offline">
        <Notice lang={p.lang} kind="error" role="alert">
          <p>{p.t.offline}</p>
        </Notice>
      </template>
    </PortalFrame>
  )
}

/** The heading naming the open person (DS-65), or the page's plain name with nobody open. */
export const heading = (p: Page, vm: PortalBaseVM, named: (name: string) => string) =>
  vm.open === null ? p.t.noPersonHeading : named(nameFor(p.lang, vm.open))

/** A form's summary of problems, each a link to its field (state 06). */
export function Summary({
  p,
  errors,
  prefix,
  words,
  to,
  focus = true,
}: {
  p: Page
  errors: readonly FieldError[]
  prefix: string
  /** A field's sentence where the page asks it differently (one person: "Choose a time."). */
  words?: Partial<Record<string, string>> | undefined
  /** The id a field's line leads to, where it is not the prefix and the field's name. */
  to?: Partial<Record<string, string>> | undefined
  /** False where the page gives the focus to a field instead. */
  focus?: boolean
}): ReactElement | null {
  if (errors.length === 0) return null
  return (
    // (bug cr-11-sit7-accessibility-2) without the script too
    // eslint-disable-next-line jsx-a11y/no-autofocus -- the design moves focus to the summary
    <div className="errsum" role="alert" tabIndex={-1} data-focus="summary" autoFocus={focus}>
      <h2>{p.t.summary(p.v.n(errors.length))}</h2>
      <ul>
        {errors.map((e) => (
          <li key={e.field}>
            <a href={`#${to?.[e.field] ?? `${prefix}-${e.field}`}`}>
              {words?.[e.field] ?? errorWords(p, e)}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}
/** (bug cr-11-sit4-accessibility-2-9; MK-91) An unknown country code in the public forms' sentence,
 *  with the office's number: the staff forms' shorter one is for the office itself. A link beside
 *  the field; plain in the summary, where the whole line is a link. */
function errorWords(p: Page, e: FieldError, link = false): ReactNode {
  if (!e.field.endsWith('_cc') || e.code !== 'invalid') return errorText(p, e)
  const unknown = dict(p.lang).forms.phone.errors.tel_cc?.invalid ?? ''
  const [before = '', after = ''] = unknown.split('{phone}')
  return (
    <>
      {before}
      {link ? (
        <OfficeTel ctx={p.ctx} />
      ) : (
        <bdi dir="ltr">{formatPhone(p.ctx.config.office.phone, p.lang)}</bdi>
      )}
      {after}
    </>
  )
}
/** The page's own words, then those the staff forms have for the same field of a record. */
const errorText = (p: Page, e: FieldError) =>
  p.t.errors[e.field]?.[e.code] ??
  (p.v.t.record.errors as Partial<Record<string, Partial<Record<string, string>>>>)[e.field]?.[
    e.code
  ] ??
  p.v.t.required

export function Problem({
  lang,
  text,
  errors,
}: {
  lang: CoreLang
  text: string
  /** With errors in fields the summary takes the focus, and only one may. */
  errors: readonly FieldError[]
}): ReactElement {
  return (
    <Notice
      lang={lang}
      kind="error"
      role="alert"
      focus={errors.length > 0 ? undefined : 'problem'}
      // eslint-disable-next-line jsx-a11y/no-autofocus -- as the summary (cr-11-sit7-accessibility-2)
      autoFocus={errors.length === 0}
    >
      <p>{text}</p>
    </Notice>
  )
}

function VisitWhen({ p, visit }: { p: Page; visit: PortalVisitRowVM }): ReactElement {
  return <>{p.v.when(visit.startsAt)}</>
}

/** The reason in the staff pages' words (bug cr-8-sit7-functional-1, R91): an area's name, the
 *  routine check or the check-up after an operation, else "Something else". */
export const reasonName = (p: Page, visit: Pick<PortalVisitRowVM, 'reason'>): string =>
  staffReasonName({ config: p.ctx.config, areas: p.areas }, p.v.t, visit.reason)

// ---------- Home (DS-82) ----------

/** R73: a note heading in words, from `portal.note_headings`, as the record page shows it. */
function headingOf(p: Page, key: string): string {
  return p.ctx.config.portal.note_headings.find((h) => h.key === key)?.[p.lang] ?? key
}

/** R95, BA-86: what the next-step card draws; null when there is nothing to show. */
function nextStepOf(p: Page, n: PortalHomeVM['nextStep']) {
  if (n === null) return null
  const cfg = p.ctx.config.portal
  const line = n.stage === 'none' ? '' : (cfg.stage_lines[n.stage]?.[p.lang] ?? '')
  const place =
    n.surgery === null
      ? ''
      : (cfg.hospitals.find((h) => h.key === n.surgery?.place)?.[p.lang] ?? '')
  if (n.dueOn === null && n.note === '' && n.surgery === null && line === '') return null
  return { dueOn: n.dueOn, note: n.note, surgery: n.surgery, place, line }
}

/** (cr-9-T4, DS-89; marketing cr-9 MK-50) Who asked, as the patient reads it: a doctor by title
 *  and surname, anyone else by name with the office. */
export function askedBy(p: Page, who: StaffRef): string {
  if (who.role === 'doctor' && who.title !== 'optometrist') {
    const bare = who.name.replace(/^(دکتر|Dr\.?)\s+/u, '').trim()
    return p.t.drShort(bare.split(/\s+/u).at(-1) ?? bare)
  }
  return p.t.officeWho(who.name)
}
/** (DS-89) The quoted question: whole up to 200 characters, else its first 200 and "…". */
export const quote = (text: string): string => {
  const chars = Array.from(text)
  return chars.length <= 200 ? text : `${chars.slice(0, 200).join('')}…`
}

/** (cr-11-T131; R33b, BA-146, MK-93) The office closed the day of a booked visit: the public pages'
 *  own sentence, and the number. It gives no reason. */
export function MustChange({ p }: { p: Page }): ReactElement {
  return (
    <Notice line kind="warning" lang={p.lang} role="status" className="callus">
      {dict(p.lang).forms.done.mustChange} <OfficeTel ctx={p.ctx} />
    </Notice>
  )
}

/** (cr-11-T56, DS-192) "Book a visit" while it is off: no link, the sentence and the number. (Bug
 *  cr-11-sit5-mobile-2-4) A column of the cards can be shorter than the number, so the card has the
 *  width of the "nothing booked" one, and the number is one box that goes whole to the next line. */
function StillBook({ p }: { p: Page }): ReactElement {
  return (
    <li className="card--wide">
      <div className="card card--still">
        <span className="card__ic">
          <Icon name="plus" />
        </span>
        <b>{homeDict(p.lang).patient.book.name}</b>
        <span className="line">
          {dict(p.lang).bookingOff.text}:{' '}
          <span className="pphone">
            <OfficeTel ctx={p.ctx} />
          </span>
        </span>
      </div>
    </li>
  )
}

/** (cr-11-T38, R98, DS-113) One card of the patient's home. Messages and the record are one page,
 *  so the server's `records` is the same card as `messages`; "people" only with more than one. */
function PatientCard({
  p,
  c,
  people,
  booking,
}: {
  p: Page
  c: HomeCardVM
  people: number
  /** Online booking is on in this language. */
  booking: boolean
}): ReactElement | null {
  const { lang, v } = p
  const w = homeDict(lang).patient
  const count = c.count ?? 0
  switch (c.key) {
    case 'messages':
      return (
        <Card
          lang={lang}
          waits={count > 0}
          count={count}
          href={portalPaths.portal.record(lang)}
          icon="message"
          name={w.messages.name}
          line={count > 0 ? w.messages.line(v.n(count)) : w.messages.none}
        />
      )
    case 'book':
      return booking ? (
        <Card lang={lang} href={portalPaths.portal.book(lang)} icon="plus" {...w.book} />
      ) : (
        <StillBook p={p} />
      )
    case 'my_visits':
      return <Card lang={lang} href={portalPaths.portal.visits(lang)} icon="repeat" {...w.visits} />
    case 'details':
      return <Card lang={lang} href={portalPaths.portal.details(lang)} icon="user" {...w.details} />
    case 'people':
      return people < 2 ? null : (
        <Card
          lang={lang}
          href="#people"
          icon="people"
          name={w.people.name}
          line={w.people.line(v.n(people))}
        />
      )
    default:
      return null
  }
}

export function PortalHomePage({
  ctx,
  vm,
  areas,
}: {
  ctx: PortalCtx
  vm: PortalHomeVM
  areas: readonly AreaSummary[]
}): ReactElement {
  const p = usePage(ctx, vm.chrome, areas)
  const { t, v, lang } = p
  const w = homeDict(lang)
  const open = vm.open
  const step = nextStepOf(p, vm.nextStep)
  const waiting = vm.questionsWaiting > 0
  const booking = serviceOn(vm, 'booking')
  const under = waiting || step !== null || vm.satisfaction !== null || vm.latestShared != null
  return (
    <Frame
      p={p}
      vm={vm}
      section="home"
      back="home"
      head={
        <HomeHead
          title={w.title}
          line={open === null ? undefined : <bdi>{w.openRecord(nameFor(p.lang, open))}</bdi>}
        />
      }
    >
      <p>
        <a href={portalPaths.portal.addPerson(lang)}>{t.addPerson}</a>
      </p>
      {open === null ? (
        <Notice line lang={lang}>
          {vm.allArchived === true ? t.allArchived : t.noPerson}
        </Notice>
      ) : (
        <>
          {vm.next?.mustChange === true ? <MustChange p={p} /> : null}
          <Cards>
            {vm.next === null ? (
              // (patient.fa.html#states, P1) nothing booked: not a link but a card with its button
              <li className="card--wide">
                <section className="pcard" aria-labelledby="h-next">
                  <h2 id="h-next">{w.patient.next}</h2>
                  <p>{t.noVisit}</p>
                  {booking ? (
                    <div className="btn-row">
                      <a className="btn btn--s" href={portalPaths.portal.book(lang)}>
                        <Icon name="calendar" />
                        {t.book}
                      </a>
                    </div>
                  ) : null}
                </section>
              </li>
            ) : (
              <Card
                lang={lang}
                wide
                next
                href={portalPaths.portal.visits(lang)}
                icon="calendar"
                name={w.patient.next}
                line={
                  <>
                    <span className="when">
                      <VisitWhen p={p} visit={vm.next} />
                    </span>
                    {w.patient.withDoctor(vm.next.doctor.name)} · {reasonName(p, vm.next)} ·{' '}
                    {w.patient.seeOrCancel}
                  </>
                }
              />
            )}
            {(vm.cards ?? []).map((c) => (
              <PatientCard key={c.key} p={p} c={c} people={vm.people.length} booking={booking} />
            ))}
          </Cards>
          {under ? (
            <div className="pgrid">
              <div className="stack">
                {waiting ? (
                  <section className="pcard pcard--key" aria-labelledby="h-q">
                    <h2 id="h-q">
                      {t.questions} <Count n={vm.questionsWaiting} lang={lang} />
                    </h2>
                    {/* (cr-9-T4, DS-89, BA-70, BA-89; state P14) the oldest question quoted,
                        who asked it, and how many more; its text only here and on the record */}
                    {vm.question == null ? (
                      <p>{t.questionsWaiting(v.n(vm.questionsWaiting))}</p>
                    ) : (
                      <p>
                        <b>
                          <bdi>{t.asked(askedBy(p, vm.question.author))}</bdi>
                        </b>{' '}
                        <bdi dir="auto">{quote(vm.question.text)}</bdi>
                      </p>
                    )}
                    {vm.question != null && vm.questionsWaiting > 1 ? (
                      <p className="small soft">{t.andMore(v.n(vm.questionsWaiting - 1))}</p>
                    ) : null}
                    <div className="btn-row">
                      <a className="btn btn--s" href={portalPaths.portal.record(lang)}>
                        {t.answer}
                      </a>
                    </div>
                  </section>
                ) : null}
                {step === null ? null : (
                  <section className="pcard" aria-labelledby="h-step">
                    <h2 id="h-step">{t.nextStep}</h2>
                    {step.surgery === null ? null : (
                      <p>
                        {t.surgery} <b>{v.dayWithYear(step.surgery.date)}</b>
                        {step.place === '' ? null : (
                          <>
                            {v.t.sep}
                            <bdi>{step.place}</bdi>
                          </>
                        )}
                      </p>
                    )}
                    {step.line === '' ? null : <p>{step.line}</p>}
                    {step.dueOn === null ? null : <p>{t.checkup(v.dayWithYear(step.dueOn))}</p>}
                    {step.note === '' ? null : (
                      <p>
                        <bdi dir="auto">{step.note}</bdi>
                      </p>
                    )}
                    {step.dueOn === null ? null : !booking ? (
                      <p>
                        {t.callCheckup}{' '}
                        <span className="pphone">
                          <OfficeTel ctx={ctx} />
                        </span>
                      </p>
                    ) : (
                      // (bug cr-8-audience-2-p3-1, MK-47) step 1 is sent for the open record with the
                      // check-up reason, so the answer is the doctor's times, not an empty step 1.
                      <form data-account="" method="post" action={portalPaths.portal.book(lang)}>
                        <Csrf value={vm.chrome.csrf} />
                        <input type="hidden" name="who" value={String(open.id)} />
                        <input type="hidden" name="whom" value="doctor" />
                        <input type="hidden" name="reason" value="post-op" />
                        <div className="btn-row">
                          <button className="btn btn--s" type="submit" data-sending={v.t.sending}>
                            <Icon name="calendar" />
                            {t.bookCheckup}
                          </button>
                        </div>
                      </form>
                    )}
                  </section>
                )}
              </div>
              <div className="stack">
                {vm.satisfaction === null ? null : (
                  <Satisfaction p={p} vm={vm} s={vm.satisfaction} />
                )}
                {vm.latestShared == null ? null : (
                  <section className="pcard" aria-labelledby="h-rec">
                    <h2 id="h-rec">{t.record}</h2>
                    <p>
                      {t.latest}{' '}
                      {vm.latestShared.heading === '' ? null : (
                        <>
                          <b>
                            <bdi dir="auto">{headingOf(p, vm.latestShared.heading)}</bdi>
                          </b>
                          {v.t.sep}
                        </>
                      )}
                      <bdi>{vm.latestShared.author.name}</bdi>
                      {v.t.sep}
                      {v.dayWithYear(tehranDate(vm.latestShared.sharedAt))}
                    </p>
                    <p>
                      <a href={portalPaths.portal.record(lang)}>{t.recordLink}</a>
                    </p>
                  </section>
                )}
              </div>
            </div>
          ) : null}
        </>
      )}
      <div className="btn-row">
        <a className="btn btn--line btn--wrap" href={telHref(ctx.config.office.phone)}>
          <Icon name="phone" />
          {t.phone} <bdi dir="ltr">{formatPhone(ctx.config.office.phone, lang)}</bdi>
        </a>
      </div>
    </Frame>
  )
}

/** R96, DS-86: one question after a seen visit, three answers in words, an optional box. */
function Satisfaction({
  p,
  vm,
  s,
}: {
  p: Page
  vm: PortalHomeVM
  s: NonNullable<PortalHomeVM['satisfaction']>
}): ReactElement {
  const { t, v, lang } = p
  const w = t.satisfaction
  return (
    <form
      data-account=""
      className="pcard"
      method="post"
      action={answered(portalPaths.portal.satisfaction(lang))}
    >
      <Csrf value={vm.chrome.csrf} />
      <input type="hidden" name="booking" value={String(s.bookingId)} />
      <fieldset className="field">
        <legend className="label sat__legend">{w.heading(v.shortDay(s.startsAt))}</legend>
        <div className="choices">
          {(['good', 'could_be_better', 'poor'] as const).map((a) => (
            <label className="choice" key={a}>
              <input type="radio" name="answer" value={a} required />
              {w[a]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label className="label" htmlFor="sat-c">
          {w.box} <span className="optional">{w.optional}</span>
        </label>
        <textarea
          className="input"
          id="sat-c"
          name="comment"
          maxLength={300}
          aria-describedby="sat-n sat-s"
        />
        <p className="hint" id="sat-n">
          {w.private}
        </p>
      </div>
      <Safety p={p} id="sat-s" />
      <div className="btn-row">
        <button className="btn btn--line btn--s" type="submit">
          {w.send}
        </button>
      </div>
    </form>
  )
}

// ---------- Visits (DS-87) ----------

export function PortalVisitsPage({
  ctx,
  vm,
  areas,
}: {
  ctx: PortalCtx
  vm: PortalVisitsVM
  areas: readonly AreaSummary[]
}): ReactElement {
  const p = usePage(ctx, vm.chrome, areas)
  const { t, v, lang } = p
  const past = [...vm.past]
    .filter((x) => x.status === 'arrived' || x.status === 'in_exam' || x.status === 'seen')
    .sort((a, b) => (a.startsAt < b.startsAt ? 1 : -1))
  return (
    <Frame p={p} vm={vm} section="visits" back="visits">
      <h1>{heading(p, vm, t.visitsHeading)}</h1>
      <section className="stack" aria-labelledby="v-up">
        <h2 id="v-up">{t.upcoming}</h2>
        {vm.upcoming.length === 0 ? (
          <p>{t.noVisit}</p>
        ) : (
          <ol className="rows">
            {vm.upcoming.map((x) => (
              <li className="row" key={x.bookingId}>
                <span className="row__time">{v.time(x.startsAt)}</span>
                <div className="row__main">
                  <p className="row__name">
                    <span>{v.dayWithYear(tehranDate(x.startsAt))}</span>
                  </p>
                  <p className="row__meta">
                    <span>{t.withDoctor(x.doctor.name)}</span>
                    <span>{reasonName(p, x)}</span>
                  </p>
                </div>
                {/* (bug cr-11-sit4-mobile-3) A sentence with the office's number has the row's width. */}
                {x.mustChange === true ? <MustChange p={p} /> : null}
                {x.cancellable ? null : (
                  <Notice line lang={lang} className="callus">
                    {t.tooLate} <OfficeTel ctx={ctx} />
                  </Notice>
                )}
                <div className="row__act">
                  {x.cancellable ? (
                    <form data-account="" method="post" action={portalPaths.portal.cancel(lang)}>
                      <Csrf value={vm.chrome.csrf} />
                      <input type="hidden" name="booking" value={String(x.bookingId)} />
                      <button className="btn btn--line btn--s" type="submit">
                        {t.cancel}
                      </button>
                    </form>
                  ) : null}
                  <a className="btn btn--quiet btn--s" href={paths.office(lang)}>
                    {t.directions}
                  </a>
                </div>
              </li>
            ))}
          </ol>
        )}
        <p className="small soft">{t.cancelRule}</p>
        {/* (openapi 1.27.10, Q20, DS-192) Booking is off in this language: whom to call instead. */}
        {serviceOn(vm, 'booking') ? (
          <div className="btn-row">
            <a className="btn" href={portalPaths.portal.book(lang)}>
              <Icon name="calendar" />
              {t.book}
            </a>
          </div>
        ) : (
          <Notice line lang={lang} className="callus">
            {dict(lang).bookingOff.text}: <OfficeTel ctx={ctx} />
          </Notice>
        )}
      </section>
      <section className="stack" aria-labelledby="v-past">
        <h2 id="v-past">{t.past}</h2>
        {past.length === 0 ? (
          <p className="soft">{t.noPast}</p>
        ) : (
          <ol className="rows">
            {past.map((x) => (
              <li className="row" key={x.bookingId}>
                <span className="row__time">{v.time(x.startsAt)}</span>
                <div className="row__main">
                  <p className="row__name">
                    <span>{v.dayWithYear(tehranDate(x.startsAt))}</span>
                    <span className="tag">
                      <Icon name="check" />
                      {t.visited}
                    </span>
                  </p>
                  <p className="row__meta">
                    <span>{t.withDoctor(x.doctor.name)}</span>
                    <span>{reasonName(p, x)}</span>
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </Frame>
  )
}

// ---------- Cancel (P6, P7) ----------

export function PortalCancelPage({
  ctx,
  vm,
  areas,
}: {
  ctx: PortalCtx
  vm: PortalCancelVM
  areas: readonly AreaSummary[]
}): ReactElement {
  const p = usePage(ctx, vm.chrome, areas)
  const { t, v, lang } = p
  return (
    <Frame p={p} vm={vm} section="visits" back="visits">
      {/* (bug cr-11-sit7-accessibility-2-2) focus on the question, without the script too */}
      {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the design moves focus to it */}
      <h1 tabIndex={-1} data-focus="heading" autoFocus>
        {t.cancelHeading(
          v.when(vm.visit.startsAt),
          vm.open === null ? '' : nameFor(p.lang, vm.open),
        )}
      </h1>
      {vm.problem === 'too_late' || !vm.visit.cancellable ? (
        <>
          <Notice line lang={lang} role="status" className="callus">
            {t.tooLate} <OfficeTel ctx={ctx} />
          </Notice>
          <div className="btn-row">
            <a className="btn btn--line" href={portalPaths.portal.visits(lang)}>
              {t.keep}
            </a>
          </div>
        </>
      ) : (
        <form
          data-account=""
          className="stack"
          method="post"
          action={answered(portalPaths.portal.cancel(lang))}
        >
          <Csrf value={vm.chrome.csrf} />
          <input type="hidden" name="booking" value={String(vm.visit.bookingId)} />
          <input type="hidden" name="confirm" value="yes" />
          <p>
            {t.withDoctor(vm.visit.doctor.name)} · {reasonName(p, vm.visit)}
          </p>
          <p>{t.cancelOpens}</p>
          <div className="btn-row">
            <button className="btn" type="submit">
              {t.cancelDo}
            </button>
            <a className="btn btn--line" href={portalPaths.portal.visits(lang)}>
              {t.keep}
            </a>
          </div>
        </form>
      )}
    </Frame>
  )
}

// ---------- Details (DS-78) ----------

function listName(p: Page, key: string, list: readonly { key: string; fa: string; en: string }[]) {
  const r = p.v.t.record
  if (key === 'other') return r.insurerOther
  if (key === 'none') return r.insurerNone
  return list.find((i) => i.key === key)?.[p.lang] ?? key
}

export function PortalDetailsPage({
  ctx,
  vm,
  areas,
}: {
  ctx: PortalCtx
  vm: PortalDetailsVM
  areas: readonly AreaSummary[]
}): ReactElement {
  const p = usePage(ctx, vm.chrome, areas)
  const { t, v, lang } = p
  const r = v.t.record
  const d = vm.details
  const cfg = ctx.config.portal
  const english = `${d.firstEn ?? ''} ${d.lastEn ?? ''}`.trim()
  const emName = d.emName === '' ? `${d.emFirst ?? ''} ${d.emLast ?? ''}`.trim() : d.emName
  const changed = new Set<string>((vm.waiting?.rows ?? []).map((x) => x.field))
  const mark = (...fields: string[]) =>
    fields.some((f) => changed.has(f)) ? (
      <>
        {' '}
        <span className="tag tag--new">{t.waitingTag}</span>
      </>
    ) : null
  const phone = (x: Phone | null) =>
    x === null ? null : (
      <bdi dir="ltr" className="tel">
        {v.phone(x)}
      </bdi>
    )
  const fact = (term: string, value: ReactNode, ...fields: string[]) => (
    <>
      <dt>{term}</dt>
      {value === null || value === '' ? (
        <dd className="soft unset">
          {t.notSet}
          {mark(...fields)}
        </dd>
      ) : (
        <dd>
          {value}
          {mark(...fields)}
        </dd>
      )}
    </>
  )
  const join = (...xs: (string | null)[]) => xs.filter((x) => x !== null && x !== '').join(v.t.sep)
  return (
    <Frame p={p} vm={vm} section="details" back="details">
      <h1>{heading(p, vm, t.detailsHeading)}</h1>
      {/* (openapi 1.27.10) The request to delete was for a record that is no longer the open one. */}
      {vm.problem === 'other_record' ? (
        <Problem lang={lang} text={t.erase.otherRecord} errors={[]} />
      ) : null}
      {vm.waiting === null ? null : (
        <Notice line lang={lang} role="status">
          <b className="waits">{t.waiting}</b> {v.dayWithYear(tehranDate(vm.waiting.at))}.{' '}
          {portalDict(lang).notices.change_sent}
        </Notice>
      )}
      {vm.open === null ? null : (
        <dl className="kv narrow">
          {fact(t.number, <PatientNo value={vm.open.number} lang={lang} />)}
          {/* The two names are two facts: this one is as typed, in both languages. */}
          {fact(t.name, <bdi>{nameFor('fa', d)}</bdi>, 'first', 'last')}
          {english === '' && !changed.has('first_en') && !changed.has('last_en')
            ? null
            : fact(
                t.nameEn,
                english === '' ? null : <bdi dir="ltr">{english}</bdi>,
                'first_en',
                'last_en',
              )}
          {fact(r.father, d.father, 'father')}
          {fact(r.nid, d.nid === '' ? null : <bdi dir="ltr">{v.digits(d.nid)}</bdi>, 'nid')}
          {fact(
            r.passport,
            d.passport === '' ? null : <bdi dir="ltr">{d.passport}</bdi>,
            'passport',
          )}
          {fact(
            r.nationality,
            d.nationality === '' ? null : v.country(d.nationality),
            'nationality',
          )}
          {fact(r.birth, d.birth === null ? null : v.date(d.birth), 'birth')}
          {fact(r.sex, d.sex === '' ? null : d.sex === 'female' ? r.female : r.male, 'sex')}
          {fact(r.tel, phone(d.tel), 'tel')}
          {fact(r.landline, phone(d.landline), 'landline')}
          {fact(r.email, d.email === '' ? null : <bdi dir="ltr">{d.email}</bdi>, 'email')}
          {fact(
            r.address,
            join(
              d.province === '' ? null : listName(p, d.province, cfg.provinces),
              d.city,
              d.address,
              d.postal === '' ? null : v.digits(d.postal),
            ),
            'province',
            'city',
            'address',
            'postal',
          )}
          {fact(
            r.insurer,
            join(
              d.insurer === '' ? null : listName(p, d.insurer, cfg.insurers.basic),
              d.insuranceNo === '' ? null : v.digits(d.insuranceNo),
            ),
            'insurer',
            'insurance_no',
          )}
          {fact(
            r.supp,
            join(
              d.supp === '' ? null : listName(p, d.supp, cfg.insurers.supplementary),
              d.suppNo === '' ? null : v.digits(d.suppNo),
            ),
            'supp',
            'supp_no',
          )}
          {fact(
            r.emName.replace(/:.*$/, ''),
            join(emName, d.emRel, d.emTel === null ? null : v.phone(d.emTel)),
            'em_name',
            'em_first',
            'em_last',
            'em_rel',
            'em_tel',
          )}
        </dl>
      )}
      <div className="btn-row">
        {vm.open === null ? null : (
          <a className="btn btn--line" href={portalPaths.portal.change(lang)}>
            {t.changeAsk}
          </a>
        )}
        {vm.chrome.acting === null ? (
          <a className="btn btn--quiet" href={portalPaths.password(lang)}>
            {portalDict(lang).changePassword}
          </a>
        ) : null}
      </div>
      <Erase p={p} vm={vm} />
      <p className="small soft narrow">
        {t.numberStays}
        {vm.declined === null ? null : (
          <>
            {' '}
            {t.declined(vm.declined.reply)} ({v.dayWithYear(tehranDate(vm.declined.at))})
          </>
        )}
      </p>
    </Frame>
  )
}

/** (cr-11-T55; R103, DS-111, patient.fa.html#details) The quiet request to delete the open record's
 *  information. The button opens its question in place, without script; the form behind it carries
 *  the "yes" and the record it was drawn for (openapi 1.27.9). Nothing to press while the admin
 *  acts as the patient (Q10) or while a request waits. */
function Erase({ p, vm }: { p: Page; vm: PortalDetailsVM }): ReactElement | null {
  const { t, v, lang } = p
  const w = t.erase
  const waiting = vm.eraseWaiting === true
  const declined = waiting ? null : (vm.eraseDeclined ?? null)
  const asks = vm.chrome.acting === null && !waiting
  if (vm.open === null || !(asks || waiting || declined !== null)) return null
  return (
    <section className="erase stack-s narrow" aria-labelledby="del-h">
      <h2 id="del-h">{w.heading}</h2>
      {waiting ? (
        // (bug cr-11-sit9-accessibility-2-2) A request sent a second time is answered with this page
        // and no notice, at the address's #done: this is its answer. The frame's notice has the id
        // when there is one.
        <Notice
          line
          lang={lang}
          role="status"
          {...(vm.chrome.notice === null ? { id: 'done', target: true } : {})}
        >
          {w.waiting}
        </Notice>
      ) : null}
      {declined === null ? null : (
        <p className="small soft">
          <bdi>{w.declined(declined.reply)}</bdi> ({v.dayWithYear(tehranDate(declined.at))})
        </p>
      )}
      {asks ? (
        <details className="more">
          <summary className="btn btn--quiet btn--s">{w.ask}</summary>
          <form
            className="stack-s"
            data-account=""
            method="post"
            action={answered(portalPaths.portal.erase(lang))}
          >
            <Csrf value={vm.chrome.csrf} />
            <OfRecord vm={vm} />
            <input type="hidden" name="sure" value="yes" />
            <h3>{heading(p, vm, w.question)}</h3>
            <p>{w.what}</p>
            <div className="btn-row">
              <button className="btn btn--line" type="submit" data-sending={v.t.sending}>
                {w.send}
              </button>
            </div>
          </form>
        </details>
      ) : null}
      <p className="small soft">{w.phones}</p>
    </section>
  )
}
// ---------- Change request (R82) and adding a person (R65) ----------

interface F {
  prefix: string
  values: FormValues
  errors: readonly FieldError[]
}
const valOf = (f: F, name: string, fallback = '') => {
  const x = f.values[name as keyof FormValues]
  return typeof x === 'string' ? x : fallback
}
const errOf = (f: F, name: string) => f.errors.find((e) => e.field === name)

function Field({
  p,
  f,
  name,
  label,
  kind = 'text',
  optional = false,
  hint,
  max,
  auto,
}: {
  p: Page
  f: F
  name: string
  label: string
  kind?: 'text' | 'tel' | 'email' | 'numeric' | 'area'
  optional?: boolean
  hint?: string | undefined
  max?: number
  auto?: string | undefined
}): ReactElement {
  const id = `${f.prefix}-${name}`
  const e = errOf(f, name)
  const described = [hint === undefined ? null : `${id}-h`, e === undefined ? null : `${id}-e`]
    .filter(Boolean)
    .join(' ')
  const common = {
    className: kind === 'text' || kind === 'area' ? 'input' : 'input input--tel',
    id,
    name,
    maxLength: max,
    autoComplete: auto ?? 'off',
    defaultValue: valOf(f, name),
    'aria-invalid': e === undefined ? undefined : true,
    'aria-describedby': described === '' ? undefined : described,
  }
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {label}
        {optional ? (
          <>
            {' '}
            <span className="optional">{p.t.satisfaction.optional}</span>
          </>
        ) : null}
      </label>
      {kind === 'area' ? (
        <textarea {...common} />
      ) : (
        <input
          {...common}
          type={kind === 'tel' ? 'tel' : kind === 'email' ? 'email' : 'text'}
          inputMode={kind === 'tel' ? 'tel' : kind === 'numeric' ? 'numeric' : undefined}
        />
      )}
      {hint === undefined ? null : (
        <p className="hint" id={`${id}-h`}>
          {hint}
        </p>
      )}
      {e === undefined ? null : (
        <p className="error" id={`${id}-e`}>
          <Icon name="stop" />
          {errorText(p, e)}
        </p>
      )}
    </div>
  )
}

function Choose({
  p,
  f,
  name,
  label,
  options,
}: {
  p: Page
  f: F
  name: string
  label: string
  options: readonly (readonly [string, string])[]
}): ReactElement {
  const id = `${f.prefix}-${name}`
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <select className="input" id={id} name={name} defaultValue={valOf(f, name)}>
        <option value="">{p.v.t.record.choose}</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </div>
  )
}

/** Three date fields (P16): Jalali on a Persian page, Gregorian on an English one. `own`: the date is
 *  the reader's (bug cr-11-sit4-accessibility-2-3; WCAG 1.3.5). A browser keeps a birthday in the
 *  Gregorian calendar only, so on a Persian page it would fill in a wrong date: there it stays off. */
function Birth({
  p,
  f,
  required,
  own = false,
}: {
  p: Page
  f: F
  required: boolean
  own?: boolean
}): ReactElement {
  const auto = (part: 'day' | 'month' | 'year') => (own && p.lang === 'en' ? `bday-${part}` : 'off')
  const r = p.v.t.record
  const e = errOf(f, 'birth')
  const id = `${f.prefix}-birth`
  return (
    <fieldset
      className="field"
      id={id}
      tabIndex={e === undefined ? undefined : -1}
      aria-describedby={e === undefined ? undefined : `${id}-e`}
    >
      <legend className="label">
        {r.birth}
        {required ? null : (
          <>
            {' '}
            <span className="optional">{p.t.satisfaction.optional}</span>
          </>
        )}
      </legend>
      <div className="date3">
        <div className="field">
          <label className="label small" htmlFor={`${id}_day`}>
            {r.day}
          </label>
          <input
            className="input"
            id={`${id}_day`}
            name="birth_day"
            inputMode="numeric"
            autoComplete={auto('day')}
            maxLength={2}
            defaultValue={valOf(f, 'birth_day')}
            aria-invalid={e === undefined ? undefined : true}
          />
        </div>
        <div className="field">
          <label className="label small" htmlFor={`${id}_month`}>
            {r.month}
          </label>
          <select
            className="input"
            id={`${id}_month`}
            name="birth_month"
            autoComplete={auto('month')}
            defaultValue={valOf(f, 'birth_month')}
            aria-invalid={e === undefined ? undefined : true}
          >
            <option value="">{r.choose}</option>
            {r.months.map((m, i) => (
              <option key={m} value={String(i + 1)}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label small" htmlFor={`${id}_year`}>
            {r.year}
          </label>
          <input
            className="input"
            id={`${id}_year`}
            name="birth_year"
            inputMode="numeric"
            autoComplete={auto('year')}
            maxLength={4}
            defaultValue={valOf(f, 'birth_year')}
            aria-invalid={e === undefined ? undefined : true}
          />
        </div>
      </div>
      {e === undefined ? null : (
        <p className="error" id={`${id}-e`}>
          <Icon name="stop" />
          {errorText(p, e)}
        </p>
      )}
    </fieldset>
  )
}

/** (openapi 1.27.9, bug cr-11-sit2-functional-3-03) The record the form was drawn for: the server
 *  takes nothing for another one that was opened meanwhile in this account. */
export function OfRecord({ vm }: { vm: PortalBaseVM }): ReactElement | null {
  return vm.open === null ? null : <input type="hidden" name="record" value={String(vm.open.id)} />
}

/** (R2b, DS-100) The English spelling is the public forms' own part, with their words. */
const englishOf = (p: Page, f: F): FormCtx => ({ ...f, lang: p.lang, form: 'booking' })

/** The longest name a form takes (shared, `pair`). */
const NAME_MAX = 40

/** The change form's starting values: the stored details, the date in the page's calendar. */
function valuesOf(v: StaffView, d: RecordDetailsVM): FormValues {
  // As stored: the phone field divides it into its three parts.
  const phone = (x: Phone | null) => x ?? ''
  const date =
    d.birth === null
      ? null
      : v.lang === 'fa'
        ? jalaliOf(d.birth)
        : {
            year: Number(d.birth.slice(0, 4)),
            month: Number(d.birth.slice(5, 7)),
            day: Number(d.birth.slice(8, 10)),
          }
  return {
    first: d.first,
    last: d.last,
    first_en: d.firstEn ?? '',
    last_en: d.lastEn ?? '',
    father: d.father,
    nid: d.nid,
    birth_year: date === null ? '' : String(date.year),
    birth_month: date === null ? '' : String(date.month),
    birth_day: date === null ? '' : String(date.day),
    tel: phone(d.tel),
    email: d.email,
    landline: phone(d.landline),
    province: d.province,
    city: d.city,
    address: d.address,
    postal: d.postal,
    em_first: d.emFirst ?? '',
    em_last: d.emLast ?? '',
    em_rel: d.emRel,
    em_tel: phone(d.emTel),
    insurer: d.insurer,
    insurance_no: d.insuranceNo,
    supp: d.supp,
    supp_no: d.suppNo,
  }
}

export function PortalChangePage({
  ctx,
  vm,
  areas,
}: {
  ctx: PortalCtx
  vm: PortalChangeVM
  areas: readonly AreaSummary[]
}): ReactElement {
  const p = usePage(ctx, vm.chrome, areas)
  const { t, v, lang } = p
  const r = v.t.record
  const cfg = ctx.config.portal
  // (openapi 1.27.9) What was typed for another record is not shown here.
  const sent = Object.keys(vm.form.values).length > 0 && vm.form.problem !== 'other_record'
  const f: F = {
    prefix: 'c',
    // A refused form keeps what was sent; a field it did not send shows the stored value.
    values: sent ? { ...valuesOf(v, vm.details), ...vm.form.values } : valuesOf(v, vm.details),
    errors: vm.form.errors,
  }
  // Autofill puts in the details of the person at the keyboard: right for their own record only.
  const own = vm.open?.relationship === 'self'
  const auto = (what: string) => (own ? what : undefined)
  const phone = (field: PhoneFieldName, legend: string, optional = true) => (
    <PhoneField
      {...staffPhone(v, { ...f, messages: {} }, field)}
      says={(e) => errorWords(p, e, true)}
      autofill={own && field === 'tel'}
      legend={legend}
      mark={optional ? t.satisfaction.optional : undefined}
      optional
    />
  )
  const d = vm.details
  const oneName = d.emName !== '' && (d.emFirst ?? '') === '' && (d.emLast ?? '') === ''
  const insurers = (list: readonly { key: string; fa: string; en: string }[]) =>
    [
      ...list.map((i) => [i.key, i[lang]] as const),
      ['other', r.insurerOther] as const,
      ['none', r.insurerNone] as const,
    ] as const
  return (
    <Frame p={p} vm={vm} section="details" back="details">
      <h1>{heading(p, vm, t.changeHeading)}</h1>
      {vm.form.problem === null ? null : (
        <Problem lang={lang} text={t.changeProblems[vm.form.problem]} errors={vm.form.errors} />
      )}
      <form
        data-account=""
        className="form"
        method="post"
        action={answered(portalPaths.portal.change(lang))}
        noValidate
      >
        <Csrf value={vm.chrome.csrf} />
        <OfRecord vm={vm} />
        <Summary
          p={p}
          errors={vm.form.errors}
          prefix="c"
          words={
            vm.form.errors.some((e) => foreignLandline(f.values, e))
              ? { landline: dict(lang).forms.phone.errors.tel?.invalid }
              : undefined
          }
        />
        <p className="sees">
          <Icon name="user" />
          {t.sees}
        </p>
        <p className="hint">{t.changeHint}</p>
        <div className="pairs">
          <Field
            p={p}
            f={f}
            name="first"
            label={r.first}
            max={NAME_MAX}
            auto={auto('given-name')}
          />
          <Field p={p} f={f} name="last" label={r.last} max={NAME_MAX} auto={auto('family-name')} />
        </div>
        <EnglishName f={englishOf(p, f)} />
        {phone('tel', r.tel, false)}
        <Field
          p={p}
          f={f}
          name="email"
          label={r.email}
          kind="email"
          max={254}
          auto={auto('email')}
          hint={own ? t.emailSignsIn : undefined}
        />
        <div className="pairs">
          <Field p={p} f={f} name="father" label={r.father} max={60} optional />
          <Field p={p} f={f} name="nid" label={r.nid} kind="numeric" max={12} optional />
        </div>
        <Birth p={p} f={f} required={false} own={own} />
        {phone('landline', r.landline)}
        <div className="pairs">
          <Choose
            p={p}
            f={f}
            name="province"
            label={r.province}
            options={cfg.provinces.map((x) => [x.key, x[lang]] as const)}
          />
          <Field p={p} f={f} name="city" label={r.city} max={60} auto={auto('address-level2')} />
        </div>
        <Field
          p={p}
          f={f}
          name="address"
          label={r.address}
          kind="area"
          max={300}
          auto={auto('street-address')}
        />
        <Field
          p={p}
          f={f}
          name="postal"
          label={r.postal}
          kind="numeric"
          max={12}
          optional
          hint={r.postalHint}
          auto={auto('postal-code')}
        />
        <div className="pairs">
          <Choose
            p={p}
            f={f}
            name="insurer"
            label={r.insurer}
            options={insurers(cfg.insurers.basic)}
          />
          <Field p={p} f={f} name="insurance_no" label={r.insuranceNo} kind="numeric" max={30} />
          <Choose
            p={p}
            f={f}
            name="supp"
            label={r.supp}
            options={insurers(cfg.insurers.supplementary)}
          />
          <Field p={p} f={f} name="supp_no" label={r.suppNo} kind="numeric" max={30} />
        </div>
        <div className="pairs">
          <Field
            p={p}
            f={f}
            name="em_first"
            label={r.emFirst}
            max={NAME_MAX}
            optional
            hint={oneName ? t.emStored(d.emName) : undefined}
          />
          <Field p={p} f={f} name="em_last" label={r.emLast} max={NAME_MAX} optional />
          <Field p={p} f={f} name="em_rel" label={r.emRel} max={40} optional />
        </div>
        {phone('em_tel', r.emTel)}
        <Safety p={p} id="c-safety" />
        <div className="btn-row">
          <button className="btn" type="submit" data-sending={v.t.sending}>
            {t.send}
          </button>
          <a className="btn btn--line" href={portalPaths.portal.details(lang)}>
            {t.cancelForm}
          </a>
        </div>
      </form>
    </Frame>
  )
}

export function PortalAddPersonPage({
  ctx,
  vm,
  areas,
}: {
  ctx: PortalCtx
  vm: PortalAddPersonVM
  areas: readonly AreaSummary[]
}): ReactElement {
  const p = usePage(ctx, vm.chrome, areas)
  const { t, v, lang } = p
  const r = v.t.record
  const f: F = { prefix: 'a', values: vm.form.values, errors: vm.form.errors }
  // (cr-9-T4, DS-88, BA-57; bug cr-8-audience-2-p2-1) no relationship is chosen when the form
  // opens; one must be (state P13)
  const chosen = valOf(f, 'rel', '')
  const relErr = errOf(f, 'rel')
  const onlyRel = relErr !== undefined && vm.form.errors.length === 1
  return (
    <Frame p={p} vm={vm} section="home" back="home">
      <h1>{t.addHeading}</h1>
      {vm.form.problem === null ? null : (
        <Problem lang={lang} text={t.addProblems[vm.form.problem]} errors={vm.form.errors} />
      )}
      <form
        data-account=""
        className="form"
        method="post"
        action={answered(portalPaths.portal.addPerson(lang))}
        noValidate
      >
        <Csrf value={vm.chrome.csrf} />
        <input type="hidden" name="form_token" value={vm.form.token} />
        <Summary p={p} errors={vm.form.errors} prefix="a" focus={!onlyRel} />
        <p className="hint">{t.addHint}</p>
        <div className="pairs">
          <Field p={p} f={f} name="first" label={r.first} max={NAME_MAX} />
          <Field p={p} f={f} name="last" label={r.last} max={NAME_MAX} />
        </div>
        <EnglishName f={englishOf(p, f)} />
        <Birth p={p} f={f} required />
        <fieldset
          className="field"
          id="a-rel-g"
          aria-describedby={relErr === undefined ? undefined : 'a-rel-e'}
        >
          <legend className="label">{t.relLegend}</legend>
          <div className="choices choices--row">
            {ADD_RELS.map(([card, rel], i) => (
              <label className="choice" key={rel}>
                {/* the summary's link and the page's focus land on the first choice (P13) */}
                {/* eslint-disable-next-line jsx-a11y/role-supports-aria-props */}
                <input
                  type="radio"
                  name="rel"
                  value={rel}
                  id={i === 0 ? 'a-rel' : undefined}
                  required
                  defaultChecked={chosen === rel}
                  aria-invalid={relErr === undefined ? undefined : true}
                  data-focus={i === 0 && onlyRel ? 'field' : undefined}
                  // eslint-disable-next-line jsx-a11y/no-autofocus -- P13, without the script too
                  autoFocus={i === 0 && onlyRel}
                />
                {t.rels[card]}
              </label>
            ))}
          </div>
          {relErr === undefined ? null : (
            <p className="error" id="a-rel-e">
              <Icon name="stop" />
              {errorText(p, relErr)}
            </p>
          )}
        </fieldset>
        <div className="btn-row">
          <button className="btn" type="submit" data-sending={v.t.sending}>
            {t.add}
          </button>
          <a className="btn btn--line" href={portalPaths.portal.home(lang)}>
            {t.cancelForm}
          </a>
        </div>
      </form>
    </Frame>
  )
}
