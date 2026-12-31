// Parts every patient form shares (design-spec "Components", state 06; openapi.yaml rules 11 to
// 13): the hidden one-time token, the trap field, labelled fields with hints and errors tied by
// aria-describedby, the error summary, the privacy line with the agreement tick.
import {
  paths,
  type FieldError,
  type FieldName,
  type FormValues,
  type Lang,
} from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { digits } from '../format.js'
import { dict } from '../i18n/index.js'
import type { FormName } from '../i18n/forms-types.js'
import { Icon } from './icons.js'
import { Notice } from './notice.js'

export interface FormCtx {
  lang: Lang
  form: FormName
  /** Id prefix, unique per form on a page ("b", "r", "a", "c", "u"). */
  prefix: string
  values: FormValues
  errors: readonly FieldError[]
  /** (cr-11-T17) The office's number, on a form whose refusals may name it. */
  phone?: { text: string; href: string }
}

export const fieldId = (f: FormCtx, field: FieldName) => `${f.prefix}-${field}`

export function value(f: FormCtx, field: FieldName): string {
  const v = f.values[field]
  return typeof v === 'string' ? v : ''
}

export function values(f: FormCtx, field: FieldName): string[] {
  const v = f.values[field]
  return Array.isArray(v) ? v : typeof v === 'string' ? [v] : []
}

/** The sentence for a field's error: (form, field, code) in the dictionary (shared-types.ts). */
export function errorText(f: FormCtx, error: FieldError): string {
  const t = dict(f.lang).forms
  return t.errors[f.form][error.field]?.[error.code] ?? t.fieldFallback
}

/** The same sentence with the office's number in it whole, left to right; a link where `link`. */
export function ErrorWords({
  f,
  e,
  link = false,
}: {
  f: FormCtx
  e: FieldError
  link?: boolean
}): ReactNode {
  const [before = '', after] = errorText(f, e).split('{phone}')
  if (after === undefined || f.phone === undefined) return before
  const number = <bdi dir="ltr">{f.phone.text}</bdi>
  return (
    <>
      {before}
      {link ? <a href={f.phone.href}>{number}</a> : number}
      {after}
    </>
  )
}

export function errorOf(f: FormCtx, field: FieldName): FieldError | undefined {
  return f.errors.find((e) => e.field === field)
}

/** Hidden one-time value (rule 12); the abroad form in the built page carries an empty one. */
export function Token({ token }: { token: string }): ReactElement {
  return <input type="hidden" name="form_token" value={token} />
}

/** Rule 13: the trap. Off screen, out of the tab order, hidden from assistive technology, and a
 *  name browsers do not autofill. */
export function Trap(): ReactElement {
  return (
    <div className="trap" aria-hidden="true">
      <input type="text" name="company_site" tabIndex={-1} autoComplete="off" defaultValue="" />
    </div>
  )
}

/** State 06: the summary first, each item a link to its field. Focus moves here after a send, without
 *  the script too (bug cr-11-sit7-accessibility-2): when a page has several, the first one takes it,
 *  as in the scripts. */
