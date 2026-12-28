// (cr-11-T88) The states of the look-up (design system.html#lookup) on one gallery page,
// /_gallery/portal-combo/: the three uses that work with combo.js at the top, then each answer the
// server may give, as the box shows it. Fixture people only.
import type {
  CoreLang,
  LoginSuggestionVM,
  PatientSuggestionVM,
  PickVM,
  SuggestVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { portalPaths } from '@clinic/shared/core'
import { Combo, MainSubmit, PickField, Suggestions } from '../components/combo.js'
import { Csrf, PortalFrame, type PortalCtx } from '../components/portal-chrome.js'
import { portalDict } from '../i18n/portal.js'
import { portalChrome, PORTAL_CSRF } from './portal.js'

const patient = (
  id: number,
  [fa, en]: readonly [readonly [string, string], readonly [string, string]],
  lang: CoreLang,
  over: Partial<PatientSuggestionVM> = {},
): PatientSuggestionVM => ({
  id,
  number: String(2_000_000 + id),
  first: (lang === 'fa' ? fa : en)[0],
  last: (lang === 'fa' ? fa : en)[1],
  birthYear: 1985,
  birth: '1985-05-02',
  telEnd: '0011',
  verified: true,
  possibleDuplicate: false,
  archived: false,
  ...over,
})

export const comboPatients = (lang: CoreLang): PatientSuggestionVM[] => [
  patient(
    11,
    [
      ['مریم', 'نمونه'],
      ['Maryam', 'Nemouneh'],
    ],
    lang,
  ),
  patient(
    13,
    [
      ['نگار', 'نمونه‌ای'],
      ['Negar', 'Nemounehi'],
    ],
    lang,
    {
      verified: false,
      possibleDuplicate: true,
      birthYear: 2000,
      birth: null,
      telEnd: '',
    },
  ),
  patient(
    14,
    [
      ['نمونه', 'حسینی‌آزمایشی'],
      ['Nemouneh', 'Hosseini'],
    ],
    lang,
    { archived: true },
  ),
]

export const comboLogins = (lang: CoreLang): LoginSuggestionVM[] => [
  {
    id: 21,
    name: lang === 'fa' ? 'مریم نمونه' : 'Maryam Nemouneh',
    role: 'patient',
    title: null,
    signIn: '2000011',
    disabled: false,
  },
  {
    id: 22,
    name: lang === 'fa' ? 'منشی نمونه' : 'Nemouneh Assistant',
    role: 'assistant',
    title: null,
    signIn: '9000400',
    disabled: true,
  },
]

const q = (lang: CoreLang) => (lang === 'fa' ? 'نمونه' : 'nemou')

/** Every answer of the suggestions, by the name the tests ask for. */
export function suggestStates(lang: CoreLang): Record<string, SuggestVM> {
  const base = { lang, q: q(lang), more: false } as const
  const none = { ...base, state: 'none' as const, items: [] }
  const three = comboPatients(lang)
  const eight = [...three, ...three, ...three]
    .slice(0, 8)
    .map((p, i) => ({ ...p, id: 100 + i, number: String(2_000_100 + i) }))
  return {
    results: {
      ...base,
      state: 'results',
      kind: 'patients',
      place: 'find',
      items: comboPatients(lang),
      offer: null,
    },
    one: {
      ...base,
      state: 'results',
      kind: 'patients',
      place: 'message',
      items: comboPatients(lang).slice(0, 1),
      offer: null,
    },
    more: {
      ...base,
      more: true,
      state: 'results',
      kind: 'patients',
      place: 'find',
      items: eight,
      offer: null,
    },
    create: { ...none, kind: 'patients', place: 'find', offer: 'create' },
    continue: { ...none, kind: 'patients', place: 'visit', offer: 'continue' },
    none: { ...none, kind: 'patients', place: 'message', offer: null },
    users: { ...base, state: 'results', kind: 'users', items: comboLogins(lang) },
    noUsers: { ...none, kind: 'users' },
    noLogins: { ...none, kind: 'logins' },
    paused: { ...none, state: 'paused', kind: 'patients', place: 'find', offer: null },
  }
}

const pick = (over: Partial<PickVM<PatientSuggestionVM>> = {}): PickVM<PatientSuggestionVM> => ({
  q: '',
  chosen: null,
  results: null,
  more: false,
  ...over,
})

export function ComboBoard({ ctx }: { ctx: PortalCtx }): ReactElement {
  const { lang } = ctx
  const w = portalDict(lang).combo
  const people = comboPatients(lang)
  return (
    <PortalFrame ctx={ctx} chrome={portalChrome(lang, 'admin')} section="patients">
      <h1>{w.list.patients}</h1>
      <form method="post" action={portalPaths.staff.find(lang)} data-state="patients" role="search">
        <Csrf value={PORTAL_CSRF} />
        <Combo
          id="cb-p"
          lang={lang}
          kind="patients"
          {...w.patients}
          value=""
          open={(id) => portalPaths.staff.patient(lang, id)}
        />
        <label className="choice choice--plain">
          <input type="checkbox" name="archived" value="on" />
          <span>{w.marks.archived}</span>
        </label>
      </form>
      <form
        method="post"
        action={portalPaths.admin.act(lang)}
        data-state="users"
        role="search"
        aria-label={w.search}
      >
        <Csrf value={PORTAL_CSRF} />
        <Combo
          id="cb-u"
          lang={lang}
          kind="users"
          {...w.users}
          value=""
          open={(id) => portalPaths.admin.actLogin(lang, id)}
        />
      </form>
      {(
        [
          ['pick', pick()],
          ['chosen', pick({ chosen: people[0] ?? null })],
          ['rows', pick({ q: q(lang), results: people })],
          ['no-rows', pick({ q: q(lang), results: [] })],
          ['refused', pick({ q: q(lang), results: people.slice(0, 1) })],
        ] as const
      ).map(([id, vm]) => (
        <form
          key={id}
          className="form"
          method="post"
          action={portalPaths.staff.newMessage(lang)}
          data-state={id}
        >
          <MainSubmit />
          <Csrf value={PORTAL_CSRF} />
          <PickField
            id={`cb-${id}`}
            name="patient"
            lang={lang}
            kind="patients"
            place="message"
            {...w.pick}
            pick={vm}
            error={id === 'refused' ? w.choose : null}
          />
        </form>
      ))}
      {Object.entries(suggestStates(lang)).map(([id, vm]) => (
        <div key={id} className="combo__still" data-answer={id}>
          <Suggestions vm={vm} />
        </div>
      ))}
    </PortalFrame>
  )
}
