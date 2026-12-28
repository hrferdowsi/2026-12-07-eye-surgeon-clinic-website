// (cr-11-T16; DS-100, MK-52, R2b, BA-91, BA-92) A person's name in two fields, the one component
// of every form that asks for a name: booking, request, abroad and sign-up. The Tajik forms say
// before typing which letters are read. The Persian forms add the English spelling behind one
// closed native `details`, so it opens without script; fields.js takes it away while the name is
// typed in Latin letters, and the server leaves it out of a form that comes back with one.
import type { ReactElement } from 'react'
import { dict } from '../i18n/index.js'
import { TextField, errorOf, fieldId, value, type FormCtx } from './form-parts.js'
import { Icon } from './icons.js'

const LATIN = /\p{Script=Latin}/u

/** `whose`: the patient's name (the public forms) or the visitor's own (sign-up). */
export function NamePair({
  f,
  whose = 'patient',
}: {
  f: FormCtx
  whose?: 'patient' | 'own'
}): ReactElement {
  const t = dict(f.lang).forms.person
  const [first, last] = t[whose]
  const hint = t.hint === undefined ? undefined : `${fieldId(f, 'first')}-h`
  const more = hint === undefined ? {} : { describe: hint }
  return (
    <div className="names">
      <div className="pairs">
        <TextField f={f} field="first" label={first} autoComplete="given-name" {...more} />
        <TextField f={f} field="last" label={last} autoComplete="family-name" {...more} />
      </div>
      {hint === undefined ? null : (
        <p className="hint" id={hint}>
          {t.hint}
        </p>
      )}
    </div>
  )
}

/** The English spelling, on Persian forms only: optional, both or neither. */
export function EnglishName({ f }: { f: FormCtx }): ReactElement | null {
  const t = dict(f.lang).forms.person.english
  if (t === undefined) return null
  const fields = ['first_en', 'last_en'] as const
  const used = fields.some((k) => value(f, k) !== '' || errorOf(f, k) !== undefined)
  const latin = LATIN.test(value(f, 'first') + value(f, 'last'))
  const hint = `${fieldId(f, 'first_en')}-h`
  return (
    <details className="addname" data-english="" open={used} hidden={latin && !used}>
      <summary>
        <Icon name="plus" />
        {t.open}
      </summary>
      <div className="pairs">
        {fields.map((k, i) => (
          <TextField
            key={k}
            f={f}
            field={k}
            label={t.labels[i] ?? ''}
            notRequired
            autoComplete="off"
            inputLang="en"
            className="input input--tel"
            describe={hint}
          />
        ))}
      </div>
      <p className="hint" id={hint}>
        {t.hint}
      </p>
    </details>
  )
}