export function ErrorSummary({ f }: { f: FormCtx }): ReactElement | null {
  if (f.errors.length === 0) return null
  const t = dict(f.lang).forms
  return (
    // eslint-disable-next-line jsx-a11y/no-autofocus -- the design moves focus to the refusal
    <div className="errsum enter" role="alert" tabIndex={-1} data-focus="summary" autoFocus>
      <h2>{t.notice.summary(digits(String(f.errors.length), f.lang))}</h2>
      <ul>
        {f.errors.map((e) => (
          <li key={e.field}>
            <a href={`#${fieldId(f, e.field)}`}>
              <ErrorWords f={f} e={e} />
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ErrorLine({ id, children }: { id: string; children: ReactNode }): ReactElement {
  return (
    <p className="error" id={id}>
      <Icon name="stop" />
      {children}
    </p>
  )
}

/** aria-describedby for a control: its hint, then its error. */
export function describedBy(f: FormCtx, field: FieldName, hint: boolean): string | undefined {
  const ids = [
    hint ? `${fieldId(f, field)}-h` : '',
    errorOf(f, field) ? `${fieldId(f, field)}-e` : '',
  ]
  const joined = ids.filter((s) => s !== '').join(' ')
  return joined === '' ? undefined : joined
}

export function FieldError({ f, field }: { f: FormCtx; field: FieldName }): ReactElement | null {
  const e = errorOf(f, field)
  return e === undefined ? null : (
    <ErrorLine id={`${fieldId(f, field)}-e`}>{errorText(f, e)}</ErrorLine>
  )
}

/** (cr-2, MK-14, BA-11, DS-21) An international number written in a hint ("+964 770 000 1234")
 *  reads left to right inside right-to-left text: each is set in its own `bdi dir="ltr"`. */
export function ltrNumbers(text: string): ReactNode {
  const parts = text.split(/(\u200e?\+\d[\d ]*\d)/u)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <bdi key={i} dir="ltr">
        {part}
      </bdi>
    ) : (
      part
    ),
  )
}

interface TextFieldProps {
  f: FormCtx
  field: FieldName
  label: string
  hint?: string
  /** A link that ends the hint. */
  hintLink?: { href: string; words: string }
  optional?: boolean
  kind?: 'text' | 'tel' | 'email' | 'numeric'
  autoComplete?: string
  className?: string
  maxLength?: number
  /** Not required, without the "(optional)" mark (the label says when it is needed). */
  notRequired?: boolean
  /** data-* attributes for the field's wrapper, read by forms.js. */
  data?: Record<`data-${string}`, string>
  /** Id of a hint that stands under more than this field. */
  describe?: string
  /** The language of what is typed, when it is not the page's. */
  inputLang?: Lang
}

export function TextField(p: TextFieldProps): ReactElement {
  const { f, field } = p
  const id = fieldId(f, field)
  const t = dict(f.lang).forms.booking
  const invalid = errorOf(f, field) !== undefined
  const kind = p.kind ?? 'text'
  const described = [p.describe, describedBy(f, field, p.hint !== undefined)]
    .filter((x) => x !== undefined)
    .join(' ')
  return (
    <div className="field" {...p.data}>
      <label className="label" htmlFor={id}>
        {p.label}
        {p.optional === true ? (
          <>
            {' '}
            <span className="optional">{t.optional}</span>
          </>
        ) : null}
      </label>
      {p.hint === undefined ? null : (
        <p className="hint" id={`${id}-h`}>
          {ltrNumbers(p.hint)}
          {p.hintLink === undefined ? null : (
            <>
              {' '}
              <a href={p.hintLink.href}>{p.hintLink.words}</a>
            </>
          )}
        </p>
      )}
      <input
        className={p.className ?? 'input'}
        id={id}
        name={field}
        type={kind === 'numeric' ? 'text' : kind}
        inputMode={kind === 'text' ? undefined : kind === 'numeric' ? 'numeric' : kind}
        autoComplete={p.autoComplete}
        maxLength={p.maxLength}
        required={p.optional !== true && p.notRequired !== true}
        lang={p.inputLang}
        autoCapitalize={kind === 'email' ? 'none' : p.inputLang === undefined ? undefined : 'words'}
        spellCheck={kind === 'email' ? false : undefined}
        defaultValue={value(f, field)}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={described === '' ? undefined : described}
      />
      <FieldError f={f} field={field} />
    </div>
  )
}

/** (cr-11-T18, R20c, MK-53) The optional email address of the booking and the call request. */
export function EmailField({ f }: { f: FormCtx }): ReactElement {
  const t = dict(f.lang).forms.booking
  return (
    <TextField
      f={f}
      field="email"
      label={t.email}
      hint={t.emailHint}
      optional
      kind="email"
      autoComplete="email"
      maxLength={254}
      className="input input--tel"
    />
  )
}

/** The optional note: 300 code points, the counter a fixed line until the script runs. */
/** The note field; `label` replaces the booking's "Note" (cr-4-T14: the abroad form's question). */
export function NoteField({
  f,
  hint,
  label,
}: {
  f: FormCtx
  hint?: string
  label?: string
}): ReactElement {
  const t = dict(f.lang).forms.booking
  const id = fieldId(f, 'note')
  const describe = [
    hint === undefined ? '' : `${id}-h`,
    `${id}-c`,
    errorOf(f, 'note') ? `${id}-e` : '',
  ]
    .filter((s) => s !== '')
    .join(' ')
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {label ?? t.note} <span className="optional">{t.optional}</span>
      </label>
      {hint === undefined ? null : (
        <p className="hint" id={`${id}-h`}>
          {hint}
        </p>
      )}
      <textarea
        className="input"
        id={id}
        name="note"
        maxLength={300}
        defaultValue={value(f, 'note')}
        aria-invalid={errorOf(f, 'note') ? true : undefined}
        aria-describedby={describe}
        data-counter={`${id}-c`}
      />
      <p className="counter" id={`${id}-c`} data-count={t.counter}>
        {t.noteMax}
      </p>
      <FieldError f={f} field="note" />
    </div>
  )
}

export interface Choice {
  value: string
  label: string
  /** An icon or drawing after the label (the reason choices carry a chevron in the mockups). */
  after?: ReactNode
}

export function ChoiceGroup({
  f,
  field,
  legend,
  choices,
  multiple = false,
  row = false,
  optional = false,
  mark,
  className,
}: {
  f: FormCtx
  field: FieldName
  legend: string
  choices: readonly Choice[]
  multiple?: boolean
  row?: boolean
  optional?: boolean
  /** Small words after the legend, in place of "(optional)". */
  mark?: string
  className?: string
}): ReactElement {
  const chosen = values(f, field)
  const id = fieldId(f, field)
  const invalid = errorOf(f, field) !== undefined
  return (
    <fieldset
      className={className === undefined ? 'field' : `field ${className}`}
      id={id}
      aria-describedby={invalid ? `${id}-e` : undefined}
      tabIndex={invalid ? -1 : undefined}
    >
      <legend className="label">
        {legend}
        {optional || mark !== undefined ? (
          <>
            {' '}
            <span className="optional">{mark ?? dict(f.lang).forms.booking.optional}</span>
          </>
        ) : null}
      </legend>
      <div className={row ? 'choices choices--row' : 'choices'}>
        {choices.map((c) => (
          <label className="choice" key={c.value}>
            <input
              type={multiple ? 'checkbox' : 'radio'}
              name={field}
              value={c.value}
              defaultChecked={chosen.includes(c.value)}
              required={!multiple && !optional ? true : undefined}
              aria-invalid={invalid ? true : undefined}
            />
            {c.label}
            {c.after}
          </label>
        ))}
      </div>
      <FieldError f={f} field={field} />
    </fieldset>
  )
}

/** Message 8 with the retention period from the configuration (R17, R37), then the tick. */
export function Consent({
  f,
  months,
  kind,
}: {
  f: FormCtx
  months: number
  kind: 'booking' | 'request'
}): ReactElement {
  const t = dict(f.lang).forms.privacy
  // (cr-8-T20, cr-8-11) message 8 as revised on the booking form, Persian and English
  const cr8 = dict(f.lang).forms.cr8
  const line = kind === 'booking' && cr8 !== undefined ? cr8.privacy : t[kind]
  const id = fieldId(f, 'consent')
  const invalid = errorOf(f, 'consent') !== undefined
  return (
    <div className="stack-s">
      <p className="privacy-note">
        {line(digits(String(months), f.lang))} <a href={paths.privacy(f.lang)}>{t.full}</a>
      </p>
      <label className="choice choice--plain">
        <input
          type="checkbox"
          name="consent"
          id={id}
          value="on"
          required
          defaultChecked={value(f, 'consent') === 'on'}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={invalid ? `${id}-e` : undefined}
        />
        <span>{t.consent}</span>
      </label>
      <FieldError f={f} field="consent" />
    </div>
  )
}

/** A send the server refused or that did not arrive (states 04, 05, 07, 08): said at once, and
 *  the page's focus goes to it. */
export function DangerNotice({
  lang,
  children,
  focus,
}: {
  lang: Lang
  children: ReactNode
  focus?: string
}): ReactElement {
  return (
    <Notice
      lang={lang}
      kind="error"
      role="alert"
      focus={focus}
      // (cr-11-sit7-accessibility-2) without the script too; a "notice" waits in a template for it
      // eslint-disable-next-line jsx-a11y/no-autofocus -- the design moves focus to the refusal
      autoFocus={focus !== undefined && focus !== 'notice'}
      className="enter"
    >
      {children}
    </Notice>
  )
}
