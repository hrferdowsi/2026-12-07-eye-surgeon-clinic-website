// (cr-8-T6, T7) The portal's gallery states: the chrome with and without the acting banner, and
// the account pages in every state of the account mockups (A1 to A9; A6 is the chrome's notice,
// A11 is the script's, A10 is the patient home's). Built from portalScenario and the test names
// and numbers of @clinic/shared/fixtures (standards 13g, "Test data"): no real person, no password.
import {
  portalPaths,
  type AdminUsersVM,
  type CoreLang,
  type FieldError,
  type HomeCardVM,
  type PersonCardVM,
  type PortalBaseVM,
  type PortalBookVM,
  type PortalRecordVM,
  type PatientMessageVM,
  type PortalVisitRowVM,
  type RecordDetailsVM,
  type StaffRef,
  type SwitchesVM,
  type OneTimePasswordVM,
  type ProfileFactsVM,
  type PasswordVM,
  type PortalChromeVM,
  type PortalFieldName,
  type PortalRenderer,
  type SignInVM,
  type SignUpVM,
} from '@clinic/shared/core'
import {
  PATIENT_NUMBERS,
  PHONES,
  PORTAL_EMAILS,
  PORTAL_NAMES,
  portalScenario,
  testConfig,
} from '@clinic/shared/fixtures'
import { homeCards } from './home.js'
import { fixtureWeeks, freeSlots } from './weeks.js'
import type { WebRenderer } from '../renderer-core.js'

export const PORTAL_CSRF = 'fixture-csrf-0000000008'
/** A fixture one-time password from the alphabet of R51 (no look-alike letters). */
export const FIXTURE_OTP = 'k7mp4tqx9r'

const login = (key: string) => {
  const l = portalScenario.logins.find((x) => x.key === key)
  if (l === undefined) throw new Error(`portalScenario has no login ${key}`)
  return l
}

type Who = 'mother' | 'assistant' | 'drFerdousi' | 'optometrist' | 'admin'

/** The chrome of a signed-in page, for `who`, in `lang`. */
export function portalChrome(
  lang: CoreLang,
  who: Who,
  over: Partial<PortalChromeVM> = {},
  path: (l: CoreLang) => string = portalPaths.portal.home,
): PortalChromeVM {
  const l = login(who)
  const other: CoreLang = lang === 'fa' ? 'en' : 'fa'
  const patient = l.role === 'patient'
  return {
    lang,
    otherLangPath: path(other),
    me: {
      role: l.role,
      name: l.name[lang],
      title: l.title,
      signIn: patient ? (l.number ?? '') : (l.email ?? ''),
    },
    csrf: PORTAL_CSRF,
    idleSeconds: patient ? 1800 : 7200,
    acting: null,
    testNotice: true,
    notice: null,
    // (cr-9-T4, bug cr-8-audience-1-p1-6; 1.20.0) adminRequests is the admin's only
    counts: patient
      ? null
      : {
          unread: 3,
          changeRequests: 2,
          adminRequests: l.role === 'admin' ? 1 : 0,
          followUpsDue: 1,
        },
    bookingsPaused: false,
    requestsPaused: false,
    ...over,
  }
}

const signIn = (lang: CoreLang, over: Partial<SignInVM> = {}): SignInVM => ({
  lang,
  testNotice: true,
  problem: null,
  user: '',
  ...over,
})

const signUp = (
  lang: CoreLang,
  over: Partial<SignUpVM['form']> = {},
  values: SignUpVM['form']['values'] = {},
): SignUpVM => ({
  lang,
  testNotice: true,
  form: { token: 'fixture-token-0000000008', values, errors: [], problem: null, ...over },
})

const otp = (lang: CoreLang, over: Partial<OneTimePasswordVM> = {}): OneTimePasswordVM => ({
  chrome: null,
  lang,
  kind: 'signup',
  signIn: PATIENT_NUMBERS.mother,
  password: FIXTURE_OTP,
  expiresAt: '2026-12-30T08:00:00.000Z',
  back: null,
  ...over,
})

/** (openapi 1.27.10) The users page after a "new password" form was sent a second time: the row of
 *  the staff login 5 is `reused`. */
export const usersReused = (lang: CoreLang, reused: number | null = 5): AdminUsersVM => ({
  chrome: portalChrome(lang, 'admin', {}, portalPaths.admin.users),
  rows: [
    {
      id: 5,
      name: lang === 'fa' ? 'منشی نمونه' : 'Sample Assistant',
      role: 'assistant',
      title: null,
      signIn: PORTAL_EMAILS.assistant,
      email: PORTAL_EMAILS.assistant,
      status: 'must_change',
      linked: [],
      createdAt: '2026-10-04T08:00:00Z',
      lastSignInAt: null,
    },
    {
      id: 41,
      name: `${PORTAL_NAMES.mother.first} ${PORTAL_NAMES.mother.last}`,
      role: 'patient',
      title: null,
      signIn: PATIENT_NUMBERS.mother,
      email: '',
      status: 'active',
      linked: [],
      createdAt: '2026-10-04T08:00:00Z',
      lastSignInAt: '2026-11-21T08:00:00Z',
    },
  ],
  page: 1,
  pages: 1,
  total: 2,
  filter: {},
  issue: { token: 'fixture-token-0000000010', reused },
})

const password = (
  lang: CoreLang,
  who: Who,
  first: boolean,
  errors: FieldError[] = [],
  problem: 'locked' | null = null,
): PasswordVM => ({
  chrome: portalChrome(lang, who, {}, portalPaths.password),
  first,
  staff: who !== 'mother',
  form: { token: '', values: {}, errors, problem },
})

export interface PortalState {
  id: string
  label: string
  /** `error`: the error page in the portal chrome (bug cr-8-sit4-accessibility-1). */
  render: (r: PortalRenderer & Pick<WebRenderer, 'error' | 'account'>, lang: CoreLang) => string
}

