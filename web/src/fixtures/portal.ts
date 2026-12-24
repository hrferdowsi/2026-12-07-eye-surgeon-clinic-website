// (cr-8-T6, T7) The portal's gallery states: the chrome with and without the acting banner, and
// the account pages in every state of the account mockups (A1 to A9; A6 is the chrome's notice,
// A11 is the script's, A10 is the patient home's). Built from portalScenario and the test names
// and numbers of @clinic/shared/fixtures (standards 13g, "Test data"): no real person, no password.
import {
  portalPaths,
  type CoreLang,
  type FieldError,
  type PersonCardVM,
  type PortalBaseVM,
  type PortalVisitRowVM,
  type RecordDetailsVM,
  type StaffRef,
  type OneTimePasswordVM,
  type PasswordVM,
  type PortalChromeVM,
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
} from '@clinic/shared/fixtures'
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
    counts: patient ? null : { unread: 3, changeRequests: 2, adminRequests: 0, followUpsDue: 1 },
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
  render: (r: PortalRenderer & Pick<WebRenderer, 'error'>, lang: CoreLang) => string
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
      id: 'password-change',
      label: 'S39: change password (staff: 12 characters)',
      render: (r, lang) => r.account.password(password(lang, 'assistant', false)),
    },
    {
      id: 'password-change-errors',
      label: 'S39: a wrong current password and a weak new one',
      render: (r, lang) =>
        r.account.password(
          password(lang, 'mother', false, [
            { field: 'current', code: 'invalid' },
            { field: 'new', code: 'weak' },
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
          ...base(lang, home),
          next: visit(lang, 201, '2026-12-19T13:00:00Z', 'booked'),
          questionsWaiting: 1,
          nextStep: { dueOn: '2026-12-26', note: '', stage: 'operated', surgery: null },
          satisfaction: { bookingId: 190, startsAt: '2026-11-28T13:00:00Z', doctor: dr(lang) },
          // (DS-82, bug cr-8-sit7-functional-5) the record card names the latest shared entry.
          latestShared: {
            heading: lang === 'fa' ? 'خلاصهٔ ویزیت ۷ آذر' : 'Summary of your visit on 28 November',
            author: dr(lang),
            sharedAt: '2026-11-28T15:00:00Z',
          },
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
      id: 'visits-empty',
      label: 'cr-8-T27, DS-87: nothing booked and no visit yet',
      render: (r, lang) =>
        r.portal.visits({ ...base(lang, portalPaths.portal.visits), upcoming: [], past: [] }),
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
  ]
  return states.map((x) => ({ ...x, id: `patient-${x.id}` }))
}
