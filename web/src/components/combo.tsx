// (cr-11-T88; cr-11-52, cr-11-53, R106; openapi Q15 and Q16; design-spec "The look-up") The one
// look-up of the portal, for staff only. Without script it is a label, a hint, a field and a Search
// button in a form that is sent by POST. combo.js makes the field a combobox (ARIA 1.2), asks for
// the piece `Suggestions` draws, and moves in it; every word it shows or announces is in the page
// or in the piece.
//   Combo       the field, for a page that is itself the search (Patients, acting as a user);
//   PickField   the same field in a longer form, that takes one chosen person (Q16);
//   Suggestions the answer of /staff/suggest/ (x-render: staffPortal.suggest).
import { jalaliOf, matchRange, nameFor, portalPaths, typedBeside } from '@clinic/shared/core'
import type {
  CoreLang,
  LoginSuggestionVM,
  PatientSuggestionVM,
  PersonNames,
  PickVM,
  SuggestPlace,
  SuggestVM,
} from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { portalDict, type PortalDict } from '../i18n/portal.js'
import { Icon } from './icons.js'
import { Notice } from './notice.js'
import { Code, num, roleName } from './portal-chrome.js'

type Kind = SuggestVM['kind']
type Person = PatientSuggestionVM | LoginSuggestionVM

const isPatient = (p: Person): p is PatientSuggestionVM => 'telEnd' in p
/** (Q25) A login's two names come from the server, made by the same rule. */
const namesOf = (p: Person, lang: CoreLang): { name: string; typed: string } =>
  isPatient(p)
    ? { name: nameFor(lang, p), typed: typedBeside(lang, p) }
    : { name: p.name, typed: p.typed ?? '' }

/** What the page address or the form carries for this person, and all the option holds beside its
 *  words (Q15): a merge names a record by its number, a link names a login by its sign-in. */
const valueOf = (p: Person, kind: Kind, place?: SuggestPlace): string =>
  isPatient(p)
    ? place === 'merge'
      ? p.number
      : String(p.id)
    : kind === 'logins'
      ? p.signIn
      : String(p.id)

/** The name with the typed letters underlined, not bold: joined letters stay one run. */
function Name({ name, q }: { name: string; q: string }): ReactElement {
  const at = matchRange(name, q)
  if (at === null) return <>{name}</>
  return (
    <>
      {name.slice(0, at.start)}
      <mark>{name.slice(at.start, at.end)}</mark>
      {name.slice(at.end)}
    </>
  )
}

/** (cr-11-T176, BA-167, DS-202) The name as typed: the first item of the soft line under the English
 *  spelling, on an English page where staff choose or confirm one person. It wraps between its parts. */
function TypedName({
  typed,
  q = '',
  soft = false,
}: {
  typed: string
  q?: string
  soft?: boolean
}): ReactElement | null {
  return typed === '' ? null : (
    <bdi className={soft ? 'name-wrap small soft' : 'name-wrap'} lang="fa" dir="rtl">
      <Name name={typed} q={q} />
    </bdi>
  )
}

/** The same for a record: nothing on a Persian page, or without a whole English spelling. */
export function Typed({
  person,
  lang,
  soft = false,
}: {
  person: PersonNames
  lang: CoreLang
  /** Beside the name on a line that is not itself the soft one. */
  soft?: boolean
}): ReactElement | null {
  return <TypedName typed={typedBeside(lang, person)} soft={soft} />
}

/** A person in three parts. They are read in this order (BA-128: name, numbers, marks) and drawn
 *  with the marks beside the name (DS-136). */