/** Every portal gallery state; each is written in Persian and in English. */
export function portalStates(): PortalState[] {
  const list: PortalState[] = [
    {
      id: 'chrome-patient',
      label: 'DS-53: a patient page (placeholder home), the test line',
      render: (r, lang) => r.portal.home(homeVM(portalChrome(lang, 'mother'))),
    },
    {
      id: 'chrome-patient-notice',
      label: 'A6: the one-shot notice after a password change',
      render: (r, lang) =>
        r.portal.home(homeVM(portalChrome(lang, 'mother', { notice: 'password_changed' }))),
    },
    {
      id: 'chrome-assistant',
      label: 'DS-53, DS-60: an assistant, five sections with counts',
      render: (r, lang) =>
        r.staffPortal.messages(
          messagesVM(portalChrome(lang, 'assistant', {}, portalPaths.staff.messages)),
        ),
    },
    {
      id: 'chrome-optometrist',
      label: 'DS-60: a doctor (the optometrist title), four sections, no test line',
      // (cr-8-T19) A page still drawn by the chrome alone: the doctors' page is now a staff page.
      render: (r, lang) =>
        r.staffPortal.followUps({
          chrome: portalChrome(
            lang,
            'optometrist',
            { testNotice: false },
            portalPaths.staff.followUps,
          ),
          items: [],
        }),
    },
    {
      id: 'chrome-admin',
      label: 'DS-60: the admin, six sections',
      render: (r, lang) =>
        r.admin.home({
          chrome: portalChrome(lang, 'admin', {}, portalPaths.admin.home),
          openRequests: [],
          counts: { admin: 1, doctor: 3, assistant: 1, patient: 3 },
          cards: homeCards(['visits', 'patients', 'users'], { visits: 2 }),
        }),
    },
    // (cr-11-T38, R99, DS-120) the signed-in person's own profile
    {
      id: 'profile-staff',
      label: 'cr-11-T38: the assistant’s own profile',
      render: (r, lang) =>
        r.account.profile({
          chrome: portalChrome(lang, 'assistant', {}, portalPaths.staff.profile),
          profile: profileOf('assistant'),
        }),
    },
    {
      id: 'profile-patient',
      label: 'cr-11-T38: a patient’s own profile, with no English name',
      render: (r, lang) =>
        r.account.profile({
          chrome: portalChrome(lang, 'mother', {}, portalPaths.portal.profile),
          profile: profileOf('mother'),
        }),
    },
    {
      id: 'profile-acting',
      label: 'cr-11-T38: the profile while the admin acts, without "change password"',
      render: (r, lang) =>
        r.account.profile({
          chrome: portalChrome(
            lang,
            'mother',
            {
              acting: {
                admin: login('admin').name[lang],
                as: login('mother').name[lang],
                role: 'patient',
                minutesLeft: 30,
              },
            },
            portalPaths.portal.profile,
          ),
          profile: profileOf('mother'),
        }),
    },
    {
      id: 'chrome-acting',
      label: 'DS-59: the admin acting as Dr Ferdousi, the banner first',
      render: (r, lang) =>
        r.staffPortal.messages(
          messagesVM(
            portalChrome(
              lang,
              'drFerdousi',
              {
                acting: {
                  admin: login('admin').name[lang],
                  as: login('drFerdousi').name[lang],
                  role: 'doctor',
                  minutesLeft: 30,
                },
              },
              portalPaths.staff.messages,
            ),
          ),
        ),
    },
    {
      id: 'chrome-acting-patient',
      label: 'DS-59: the admin acting as a patient',
      render: (r, lang) =>
        r.portal.home(
          homeVM(
            portalChrome(lang, 'mother', {
              acting: {
                admin: login('admin').name[lang],
                as: login('mother').name[lang],
                role: 'patient',
                minutesLeft: 12,
              },
            }),
          ),
        ),
    },
    // (bug cr-8-sit4-accessibility-1, DS-59; openapi 1.13.0 ErrorVM.chrome) A refused or missing
    // page while the admin acts as the doctor keeps the banner, "Stop", sections and "Sign out".
    ...([403, 404] as const).map((status) => ({
      id: `error-acting-${String(status)}`,
      label: `DS-59: a ${String(status)} while the admin acts as Dr Ferdousi`,
      render: (r: Parameters<PortalState['render']>[0], lang: CoreLang) =>
        r.error(
          {
            status,
            chrome: portalChrome(
              lang,
              'drFerdousi',
              {
                acting: {
                  admin: login('admin').name[lang],
                  as: login('drFerdousi').name[lang],
                  role: 'doctor',
                  minutesLeft: 30,
                },
              },
              portalPaths.staff.messages,
            ),
          },
          lang,
        ),
    })),
    {
      id: 'chrome-idle',
      label: 'R55: a 150-second idle limit, so the warning comes after 30 s (session.js tests)',
      render: (r, lang) =>
        r.portal.home(homeVM(portalChrome(lang, 'mother', { idleSeconds: 150 }))),
    },
    { id: 'signin', label: 'S35: sign-in', render: (r, lang) => r.account.signIn(signIn(lang)) },
    {
      id: 'signin-remembered',
      label: 'S35b (DS-173): the device remembers the number',
      render: (r, lang) => r.account.signIn(signIn(lang, { remembered: PATIENT_NUMBERS.mother })),
    },
    {
      id: 'signin-remembered-wrong',
      label: 'S35b, A1: a wrong try on a device that remembers the number',
      render: (r, lang) =>
        r.account.signIn(
          signIn(lang, {
            remembered: PATIENT_NUMBERS.mother,
            problem: 'wrong',
            user: PATIENT_NUMBERS.mother,
          }),
        ),
    },
    {
      id: 'signin-wrong',
      label: 'A1: wrong number, email or password',
      render: (r, lang) =>
        r.account.signIn(signIn(lang, { problem: 'wrong', user: PATIENT_NUMBERS.mother })),
    },
    {
      id: 'signin-locked',
      label: 'A2: sign-in paused, the button disabled',
      render: (r, lang) =>
        r.account.signIn(signIn(lang, { problem: 'locked', user: PORTAL_EMAILS.mother })),
    },
    {
      id: 'signin-ended',
      label: 'A3: signed out after a time without activity',
      render: (r, lang) => r.account.signIn(signIn(lang, { problem: 'ended' })),
    },
    {
      id: 'signin-expired',
      label: 'A4: the one-time password expired or used (problem expired, openapi 1.8.1)',
      render: (r, lang) =>
        r.account.signIn(signIn(lang, { problem: 'expired', user: PATIENT_NUMBERS.son })),
    },
    {
      id: 'signup',
      label: 'S36: create an account',
      render: (r, lang) => r.account.signUp(signUp(lang)),
    },
    {
      id: 'signup-taken',
      label: 'A7: this email is already a sign-in; a missing last name',
      render: (r, lang) =>
        r.account.signUp(
          signUp(
            lang,
            {
              errors: [
                { field: 'last', code: 'required' },
                { field: 'email', code: 'taken' },
              ],
            },
            { first: 'مریم', email: PORTAL_EMAILS.mother, consent: 'on' },
          ),
        ),
    },
    {
      id: 'signup-neither',
      label: 'A8: neither a mobile number nor an email',
      render: (r, lang) =>
        r.account.signUp(
          signUp(
            lang,
            {
              errors: [
                { field: 'tel', code: 'required' },
                { field: 'email', code: 'required' },
              ],
            },
            { first: 'Sample', last: 'Adult', consent: 'on' },
          ),
        ),
    },
    {
      id: 'signup-failed',
      label: "A9: the day's ceiling is reached",
      render: (r, lang) => r.account.signUp(signUp(lang, { problem: 'failed' })),
    },
    {
      id: 'signup-reused',
      label: 'A5: the password page sent again: the password is gone',
      render: (r, lang) => r.account.signUp(signUp(lang, { problem: 'token_reused' })),
    },
    {
      id: 'otp-signup',
      label: 'S37, DS-57: the patient number and one-time password, shown once',
      render: (r, lang) => r.account.oneTimePassword(otp(lang)),
    },
    {
      id: 'otp-desk',
      label: 'DS-57: the staff version with the printed slip (new login at the desk)',
      render: (r, lang) =>
        r.staffPortal.oneTimePassword(
          otp(lang, {
            kind: 'desk',
            signIn: PATIENT_NUMBERS.son,
            chrome: portalChrome(lang, 'assistant', {}, portalPaths.staff.find),
            back: portalPaths.staff.patient(lang, 2),
          }),
        ),
    },
    {
      id: 'otp-reset',
      label: "R54: a new password for a patient, from the record's accounts",
      render: (r, lang) =>
        r.staffPortal.oneTimePassword(
          otp(lang, {
            kind: 'reset',
            chrome: portalChrome(lang, 'assistant', {}, portalPaths.staff.find),
            back: portalPaths.staff.section(lang, 1, 'links'),
          }),
        ),
    },
    {
      id: 'otp-own',
      label: "R66: a child's own login",
      render: (r, lang) =>
        r.staffPortal.oneTimePassword(
          otp(lang, {
            kind: 'own',
            signIn: PATIENT_NUMBERS.son,
            chrome: portalChrome(lang, 'assistant', {}, portalPaths.staff.find),
            back: portalPaths.staff.section(lang, 2, 'links'),
          }),
        ),
    },
    {
      id: 'otp-staff',
      label: 'DS-57: a new staff login (sign-in by email)',
      render: (r, lang) =>
        r.staffPortal.oneTimePassword(
          otp(lang, {
            kind: 'staff',
            signIn: PORTAL_EMAILS.doctor2,
            chrome: portalChrome(lang, 'admin', {}, portalPaths.admin.users),
            back: portalPaths.admin.users(lang),
          }),
        ),
    },
    {
      id: 'otp-staff-reset',
      label: "bug cr-8-sit2-functional-2: a staff login's password issued again (kind reset)",
      render: (r, lang) =>
        r.staffPortal.oneTimePassword(
          otp(lang, {
            kind: 'reset',
            signIn: PORTAL_EMAILS.doctor2,
            chrome: portalChrome(lang, 'admin', {}, portalPaths.admin.users),
            back: portalPaths.admin.users(lang),
          }),
        ),
    },
    {
      id: 'admin-users-password-reused',
      label: 'bug cr-11-sit3-functional-3-01 (1.27.10): "New password" sent a second time (409)',
      render: (r, lang) => r.admin.users(usersReused(lang)),
    },
    {
      id: 'password-first',
      label: 'S38: first sign-in, a new password before anything else',
      render: (r, lang) => r.account.password(password(lang, 'mother', true)),
    },
    {
      id: 'password-first-mismatch',
      label: 'DS-58: the two new passwords differ',
      render: (r, lang) =>
        r.account.password(password(lang, 'mother', true, [{ field: 'again', code: 'mismatch' }])),
    },
    {
      id: 'password-first-agree',
      label: 'S38 (Q8, DS-119): first sign-in with no agreement on the record',
      render: (r, lang) =>
        r.account.password({ ...password(lang, 'mother', true), askAgreement: true }),
    },
    {
      id: 'password-first-refused',
      label: 'A13: a common password, and the agreement not ticked',
      render: (r, lang) =>
        r.account.password({
          ...password(lang, 'mother', true, [
            { field: 'new', code: 'common' },
            { field: 'agree', code: 'required' },
          ]),
          askAgreement: true,
        }),
    },
    {
      id: 'password-change',
      label: 'S39: change password',
      render: (r, lang) => r.account.password(password(lang, 'assistant', false)),
    },
    {
      id: 'password-change-errors',
      label: 'S39: a wrong current password and a new one that holds the name',
      render: (r, lang) =>
        r.account.password(
          password(lang, 'mother', false, [
            { field: 'current', code: 'invalid' },
            { field: 'new', code: 'personal' },
          ]),
        ),
    },
    {
      id: 'password-locked',
      label: 'S39: changing the password paused after wrong tries',
      render: (r, lang) => r.account.password(password(lang, 'mother', false, [], 'locked')),
    },
  ]
  return [...list, ...patientStates()].map((s) => ({ ...s, id: `portal-${s.id}` }))
}

const EMPTY_FORM = { token: '', values: {}, errors: [], problem: null }

function messagesVM(
  chrome: PortalChromeVM,
): Parameters<PortalRenderer['staffPortal']['messages']>[0] {
  return { chrome, patientReplies: [], threads: [], staff: [], form: EMPTY_FORM }
}

/** The placeholder home needs only the chrome; the rest of PortalHomeVM is the later task's. */
const profileOf = (who: Who): ProfileFactsVM => {
  const l = login(who)
  const [first = '', ...rest] = l.name.fa.split(' ')
  const [firstEn = '', ...restEn] = l.name.en.split(' ')
  const patient = who === 'mother'
  return {
    id: 5,
    nameFa: { first, last: rest.join(' ') },
    nameEn: patient ? { first: '', last: '' } : { first: firstEn, last: restEn.join(' ') },
    role: l.role,
    title: l.title,
    signIn: patient ? PATIENT_NUMBERS.mother : (l.email ?? ''),
    email: l.email ?? '',
    phone: null,
    status: 'active',
    createdAt: '2026-09-23T08:00:00Z',
    lastSignInAt: '2026-12-09T18:08:00Z',
    linked: [],
  }
}

function homeVM(chrome: PortalChromeVM): Parameters<PortalRenderer['portal']['home']>[0] {
  return {
    chrome,
    people: [],
    open: null,
    next: null,
    questionsWaiting: 0,
    nextStep: null,
    satisfaction: null,
  }
}

/** (cr-11-T38) A patient's cards, in the server's order. */
const patientCards = (messages: number): HomeCardVM[] =>
  homeCards(['book', 'messages', 'records', 'my_visits', 'details', 'people'], { messages })

/** (cr-8-T27) The patient page in the states of patient.fa.html (P1 to P12): the mother's account
 *  with her own record open and her son's, unchecked, beside it. */