function PersonLines({
  person: p,
  q = '',
  lang,
  t,
}: {
  person: Person
  q?: string
  lang: CoreLang
  t: PortalDict
}): ReactElement {
  const w = t.combo
  const { name, typed } = namesOf(p, lang)
  const year = !isPatient(p)
    ? null
    : p.birth !== null && lang === 'fa'
      ? jalaliOf(p.birth).year
      : p.birthYear
  const marks = isPatient(p)
    ? [
        p.verified ? '' : w.marks.unverified,
        p.possibleDuplicate ? w.marks.duplicate : '',
        p.archived ? w.marks.archived : '',
      ]
    : [p.disabled ? w.marks.disabled : '']
  return (
    <>
      <bdi className="combo__who">
        <Name name={name} q={q} />
      </bdi>{' '}
      <span className="combo__meta">
        <TypedName typed={typed} q={q} />
        {typed === '' ? null : ' '}
        {isPatient(p) ? (
          <>
            <span>
              {w.number} <Code>{num(p.number, lang)}</Code>
            </span>{' '}
            {year === null ? null : (
              <span>
                {w.born} {num(year, lang)}
              </span>
            )}{' '}
            {p.telEnd === '' ? null : (
              <span data-tel="">
                {w.tel} <Code>{num(p.telEnd, lang)}</Code>
              </span>
            )}
          </>
        ) : (
          <span>
            {w.signIn} <Code>{/^\d+$/.test(p.signIn) ? num(p.signIn, lang) : p.signIn}</Code>
          </span>
        )}
      </span>{' '}
      <span className="combo__marks">
        {isPatient(p) ? null : <span className="tag">{roleName(t, p.role, p.title)}</span>}
        {marks
          .filter((m) => m !== '')
          .map((m) => (
            <span key={m} className="tag tag--off">
              {m}
            </span>
          ))}
      </span>
    </>
  )
}

/** A line of the box: a message, or the count above the options. */
function Line({ icon, children }: { icon?: 'info' | 'stop'; children: ReactNode }): ReactElement {
  return (
    <p className={icon === 'stop' ? 'combo__msg combo__msg--error' : 'combo__msg'}>
      {icon === undefined ? null : <Icon name={icon} />}
      <span>{children}</span>
    </p>
  )
}

/** The answer to what is typed: the box's lines, its options, and the sentence to announce. */
export function Suggestions({ vm }: { vm: SuggestVM }): ReactElement {
  const t = portalDict(vm.lang)
  const w = t.combo
  const people = vm.kind === 'patients' ? 'patients' : 'users'
  const place = vm.kind === 'patients' ? vm.place : undefined
  const offer = vm.state === 'none' && vm.kind === 'patients' ? vm.offer : null
  const items: Person[] = vm.state === 'results' ? vm.items : []
  const n = num(items.length, vm.lang)
  // With more than it may show, the server does not say how many there are (SuggestVM.more).
  const count = vm.more ? w.more(n) : w.found[people](n, items.length === 1)
  const say =
    vm.state === 'paused'
      ? w.paused
      : vm.state === 'none'
        ? w.none[vm.kind](vm.q)
        : vm.more
          ? `${count} ${w.keys}`
          : `${count}. ${w.keys}`
  return (
    <div data-suggest={vm.state}>
      {vm.state === 'results' ? (
        vm.more ? null : (
          <Line>{count}</Line>
        )
      ) : (
        <Line icon={vm.state === 'paused' ? 'stop' : 'info'}>{say}</Line>
      )}
      <div
        className="combo__list"
        role="listbox"
        aria-label={w.list[people]}
        hidden={items.length === 0 && offer === null}
      >
        {items.map((p) => (
          <div
            key={valueOf(p, vm.kind, place)}
            className="combo__opt"
            role="option"
            aria-selected="false"
            data-value={valueOf(p, vm.kind, place)}
          >
            <PersonLines person={p} q={vm.q} lang={vm.lang} t={t} />
          </div>
        ))}
        {offer === null ? null : (
          <div
            className="combo__opt combo__opt--act"
            role="option"
            aria-selected="false"
            data-act={offer}
          >
            <Icon name={offer === 'create' ? 'plus' : 'chev'} />
            <span>{w.offer[offer]}</span>
          </div>
        )}
      </div>
      {vm.more ? <p className="combo__more">{count}</p> : null}
      <p hidden data-say="">
        {say}
      </p>
    </div>
  )
}

interface FieldProps {
  id: string
  /** The field's name: `q` on a page that is the search, `F_q` in a longer form (Q16). */
  name: string
  lang: CoreLang
  kind: Kind
  label: string
  hint: string
  value: string
  error?: string | null
  /** The Search button; in a longer form it is `find=F` and asks for nothing else. */
  find?: string
  /** (cr-11-T68) What the search goes by beside the text, before its button. */
  before?: ReactNode
  children?: ReactNode
  /** (cr-11-T91) The first wrong field of a form without a summary takes focus. */
  focus?: boolean
}