function patientStates(): PortalState[] {
  const people = (open: 'mother' | 'son' = 'mother'): PersonCardVM[] => [
    {
      id: 11,
      number: PATIENT_NUMBERS.mother,
      ...PORTAL_NAMES.mother,
      relationship: 'self',
      open: open === 'mother',
      verified: true,
    },
    {
      id: 12,
      number: PATIENT_NUMBERS.son,
      ...PORTAL_NAMES.son,
      relationship: 'mother',
      open: open === 'son',
      verified: false,
    },
  ]
  const base = (lang: CoreLang, path: (l: CoreLang) => string, over = {}): PortalBaseVM => {
    const list = people()
    return {
      chrome: portalChrome(lang, 'mother', over, path),
      people: list,
      open: list.find((x) => x.open) ?? null,
    }
  }
  const dr = (lang: CoreLang): StaffRef => ({
    id: 1,
    name: lang === 'fa' ? 'دکتر احمدعلی فردوسی' : 'Dr Ahmadali Ferdousi',
    role: 'doctor',
    title: 'doctor',
  })
  const visit = (
    lang: CoreLang,
    id: number,
    startsAt: string,
    status: PortalVisitRowVM['status'],
    cancellable = true,
    reason: PortalVisitRowVM['reason'] = 'eyelids',
  ): PortalVisitRowVM => ({
    bookingId: id,
    startsAt,
    endsAt: startsAt.replace(
      /T(\d\d):(\d\d)/,
      (_, h: string, m: string) => `T${h}:${String(Number(m) + 15).padStart(2, '0')}`,
    ),
    doctor: dr(lang),
    reason,
    status,
    cancellable,
  })
  const details = (lang: CoreLang): RecordDetailsVM => ({
    first: PORTAL_NAMES.mother.first,
    last: PORTAL_NAMES.mother.last,
    father: lang === 'fa' ? 'علی' : 'Ali',
    nid: '0012345679',
    passport: '',
    nationality: '',
    birth: '1985-05-04',
    sex: 'female',
    tel: PHONES.mobile,
    landline: null,
    email: PORTAL_EMAILS.mother,
    province: 'tehran',
    city: lang === 'fa' ? 'تهران' : 'Tehran',
    address: lang === 'fa' ? 'خیابان نمونه، پلاک ۱۲' : '12 Sample Street',
    postal: '',
    emName: lang === 'fa' ? 'رضا نمونه‌زاده' : 'Reza Sample',
    emRel: lang === 'fa' ? 'همسر' : 'husband',
    emTel: PHONES.mobile2,
    insurer: '',
    insuranceNo: '0012345678',
    supp: 'none',
    suppNo: '',
    lang: 'fa',
    source: null,
    refName: '',
  })
  const home = portalPaths.portal.home
  const states: PortalState[] = [
    {
      id: 'home',
      label:
        'cr-8-T27, DS-82: the home with a next visit, a question, a next step and the question after a visit',
      render: (r, lang) =>
        r.portal.home({
          ...base(lang, home, { questionsWaiting: 1 }),
          next: visit(lang, 201, '2026-12-19T13:00:00Z', 'booked'),
          questionsWaiting: 1,
          cards: patientCards(1),
          // (cr-9-T4, DS-89) the oldest waiting question, quoted
          question: {
            text:
              lang === 'fa'
                ? 'قطره‌ای که هفتهٔ پیش نوشتم سوزش یا قرمزی ایجاد کرده است؟'
                : 'Has the drop I prescribed last week caused any stinging or redness?',
            author: dr(lang),
            askedAt: '2026-12-15T13:50:00Z',
          },
          nextStep: { dueOn: '2026-12-26', note: '', stage: 'operated', surgery: null },
          satisfaction: { bookingId: 190, startsAt: '2026-11-28T13:00:00Z', doctor: dr(lang) },
          // (DS-82, bug cr-8-sit7-functional-5) the record card names the latest shared entry.
          // (bugs cr-8-sit9-functional-1, -mobile-2) the heading is a key of portal.note_headings.
          latestShared: {
            heading: 'medicines',
            author: dr(lang),
            sharedAt: '2026-11-28T15:00:00Z',
          },
        }),
    },
    {
      id: 'home-must-change',
      label: 'cr-11-T131, R33b, MK-93: the time of the next visit must change',
      render: (r, lang) =>
        r.portal.home({
          ...base(lang, home),
          next: { ...visit(lang, 201, '2026-12-19T13:00:00Z', 'booked'), mustChange: true },
          questionsWaiting: 0,
          cards: patientCards(0),
          nextStep: null,
          satisfaction: null,
        }),
    },
    {
      id: 'visits-must-change',
      label: 'cr-11-T131, R33b, MK-93: one of two booked visits must change',
      render: (r, lang) =>
        r.portal.visits({
          ...base(lang, portalPaths.portal.visits),
          upcoming: [
            { ...visit(lang, 201, '2026-12-19T13:00:00Z', 'booked'), mustChange: true },
            visit(lang, 203, '2026-12-26T13:00:00Z', 'booked'),
          ],
          past: [],
        }),
    },
    {
      id: 'home-off',
      label:
        'cr-11-T56, BA-148, DS-192: online booking off in this language: the still card, and the check-up by phone',
      render: (r, lang) =>
        r.portal.home({
          ...base(lang, home),
          next: null,
          questionsWaiting: 0,
          cards: patientCards(0),
          nextStep: { dueOn: '2026-12-26', note: '', stage: 'operated', surgery: null },
          satisfaction: null,
          latestShared: null,
          switches: OFF,
        }),
    },
    {
      id: 'home-questions',
      label:
        'cr-9-T4, DS-89 state P14: three questions waiting, the oldest from the office, longer than 200 characters',
      render: (r, lang) =>
        r.portal.home({
          ...base(lang, home, { questionsWaiting: 3 }),
          next: null,
          questionsWaiting: 3,
          cards: patientCards(3),
          question: {
            text: `QSTART ${(lang === 'fa' ? 'لطفاً نتیجهٔ آزمایش خون را بفرستید. ' : 'Please send the blood test result. ').repeat(12)}QEND`,
            author: {
              id: 5,
              name: lang === 'fa' ? 'شیرین مرادی' : 'Shirin Moradi',
              role: 'assistant',
              title: null,
            },
            askedAt: '2026-12-10T08:00:00Z',
          },
          nextStep: { dueOn: null, note: '', stage: 'none', surgery: null },
          satisfaction: null,
          latestShared: null,
        }),
    },
    {
      id: 'home-surgery',
      label:
        'BA-86, bugs cr-8-sit9-functional-2, -regression-1, -functional-1: surgery booked (date and place, no check-up), latest shared entry without a heading',
      render: (r, lang) =>
        r.portal.home({
          ...base(lang, home),
          next: null,
          questionsWaiting: 0,
          cards: patientCards(0),
          nextStep: {
            dueOn: null,
            note: '',
            stage: 'surgery_booked',
            surgery: { date: '2027-01-20', place: 'negah' },
          },
          satisfaction: null,
          latestShared: { heading: '', author: dr(lang), sharedAt: '2026-11-28T15:00:00Z' },
        }),
    },
    {
      id: 'home-thanks',
      label:
        'cr-8-T40 part 2, DS-86: the question after a visit sent: the thanks message, and the card gone',
      render: (r, lang) =>
        r.portal.home({
          ...base(lang, home, { notice: 'thanks' }),
          next: visit(lang, 201, '2026-12-19T13:00:00Z', 'booked'),
          questionsWaiting: 0,
          cards: patientCards(0),
          nextStep: null,
          satisfaction: null,
        }),
    },
    {
      id: 'home-empty',
      label:
        'cr-8-T27, P1, P2: no visit booked, no question waiting, no next step (the card absent)',
      render: (r, lang) =>
        r.portal.home({
          ...base(lang, home),
          next: null,
          questionsWaiting: 0,
          cards: patientCards(0),
          nextStep: null,
          satisfaction: null,
        }),
    },
    {
      id: 'home-added',
      label: 'cr-8-T27, P5: a person just added, open and not yet checked',
      render: (r, lang) => {
        const list = people('son')
        return r.portal.home({
          chrome: portalChrome(lang, 'mother', { notice: 'person_added' }),
          people: list,
          open: list[1] ?? null,
          next: null,
          questionsWaiting: 0,
          cards: patientCards(0),
          nextStep: null,
          satisfaction: null,
        })
      },
    },
    {
      id: 'home-archived',
      label: 'cr-8-T27, A10: every record on the account archived',
      render: (r, lang) =>
        r.portal.home({
          chrome: portalChrome(lang, 'mother'),
          people: [],
          open: null,
          allArchived: true,
          next: null,
          questionsWaiting: 0,
          cards: patientCards(0),
          nextStep: null,
          satisfaction: null,
        }),
    },
    {
      id: 'visits',
      label:
        'cr-8-T27, DS-87, P7: an upcoming visit, one less than 2 hours away, and past visits (checked-in only)',
      render: (r, lang) =>
        r.portal.visits({
          ...base(lang, portalPaths.portal.visits),
          upcoming: [
            visit(lang, 202, '2026-12-12T09:30:00Z', 'booked', false),
            visit(lang, 201, '2026-12-19T13:00:00Z', 'booked'),
          ],
          past: [
            // (bug cr-8-sit7-functional-1, R91) the routine check and the check-up after an
            // operation are named as on the staff pages.
            visit(lang, 180, '2026-10-04T12:30:00Z', 'arrived', false, 'routine'),
            visit(lang, 190, '2026-11-28T13:00:00Z', 'seen', false, 'post-op'),
            visit(lang, 185, '2026-11-01T12:30:00Z', 'no_show', false),
          ],
        }),
    },
    {
      id: 'visits-cancelled',
      label: 'bug cr-11-sit4-accessibility-2-8, its sibling: the answer to a cancelled visit',
      render: (r, lang) =>
        r.portal.visits({
          ...base(lang, portalPaths.portal.visits, { notice: 'cancelled' }),
          upcoming: [],
          past: [],
        }),
    },
    {
      id: 'visits-empty',
      label: 'cr-8-T27, DS-87: nothing booked and no visit yet',
      render: (r, lang) =>
        r.portal.visits({ ...base(lang, portalPaths.portal.visits), upcoming: [], past: [] }),
    },
    {
      id: 'visits-off',
      label: '1.27.10, Q20: online booking off in this language: the number in place of the button',
      render: (r, lang) =>
        r.portal.visits({
          ...base(lang, portalPaths.portal.visits),
          upcoming: [visit(lang, 201, '2026-12-19T13:00:00Z', 'booked')],
          past: [],
          switches: OFF,
        }),
    },
    {
      id: 'cancel',
      label: 'cr-8-T27, P6: cancel a visit, asked once',
      render: (r, lang) =>
        r.portal.cancel({
          ...base(lang, portalPaths.portal.visits),
          visit: visit(lang, 201, '2026-12-19T13:00:00Z', 'booked'),
          problem: null,
        }),
    },
    {
      id: 'cancel-late',
      label: 'cr-8-T27, P7: less than 2 hours before: phone the office',
      render: (r, lang) =>
        r.portal.cancel({
          ...base(lang, portalPaths.portal.visits),
          visit: visit(lang, 202, '2026-12-12T09:30:00Z', 'booked', false),
          problem: 'too_late',
        }),
    },
    {
      id: 'details',
      label: 'cr-8-T27, DS-78: details with a waiting change marked and the last declined reason',
      render: (r, lang) =>
        r.portal.details({
          ...base(lang, portalPaths.portal.details),
          details: details(lang),
          waiting: {
            at: '2026-12-07T09:00:00Z',
            // (bugs cr-8-T37-regression-1, cr-8-sit7-functional-4, -accessibility-7) a change
            // to the empty landline is marked on its line.
            rows: [
              { field: 'address', old: '', new: '' },
              { field: 'landline', old: '', new: '021 8800 0000' },
              { field: 'last_en' as PortalFieldName, old: '', new: 'Sample' },
            ],
          },
          declined: {
            at: '2026-10-24T09:00:00Z',
            reply:
              lang === 'fa'
                ? 'کد ملی با کارت شناسایی یکی نبود؛ کارت را روز ویزیت همراه بیاورید.'
                : 'The national code did not match the identity card; bring the card on the day of the visit.',
          },
        }),
    },
    {
      id: 'details-sent',
      label: 'bug cr-11-sit4-accessibility-2-8: the answer to an accepted change request',
      render: (r, lang) =>
        r.portal.details({
          ...base(lang, portalPaths.portal.details, { notice: 'change_sent' }),
          details: details(lang),
          waiting: null,
          declined: null,
        }),
    },
    {
      id: 'details-erase-sent',
      label: 'bug cr-11-sit4-accessibility-1: the answer to an accepted request to delete',
      render: (r, lang) =>
        r.portal.details({
          ...base(lang, portalPaths.portal.details, { notice: 'erase_asked' }),
          details: details(lang),
          waiting: null,
          declined: null,
          eraseWaiting: true,
        }),
    },
    {
      id: 'details-erase-waiting',
      label: 'cr-11-T55, R103, DS-111: the request to delete the information waits for the office',
      render: (r, lang) =>
        r.portal.details({
          ...base(lang, portalPaths.portal.details),
          details: details(lang),
          waiting: null,
          declined: null,
          eraseWaiting: true,
        }),
    },
    {
      id: 'details-erase-declined',
      label:
        'cr-11-T55, R103, DS-111: the request to delete was declined, with the reason; it can be sent again',
      render: (r, lang) =>
        r.portal.details({
          ...base(lang, portalPaths.portal.details),
          details: details(lang),
          waiting: null,
          declined: null,
          eraseDeclined: {
            at: '2026-12-08T09:00:00Z',
            reply:
              lang === 'fa'
                ? 'تلفنی گفتید که درخواست از شما نبوده است.'
                : 'You told us on the phone that you had not asked for this.',
          },
        }),
    },
    {
      id: 'details-erase-other',
      label: '1.27.10: the request to delete was for another record than the open one (409)',
      render: (r, lang) =>
        r.portal.details({
          ...base(lang, portalPaths.portal.details),
          details: details(lang),
          waiting: null,
          declined: null,
          problem: 'other_record',
        }),
    },
    {
      id: 'change',
      label: 'cr-8-T27, R82: ask to change the details, filled in from the record',
      render: (r, lang) =>
        r.portal.change({
          ...base(lang, portalPaths.portal.change),
          details: details(lang),
          form: { token: '', values: {}, errors: [], problem: null },
        }),
    },
    {
      id: 'change-refused',
      label: 'cr-8-T27: a change refused: errors beside the fields; one already waiting',
      render: (r, lang) =>
        r.portal.change({
          ...base(lang, portalPaths.portal.change),
          details: details(lang),
          form: {
            token: '',
            values: { first: PORTAL_NAMES.mother.first, last: '', nid: '0012345670' },
            errors: [
              { field: 'last', code: 'required' },
              { field: 'nid', code: 'checksum' },
            ],
            problem: 'already_waiting',
          },
        }),
    },
    {
      id: 'change-phone-refused',
      label:
        'cr-11-T56, DS-100, DS-158: a refused code, half an English name and half a contact’s name',
      render: (r, lang) =>
        r.portal.change({
          ...base(lang, portalPaths.portal.change),
          details: details(lang),
          form: {
            token: '',
            values: {
              tel_country: 'other',
              tel_cc: '999',
              tel_was: 'IR',
              tel: '912000123',
              first_en: 'Sample',
              last_en: '',
              em_first: lang === 'fa' ? 'رضا' : 'Reza',
              em_last: '',
            },
            errors: [
              { field: 'tel_cc', code: 'invalid' },
              { field: 'last_en', code: 'required' },
              { field: 'em_last', code: 'required' },
            ],
            problem: null,
          },
        }),
    },
    {
      id: 'change-other',
      label:
        'openapi 1.27.9, bug cr-11-sit2-functional-3-03: another record was opened meanwhile: nothing sent, the open record’s own details',
      render: (r, lang) => {
        const list = people('son')
        return r.portal.change({
          chrome: portalChrome(lang, 'mother', {}, portalPaths.portal.change),
          people: list,
          open: list[1] ?? null,
          details: { ...details(lang), ...PORTAL_NAMES.son, email: '' },
          form: {
            token: '',
            values: { city: 'TYPED-FOR-ANOTHER' },
            errors: [],
            problem: 'other_record',
          },
        })
      },
    },
    {
      id: 'add',
      label: 'cr-8-T27, R65: add a person to this account',
      render: (r, lang) =>
        r.portal.addPerson({
          ...base(lang, portalPaths.portal.addPerson),
          form: { token: 'fixture-token-add', values: {}, errors: [], problem: null },
        }),
    },
    {
      id: 'add-refused',
      label: 'cr-8-T27: adding refused: the name and date of birth',
      render: (r, lang) =>
        r.portal.addPerson({
          ...base(lang, portalPaths.portal.addPerson),
          form: {
            token: 'fixture-token-add-2',
            values: { first: '', last: PORTAL_NAMES.son.last, rel: 'guardian' },
            errors: [
              { field: 'first', code: 'required' },
              { field: 'birth', code: 'required' },
            ],
            problem: null,
          },
        }),
    },
    {
      id: 'add-no-rel',
      label:
        'cr-9-T4, DS-88 state P13: sent with no relationship chosen; name and birth date kept, focus on the first choice',
      render: (r, lang) =>
        r.portal.addPerson({
          ...base(lang, portalPaths.portal.addPerson),
          form: {
            token: 'fixture-token-add-3',
            values: {
              first: PORTAL_NAMES.son.first,
              last: PORTAL_NAMES.son.last,
              birth_year: lang === 'fa' ? '1342' : '1963',
              birth_month: '5',
              birth_day: '10',
            },
            errors: [{ field: 'rel', code: 'required' }],
            problem: null,
          },
        }),
    },
    ...bookStates(base, dr),
  ]
  return states.map((x) => ({ ...x, id: `patient-${x.id}` }))
}

const ON: SwitchesVM = { booking: 'on', call: 'on', abroad: 'on' }
const OFF: SwitchesVM = { ...ON, booking: 'off' }
const OPTOMETRIST = { fa: 'بینایی‌سنج نمونه', en: 'Sample Optometrist' } as const

/** (cr-8-T28) Booking from the patient page (#book, #book-time, #book-done; DS-66, DS-72) and
 *  the messages and medical record page (#record; R77, R78), in each state the screens show. */
function bookStates(
  base: (lang: CoreLang, path: (l: CoreLang) => string, over?: object) => PortalBaseVM,
  dr: (lang: CoreLang) => StaffRef,
): PortalState[] {
  const weeks = fixtureWeeks(testConfig('sample'), { days: 14, closed: [2] })
  /** The same times, with a full day beside the closed one. */
  const withFull = fixtureWeeks(testConfig('sample'), { days: 14, closed: [2], full: [4] })
  const free = freeSlots(weeks)
  const s0 = free[0]?.value ?? ''
  const s1 = free[1]?.value ?? ''
  const pairAt = free[0]?.startsAt ?? '2026-12-12T12:30:00Z'
  const book = portalPaths.portal.book
  const form = (over: Partial<PortalBookVM['form']> = {}): PortalBookVM['form'] => ({
    token: 'fixture-token-book',
    values: {},
    errors: [],
    problem: null,
    ...over,
  })
  const vm = (lang: CoreLang, over: Partial<PortalBookVM> = {}): PortalBookVM => ({
    ...base(lang, book),
    step: 'who',
    form: form(),
    doctor: null,
    weeks: [],
    pairs: [],
    limited: null,
    whom: 'doctor',
    switches: ON,
    hasBooked: false,
    ...over,
  })
  const time = (lang: CoreLang, who: string[], over: Partial<PortalBookVM> = {}): PortalBookVM =>
    vm(lang, {
      step: 'time',
      doctor: dr(lang),
      weeks,
      form: form({ values: { who, whom: 'doctor', reason: 'strabismus', op: 'unsure' } }),
      ...over,
    })
  const mother = PORTAL_NAMES.mother
  const message = (id: number, at: string, over: Partial<PatientMessageVM>): PatientMessageVM => ({
    id,
    at,
    author: {
      login: { id: 7, name: 'Sample Assistant', role: 'assistant', title: null },
      actingAdmin: null,
    },
    fromPatient: false,
    mine: false,
    isQuestion: false,
    answered: false,
    text: '',
    edited: false,
    withdrawn: false,
    ...over,
  })
  const record = (lang: CoreLang, over: Partial<PortalRecordVM> = {}): PortalRecordVM => ({
    // (cr-9-T4, DS-89) the waiting question is counted on the record tab
    ...base(lang, portalPaths.portal.record, { questionsWaiting: 1 }),
    messages: [
      message(301, '2026-12-15T13:50:00Z', {
        author: { login: dr(lang), actingAdmin: null },
        isQuestion: true,
        text:
          lang === 'fa'
            ? 'قطره‌ای که هفتهٔ پیش نوشتم سوزش یا قرمزی ایجاد کرده است؟'
            : 'Has the drop I prescribed last week caused any stinging or redness?',
      }),
      message(298, '2026-12-08T06:45:00Z', {
        text:
          lang === 'fa'
            ? 'نوبت معاینهٔ بعدی شما را می‌توانید از همین صفحه بگیرید.'
            : 'You can book your next examination on this page.',
      }),
      message(299, '2026-12-09T18:10:00Z', {
        author: {
          login: { id: 11, patient: true, name: `${mother.first} ${mother.last}` },
          actingAdmin: null,
        },
        fromPatient: true,
        mine: true,
        edited: true,
        text:
          lang === 'fa'
            ? 'ممنون. نتیجهٔ آزمایش را روز ویزیت همراه بیاورم؟'
            : 'Thank you. Should I bring the test result on the day?',
      }),
      message(300, '2026-12-10T12:35:00Z', { withdrawn: true, text: '' }),
    ],
    shared: [
      {
        id: 401,
        at: '2026-11-28T13:00:00Z',
        sharedAt: '2026-11-28T14:00:00Z',
        author: dr(lang),
        heading: 'visit',
        text:
          lang === 'fa'
            ? 'پلک بالای چشم راست معاینه شد. قطرهٔ اشک مصنوعی، روزی چهار بار، تا ویزیت بعد.'
            : 'The upper lid of the right eye was examined. Artificial tears, four times a day, until the next visit.',
      },
    ],
    form: { token: '', values: {}, errors: [], problem: null },
    ...over,
  })
  return [
    {
      id: 'book',
      label: 'cr-8-T28, #book (R67, R91): who, the reason and the optional question',
      render: (r, lang) => r.portal.book(vm(lang)),
    },
    {
      id: 'book-one',
      label: 'cr-11-T56, DS-106: an account with one person: the questions name them',
      render: (r, lang) => {
        const v = vm(lang)
        return r.portal.book({ ...v, people: v.people.slice(0, 1) })
      },
    },
    {
      id: 'book-off',
      label: 'cr-11-T56, BA-148, DS-192: online booking off in this language, a visit is booked',
      render: (r, lang) => r.portal.book(vm(lang, { switches: OFF, hasBooked: true })),
    },
    {
      id: 'book-off-none',
      label: 'cr-11-T56, BA-148: online booking off, no visit booked',
      render: (r, lang) => r.portal.book(vm(lang, { switches: OFF })),
    },
    {
      id: 'book-off-sent',
      label:
        'cr-11-T56, BA-159: a time sent after booking went off: not booked, and what was asked',
      render: (r, lang) =>
        r.portal.book(
          vm(lang, {
            step: 'time',
            switches: OFF,
            hasBooked: true,
            form: form({
              values: { who: ['12'], whom: 'doctor', reason: 'eyelids', slot: s0 },
              problem: 'switched_off',
            }),
          }),
        ),
    },
    {
      id: 'book-refused',
      label: 'cr-8-T28: step 1 refused: nobody ticked, no reason',
      render: (r, lang) =>
        r.portal.book(
          vm(lang, {
            form: form({
              values: { op: 'yes' },
              errors: [
                { field: 'who', code: 'required' },
                { field: 'reason', code: 'required' },
              ],
            }),
          }),
        ),
    },
    {
      id: 'book-routine-phone',
      label: 'cr-8-T28, BA-99: no optometrist hours: the office phone and the call request',
      render: (r, lang) =>
        r.portal.book(
          vm(lang, {
            whom: 'optometrist',
            form: form({
              values: { who: ['11'], whom: 'optometrist', reason: 'routine' },
              problem: 'routine_by_phone',
            }),
          }),
        ),
    },
    {
      id: 'book-routine-none',
      label:
        'bug cr-11-sit4-functional-2-02, BA-99: the optometrist has no free time and call requests are off: the number alone',
      render: (r, lang) =>
        r.portal.book(
          vm(lang, {
            whom: 'optometrist',
            switches: { booking: 'on', call: 'off', abroad: null },
            form: form({
              values: { who: ['11'], whom: 'optometrist', reason: 'routine' },
              problem: 'no_times',
            }),
          }),
        ),
    },
    {
      id: 'book-time',
      label: 'cr-8-T28, #book-time: one person, the next free time and the other times',
      render: (r, lang) => r.portal.book(time(lang, ['12'])),
    },
    {
      id: 'book-time-optometrist',
      label: 'cr-11-T56, DS-106: the optometrist’s times, without a reason',
      render: (r, lang) =>
        r.portal.book(
          time(lang, ['12'], {
            whom: 'optometrist',
            doctor: { ...dr(lang), title: 'optometrist', name: OPTOMETRIST[lang] },
            form: form({ values: { who: ['12'], whom: 'optometrist', reason: 'routine' } }),
          }),
        ),
    },
    {
      id: 'book-time-checkup',
      label:
        'bug cr-8-audience-2-p3-1, MK-47: the times after "Book this check-up", the check-up reason carried',
      render: (r, lang) =>
        r.portal.book(
          time(lang, ['12'], { form: form({ values: { who: ['12'], reason: 'post-op' } }) }),
        ),
    },
    {
      id: 'book-time-refused',
      label:
        'bug cr-8-sit9-accessibility-3: one person, sent with no time: the summary leads to the times, the error beside them',
      render: (r, lang) =>
        r.portal.book(
          time(lang, ['12'], {
            form: form({
              values: { who: ['12'], reason: 'eyelids' },
              errors: [{ field: 'slot', code: 'required' }],
            }),
          }),
        ),
    },
    {
      id: 'book-time-two',
      label: 'cr-8-T28, DS-66: two people, the nearest times in a row and a time for each',
      render: (r, lang) =>
        r.portal.book(
          time(lang, ['11', '12'], {
            weeks: withFull,
            pairs: [{ slots: [s0, s1], startsAt: pairAt }],
          }),
        ),
    },
    // (DS-196) The server gives an empty select back as '' beside the time of the other person.
    ...(
      [
        ['empty', 'one select left empty', [s0, ''], 'required'],
        ['same', 'one time chosen for both', [s0, s0], 'invalid'],
      ] as const
    ).map(([id, what, slot, code]): PortalState => ({
      id: `book-time-two-${id}`,
      label: `bug cr-11-sit4-accessibility-2-7, DS-196: two people, refused: ${what}`,
      render: (r, lang) =>
        r.portal.book(
          time(lang, ['11', '12'], {
            weeks: withFull,
            pairs: [{ slots: [s0, s1], startsAt: pairAt }],
            form: form({
              values: { who: ['11', '12'], reason: 'eyelids', slot: [...slot] },
              errors: [{ field: 'slot', code }],
            }),
          }),
        ),
    })),
    {
      id: 'book-time-limit',
      label: 'cr-8-T28, P8 (R67, R26): this person already has two upcoming visits',
      render: (r, lang) =>
        r.portal.book(
          time(lang, ['12'], {
            form: form({ values: { who: ['12'], reason: 'eyelids' }, problem: 'phone_limit' }),
            limited: { id: 12, number: PATIENT_NUMBERS.son, ...PORTAL_NAMES.son },
          }),
        ),
    },
    {
      id: 'book-time-failed',
      label: 'cr-8-T28 (1.14.0, bug cr-8-sit5-pen-01): the per-client limit or the daily ceiling',
      render: (r, lang) =>
        r.portal.book(
          time(lang, ['12'], {
            form: form({ values: { who: ['12'], reason: 'eyelids', slot: s0 }, problem: 'failed' }),
          }),
        ),
    },
    {
      id: 'book-done',
      label: 'cr-8-T28, DS-72: two visits booked, each person named, no "keep this page"',
      render: (r, lang) =>
        r.portal.bookDone({
          ...base(lang, portalPaths.portal.bookDone),
          visits: [
            {
              person: { id: 11, number: PATIENT_NUMBERS.mother, ...PORTAL_NAMES.mother },
              startsAt: free[0]?.startsAt ?? pairAt,
              endsAt: free[1]?.startsAt ?? pairAt,
              doctor: dr(lang),
              reference: '48291736',
            },
            {
              person: { id: 12, number: PATIENT_NUMBERS.son, ...PORTAL_NAMES.son },
              startsAt: free[1]?.startsAt ?? pairAt,
              endsAt: free[2]?.startsAt ?? pairAt,
              doctor: dr(lang),
              reference: '48291737',
            },
          ],
        }),
    },
    {
      id: 'book-done-long',
      label: 'bug cr-11-sit4-mobile-1: the longest name a form takes, without a space',
      render: (r, lang) => {
        const long = (lang === 'fa' ? 'مهرانگیزالسادات' : 'Featherstonehaughs').repeat(3)
        return r.portal.bookDone({
          ...base(lang, portalPaths.portal.bookDone),
          visits: [
            {
              person: {
                id: 12,
                number: PATIENT_NUMBERS.son,
                first: long.slice(0, 40),
                last: long.slice(0, 40),
              },
              startsAt: free[0]?.startsAt ?? pairAt,
              endsAt: free[1]?.startsAt ?? pairAt,
              doctor: dr(lang),
              reference: '48291736',
              mustChange: true,
            },
          ],
        })
      },
    },
    {
      id: 'book-done-must-change',
      label: '1.27.10, R33b: the office closed the day of one of the two visits meanwhile',
      render: (r, lang) =>
        r.portal.bookDone({
          ...base(lang, portalPaths.portal.bookDone),
          visits: [
            {
              person: { id: 11, number: PATIENT_NUMBERS.mother, ...PORTAL_NAMES.mother },
              startsAt: free[0]?.startsAt ?? pairAt,
              endsAt: free[1]?.startsAt ?? pairAt,
              doctor: dr(lang),
              reference: '48291736',
              mustChange: true,
            },
            {
              person: { id: 12, number: PATIENT_NUMBERS.son, ...PORTAL_NAMES.son },
              startsAt: free[1]?.startsAt ?? pairAt,
              endsAt: free[2]?.startsAt ?? pairAt,
              doctor: dr(lang),
              reference: '48291737',
              mustChange: false,
            },
          ],
        }),
    },
    {
      id: 'record',
      label:
        'cr-8-T28, #record (R77, R78): a waiting question first, the reply form, the shared note',
      render: (r, lang) => r.portal.record(record(lang)),
    },
    {
      id: 'record-empty',
      label: 'cr-8-T28, P3: no message, nothing shared yet',
      render: (r, lang) => r.portal.record(record(lang, { messages: [], shared: [] })),
    },
    {
      id: 'record-withdrawn-question',
      label:
        'bug cr-8-sit10-functional-1 (R77, DS-74): a question the office withdrew waits for nothing',
      render: (r, lang) =>
        r.portal.record(
          record(lang, {
            messages: record(lang).messages.map((m) =>
              m.isQuestion ? { ...m, withdrawn: true, text: '' } : m,
            ),
          }),
        ),
    },
    {
      id: 'record-other',
      label:
        'openapi 1.27.9, bug cr-11-sit2-functional-3-03: a reply written while another record was opened: not sent, the text kept',
      render: (r, lang) =>
        r.portal.record(
          record(lang, {
            form: {
              token: '',
              values: { text: lang === 'fa' ? 'پیام برای پروندهٔ دیگر.' : 'For the other record.' },
              errors: [],
              problem: 'other_record',
            },
          }),
        ),
    },
    {
      id: 'record-refused',
      label: 'cr-8-T28: the reply refused (empty)',
      render: (r, lang) =>
        r.portal.record(
          record(lang, {
            form: {
              token: '',
              values: { text: '' },
              errors: [{ field: 'text', code: 'required' }],
              problem: null,
            },
          }),
        ),
    },
  ]
}