function Field(p: FieldProps): ReactElement {
  const t = portalDict(p.lang)
  const w = t.combo
  const error = p.error ?? null
  return (
    <>
      <label className="label" htmlFor={p.id}>
        {p.label}
      </label>
      <p className="hint" id={`${p.id}-h`}>
        {p.hint}
      </p>
      <div className="combo__row">
        <div className="combo__box">
          <span className="combo__ic">
            <Icon name="search" />
          </span>
          <input
            className="input"
            id={p.id}
            name={p.name}
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck="false"
            maxLength={80}
            defaultValue={p.value}
            data-focus={p.focus === true ? 'field' : undefined}
            // (bug cr-11-sit7-accessibility-2) without the script too, as `focusField` of the staff forms
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the design moves focus to the refused field
            autoFocus={p.focus === true}
            aria-invalid={error === null ? undefined : true}
            aria-describedby={error === null ? `${p.id}-h` : `${p.id}-h ${p.id}-e`}
          />
          <span className="combo__spin" aria-hidden="true" hidden />
          <button className="combo__clear" type="button" aria-label={w.clear} hidden>
            <Icon name="close" />
          </button>
          <div className="combo__pop" hidden>
            <div
              className="combo__list"
              role="listbox"
              id={`${p.id}-list`}
              aria-label={w.list[p.kind === 'patients' ? 'patients' : 'users']}
              hidden
            />
          </div>
        </div>
        {p.before}
        <button
          className="btn btn--line"
          type="submit"
          name={p.find === undefined ? undefined : 'find'}
          value={p.find}
          formNoValidate={p.find === undefined ? undefined : true}
          data-find=""
        >
          {w.search}
        </button>
      </div>
      {error === null ? null : (
        <p className="error" id={`${p.id}-e`}>
          <Icon name="stop" />
          {error}
        </p>
      )}
      {p.children}
      <p className="vh" role="status" data-live="" />
      {/* The two lines the page itself must have: nothing has answered yet, or nothing did. */}
      <template data-wait="">
        <div>
          <Line>{w.searching}</Line>
        </div>
      </template>
      <template data-failed="">
        <div>
          <Line icon="stop">{w.failed}</Line>
        </div>
      </template>
    </>
  )
}

/** The look-up on a page that is itself the search. It stands in the page's form, beside the
 *  `csrf` field, a `role` select (users) or an `archived` tick (patients), which it sends too.
 *  Choosing opens the page `open` names. */
export function Combo({
  id,
  lang,
  kind,
  label,
  hint,
  value,
  error,
  open,
  before,
}: {
  id: string
  lang: CoreLang
  kind: 'patients' | 'users'
  label: string
  hint: string
  value: string
  error?: string | null
  /** The page of the person chosen, by the id an option holds. */
  open: (id: number) => string
  before?: ReactNode
}): ReactElement {
  return (
    <div
      className="field combo"
      data-combo={portalPaths.staff.suggest(lang, kind)}
      data-place={kind === 'patients' ? 'find' : undefined}
      data-open={open(0).replace('/0/', '/*/')}
    >
      <Field
        id={id}
        name="q"
        lang={lang}
        kind={kind}
        label={label}
        hint={hint}
        value={value}
        error={error ?? null}
        before={before}
      >
        {/* "Create a new record": the typed name goes with the POST, never in an address. */}
        {kind === 'patients' ? (
          <button
            hidden
            type="submit"
            name="start"
            value="on"
            formAction={portalPaths.staff.newPatient(lang)}
            formNoValidate
            data-do="create"
          />
        ) : null}
      </Field>
    </div>
  )
}

/** A form's first submit button is the one Enter presses in any other field, so a form with a
 *  look-up above its own button begins with this one (Q16). */
export function MainSubmit(): ReactElement {
  return <button className="vh" type="submit" tabIndex={-1} aria-hidden="true" />
}

/** The look-up in a longer form: it takes one chosen person as the field `F` (Q16). */
export function PickField<T extends Person>({
  id,
  name,
  lang,
  kind,
  place,
  label,
  hint,
  pick,
  error,
  focus = false,
  backTo,
  own,
  children,
}: {
  id: string
  /** F: `patient`, `login`, `keep` or `other`. */
  name: string
  lang: CoreLang
  kind: 'patients' | 'logins'
  place?: SuggestPlace
  label: string
  hint: string
  pick: PickVM<T>
  error?: string | null
  focus?: boolean
  /** (bug cr-11-sit2-functional-2-01; openapi, StaffBookingForm.clear) Where the page that answers
   *  `clear` opens: "change" at the field, "continue without a record" at `without`. The answer
   *  itself does not say what was pressed, so each button names its place in the address, which
   *  also works without script. (bug cr-11-sit5-functional-3-02, BA-126) Where a search without the
   *  script found nobody, "continue without a record" stands on the page as a button. */
  backTo?: { action: string; field: string; without: string }
  /** (cr-11-T146) On a page that is itself the search and does something with the person: the text
   *  field's own name, and what stands under the person chosen. The page draws what a search found,
   *  and only the script chooses in the field. */
  own?: { field: string; act: ReactNode }
  children?: ReactNode
}): ReactElement {
  const t = portalDict(lang)
  const w = t.combo
  const chosen = pick.chosen
  const found = (error ?? null) === null ? 'results' : undefined
  const to = (place: 'field' | 'without') =>
    backTo === undefined ? undefined : `${backTo.action}#${backTo[place]}`
  return (
    <div
      className="field combo"
      data-combo={portalPaths.staff.suggest(lang, kind)}
      data-place={place}
      data-chosen={w.chosen}
    >
      <div className="field" data-field="" hidden={chosen !== null}>
        <Field
          id={id}
          name={own?.field ?? `${name}_q`}
          lang={lang}
          kind={kind}
          label={label}
          hint={hint}
          value={chosen === null ? pick.q : ''}
          error={error ?? null}
          focus={focus}
          {...(own === undefined ? { find: name } : {})}
        >
          {children}
          {/* (bug cr-11-sit2-accessibility-2-3) What a search found, or that it found nobody, takes
              the focus, unless the page is a refused form: then its error does. */}
          {pick.results === null ? null : pick.results.length === 0 ? (
            <Notice line lang={lang} role="status" focus={found}>
              {w.none[kind](pick.q)}
            </Notice>
          ) : (
            <fieldset className="choices combo__rows">
              <legend className="vh">{w.list[kind === 'patients' ? 'patients' : 'users']}</legend>
              {pick.results.map((p, i) => (
                <label key={p.id} className="choice">
                  <input
                    type="radio"
                    name={name}
                    value={valueOf(p, kind, place)}
                    data-focus={i === 0 ? found : undefined}
                  />
                  <span className="combo__person">
                    <PersonLines person={p} lang={lang} t={t} />
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {/* One button: put away for the script's option of the same words, or on show. */}
          {backTo === undefined ? null : (
            <button
              className="btn btn--line combo__on"
              hidden={pick.results?.length !== 0}
              type="submit"
              name="clear"
              value={name}
              formAction={to('without')}
              formNoValidate
              data-do="continue"
            >
              {w.offer.continue}
            </button>
          )}
        </Field>
      </div>
      <div role="group" aria-labelledby={`${id}-l`} data-picked="" hidden={chosen === null}>
        <span className="label" id={`${id}-l`}>
          {label}
        </span>
        <div className="combo__chosen">
          <span className="combo__person" data-who="">
            {chosen === null ? null : <PersonLines person={chosen} lang={lang} t={t} />}
          </span>
          <input
            type="hidden"
            name={name}
            value={chosen === null ? '' : valueOf(chosen, kind, place)}
            disabled={chosen === null}
          />
          <button
            className="btn btn--quiet btn--s"
            type={own === undefined ? 'submit' : 'button'}
            name={own === undefined ? 'clear' : undefined}
            value={own === undefined ? name : undefined}
            formAction={to('field')}
            formNoValidate={own === undefined}
            aria-label={w.changeName}
            data-do={own === undefined && backTo === undefined ? 'continue' : undefined}
          >
            {w.change}
          </button>
        </div>
        {own?.act}
      </div>
    </div>
  )
}
