// (cr-8-T35; cr-11-T47) The messages pages' states (staff.*.html#messages, #thread): the list with
// every kind of row, its filters, empty and refused; a conversation with a colleague, with all
// staff, with a patient, a long one, and the admin's view of two others'. Fixture data only.
import {
  portalPaths,
  type ConversationListVM,
  type ConversationVM,
  type CoreLang,
  type FormState,
  type PatientMessageVM,
  type PatientSuggestionVM,
  type PersonRef,
  type PortalChromeVM,
  type StaffMessageVM,
  type StaffMessagesVM,
  type StaffNewMessageVM,
  type StaffRef,
  type StaffThreadVM,
} from '@clinic/shared/core'
import type { PortalStaffState } from './staff.js'

interface Given {
  lang: CoreLang
  chromeOf: (who: 'assistant' | 'drFerdousi' | 'admin') => PortalChromeVM
  patient: PersonRef
  dr: StaffRef
  opt: StaffRef
  admin: StaffRef
  sec: StaffRef
  thread: readonly StaffMessageVM[]
  formOf: (extra?: Partial<FormState<never>>) => FormState<never>
}

const LONG = {
  fa: 'بیمارستان گفت اتاق عمل فقط صبح‌ها خالی است و باید برگهٔ مشاورهٔ بیهوشی، نتیجهٔ آزمایش خون و فهرست داروهای بیمار پیش از آن روز به دستشان برسد؛ همه را فرستادم و رسیدش را در پرونده گذاشتم.',
  en: 'The hospital says the theatre is free in the mornings only and wants the anaesthesia form, the blood test and the list of medicines before that day; I sent them all and put the receipt in the record.',
}

export function messageStates(given: Given): PortalStaffState[] {
  const { lang, chromeOf, patient, dr, opt, admin, sec, formOf } = given
  const fa = lang === 'fa'
  const empty = formOf()
  const none = { edit: false, withdraw: false, versions: false }
  const by = (login: StaffRef, actingAdmin: StaffRef | null = null) => ({ login, actingAdmin })
  const thread = given.thread.map((m) => ({ ...m, patient }))
  const [asked, answered] = thread
  const reza: PersonRef = {
    id: 43,
    number: '1048200',
    first: fa ? 'رضا' : 'Reza',
    last: fa ? 'نمونه' : 'Sample',
  }
  const latin: PersonRef = { id: 44, number: '1048300', first: 'Zainab', last: 'Sample-Al-Harthy' }

  const rows: ConversationVM[] = [
    {
      kind: 'patient',
      id: patient.id,
      with: patient,
      everyone: false,
      preview: fa ? 'بله، دوشنبه می‌آورم.' : 'Yes, I will bring them on Monday.',
      withdrawn: false,
      mine: false,
      at: '2026-12-10T04:45:00Z',
      unread: true,
    },
    {
      kind: 'patient',
      id: reza.id,
      with: reza,
      everyone: false,
      preview: fa
        ? 'نتیجهٔ آزمایش را روز ویزیت همراه بیاورم؟'
        : 'Should I bring the test result on the day of the visit?',
      withdrawn: false,
      mine: false,
      at: '2026-12-09T18:10:00Z',
      unread: true,
    },
    {
      kind: 'colleague',
      id: 21,
      with: [dr],
      everyone: false,
      preview: answered?.text ?? '',
      withdrawn: false,
      mine: false,
      at: '2026-12-09T16:15:00Z',
      unread: true,
      about: patient,
    },
    {
      kind: 'colleague',
      id: 24,
      with: [admin],
      everyone: true,
      preview: fa
        ? 'چهارشنبه ۲۵ آذر مطب بسته است.'
        : 'The office is closed on Wednesday 16 December.',
      withdrawn: false,
      mine: false,
      at: '2026-12-08T06:35:00Z',
      unread: false,
    },
    {
      kind: 'colleague',
      id: 25,
      with: [opt],
      everyone: false,
      preview: '',
      withdrawn: true,
      mine: true,
      at: '2026-12-07T09:00:00Z',
      unread: false,
    },
    {
      kind: 'patient',
      id: latin.id,
      with: latin,
      everyone: false,
      preview: 'Thank you, see you on the 15th.',
      withdrawn: false,
      mine: false,
      at: '2026-12-05T08:30:00Z',
      unread: false,
      lang: 'en',
    },
  ]
  const unread = { patients: 2, colleagues: 1 }
  const listOf = (extra: Partial<ConversationListVM> = {}): ConversationListVM => ({
    list: 'all',
    items: rows,
    unread,
    earlier: null,
    // (1.27.7) `staff-messages-before` is the list without it
    today: '2026-12-10',
    ...extra,
  })
  const only = (kind: ConversationVM['kind']) => rows.filter((c) => c.kind === kind)

  const page = (extra: Partial<StaffMessagesVM> = {}): StaffMessagesVM => ({
    chrome: chromeOf('assistant'),
    staff: [dr, opt, admin],
    form: empty,
    patientReplies: [],
    threads: [],
    conversations: listOf(),
    ...extra,
  })
  const open = (extra: Partial<StaffThreadVM> = {}): StaffThreadVM => ({
    chrome: chromeOf('assistant'),
    form: empty,
    messages: thread,
    conversations: listOf(),
    patient: null,
    ...extra,
  })
  const list = (id: string, label: string, extra: Partial<StaffMessagesVM> = {}) => ({
    id,
    label,
    render: ((r) => r.staffPortal.messages(page(extra))) as PortalStaffState['render'],
  })
  const nobody: StaffNewMessageVM['patient'] = { q: '', chosen: null, results: null, more: false }
  const chosen: PatientSuggestionVM = {
    ...patient,
    birthYear: 1968,
    birth: null,
    telEnd: '0000',
    verified: true,
    possibleDuplicate: false,
    archived: false,
  }
  const noForm: StaffNewMessageVM['form'] = { token: '', values: {}, errors: [], problem: null }
  const write = (id: string, label: string, extra: Partial<StaffNewMessageVM> = {}) => ({
    id,
    label,
    render: ((r) =>
      r.staffPortal.newMessage({
        chrome: chromeOf('assistant'),
        staff: [dr, opt, admin],
        patient: nobody,
        form: noForm,
        ...extra,
      })) as PortalStaffState['render'],
  })
  const conversation = (id: string, label: string, extra: Partial<StaffThreadVM> = {}) => ({
    id,
    label,
    render: ((r) => r.staffPortal.thread(open(extra))) as PortalStaffState['render'],
  })

  const fromPatient = (id: number, at: string, text: string): PatientMessageVM => ({
    id,
    at,
    author: {
      login: { id: 41, patient: true, name: `${patient.first} ${patient.last}` },
      actingAdmin: null,
    },
    fromPatient: true,
    mine: false,
    isQuestion: false,
    answered: false,
    text,
    edited: false,
    withdrawn: false,
  })
  const toPatient = (
    id: number,
    at: string,
    author: StaffRef,
    text: string,
    extra: Partial<PatientMessageVM> = {},
  ): PatientMessageVM => ({
    ...fromPatient(id, at, text),
    author: by(author),
    fromPatient: false,
    mine: author === sec,
    ...extra,
  })
  const talk: PatientMessageVM[] = [
    toPatient(
      901,
      '2026-11-28T15:00:00Z',
      dr,
      fa ? 'قطره سوزش یا قرمزی ایجاد کرده است؟' : 'Has the drop caused burning or redness?',
      { isQuestion: true, answered: true },
    ),
    fromPatient(902, '2026-11-28T18:20:00Z', fa ? 'نه، خوب بود.' : 'No, it was fine.'),
    toPatient(
      903,
      '2026-12-09T09:12:00Z',
      sec,
      fa ? 'آزمایش‌ها را دوشنبه می‌آورید؟' : 'Will you bring the tests on Monday?',
      { isQuestion: true, edited: true },
    ),
    toPatient(904, '2026-12-09T09:14:00Z', sec, fa ? 'اشتباه فرستادم.' : 'Sent by mistake.', {
      withdrawn: true,
    }),
    fromPatient(905, '2026-12-10T04:45:00Z', rows[0]?.preview ?? ''),
  ]
  const withPatient = (extra: Partial<NonNullable<StaffThreadVM['patient']>> = {}) => ({
    messages: [],
    patient: { person: patient, messages: talk, earlier: null, ...extra },
  })
  /** Thirty messages over ten days, the last year's among them: more than a window holds. */
  const long: StaffMessageVM[] = Array.from({ length: 30 }, (_, i) => ({
    ...(i % 2 === 0 ? asked : answered),
    id: 1000 + i,
    threadId: 21,
    at: new Date(
      Date.parse('2025-12-20T06:00:00Z') + (i < 3 ? i * 3_600_000 : (340 + i / 3) * 86_400_000),
    )
      .toISOString()
      .replace(/\.\d{3}Z$/, 'Z'),
    author: by(i % 2 === 0 ? sec : dr),
    to: i % 2 === 0 ? dr : sec,
    patient,
    text: i % 5 === 0 ? LONG[lang] : `${fa ? 'پیام' : 'Message'} ${String(i + 1)}`,
    edited: false,
    withdrawn: false,
    unread: false,
    can: none,
  }))

  return [
    list('staff-messages', 'DS-117, BA-109: colleagues and patients in one list, latest first'),
    list('staff-messages-patients', 'BA-109: only the patients', {
      conversations: listOf({ list: 'patients', items: only('patient') }),
    }),
    list('staff-messages-colleagues', 'BA-109: only the colleagues, with older ones', {
      conversations: listOf({
        list: 'colleagues',
        items: only('colleague'),
        earlier: `${portalPaths.staff.messageList(lang, 'colleagues')}before/1765184400-50/`,
      }),
    }),
    list('staff-messages-empty', 'cr-8-T35, S55: no conversation', {
      conversations: listOf({ items: [], unread: { patients: 0, colleagues: 0 } }),
    }),
    {
      id: 'staff-messages-before',
      label: '1.27.7 not in yet: rows with their day only',
      render: (r) => {
        const conversations = structuredClone(listOf())
        delete conversations.today
        for (const c of conversations.items) {
          delete c.about
          delete c.lang
        }
        return r.staffPortal.messages(page({ conversations }))
      },
    },
    write('message-new', 'cr-11-T91, DS-145: a new message to a colleague'),
    write('message-new-found', 'cr-11-T91, Q16: the look-up by its button, without script', {
      patient: { ...nobody, q: patient.last, results: [chosen, { ...chosen, ...latin }] },
      form: { ...noForm, values: { to: String(dr.id), text: LONG[lang] } },
    }),
    write('message-new-chosen', 'cr-11-T91: about a chosen patient', {
      patient: { ...nobody, chosen },
      form: { ...noForm, values: { to: String(dr.id), patient: String(chosen.id) } },
    }),
    write('message-new-refused', 'cr-11-T91 (422): nobody to send to and no text', {
      patient: { ...nobody, chosen },
      form: {
        ...noForm,
        values: { patient: String(chosen.id) },
        errors: [
          { field: 'to', code: 'required' },
          { field: 'text', code: 'required' },
        ],
      },
    }),
    write('message-new-choose', 'cr-11-T91, Q16 (422): a name typed and nobody chosen', {
      patient: { ...nobody, q: patient.last, results: [chosen] },
      form: {
        ...noForm,
        values: { to: 'all', text: LONG[lang] },
        errors: [{ field: 'patient', code: 'choose' }],
      },
    }),
    write('message-new-limited', 'cr-11-T91, Q17 (429): too many searches', {
      patient: { ...nobody, q: patient.last },
      form: {
        ...noForm,
        values: { to: String(dr.id), text: LONG[lang] },
        problem: 'search_limited',
      },
    }),
    conversation('staff-thread', 'DS-118, BA-69: a conversation with a colleague'),
    conversation(
      'staff-thread-withdrawn',
      'DS-118, R75: a withdrawn message stays, struck through',
      {
        messages: thread.map((m, i) => (i === 0 ? { ...m, withdrawn: true, can: none } : m)),
      },
    ),
    conversation('staff-thread-long', 'BA-109: more messages than the window holds', {
      messages: long,
    }),
    conversation('staff-thread-all', 'BA-69, DS-73: to all staff, about no patient', {
      messages: [
        {
          id: 341,
          threadId: 24,
          at: '2026-12-08T06:35:00Z',
          author: by(admin),
          to: null,
          patient: null,
          text: rows[3]?.preview ?? '',
          edited: false,
          withdrawn: false,
          unread: false,
          can: none,
        },
      ],
    }),
    conversation('staff-thread-admin', 'BA-69, R75: the admin reads two others’ conversation', {
      chrome: chromeOf('admin'),
      messages: thread.map((m) => ({
        ...m,
        unread: false,
        can: { edit: true, withdraw: true, versions: true },
      })),
    }),
    {
      id: 'message-versions',
      label: 'bug cr-11-sit2-accessibility-2-4: the earlier versions of a message to a colleague',
      render: (r) =>
        r.staffPortal.versions({
          chrome: chromeOf('assistant'),
          kind: 'staff_message',
          back: portalPaths.staff.thread(lang, 24),
          versions: [
            {
              version: 1,
              at: '2026-12-08T06:35:00Z',
              editor: by(sec),
              text: rows[3]?.preview ?? '',
            },
          ],
        }),
    },
    {
      id: 'staff-thread-alone',
      label: 'cr-11-T63 not in yet: no list beside the conversation',
      render: (r) => {
        const vm = open()
        delete vm.conversations
        return r.staffPortal.thread(vm)
      },
    },
    conversation(
      'staff-thread-edit-refused',
      'bug cr-8-sit10-functional-3 (1.18.0): an edit of a staff message left blank (422)',
      {
        form: formOf({
          values: { edit: '321', text: '' },
          errors: [{ field: 'text', code: 'required' }],
        }),
      },
    ),
    conversation(
      'staff-thread-sent',
      'bug cr-8-sit10-accessibility-2: a new message opens its conversation',
      { chrome: { ...chromeOf('assistant'), notice: 'sent' } },
    ),
    conversation('staff-thread-refused', 'cr-8-T35: a reply without text', {
      form: formOf({ errors: [{ field: 'text', code: 'required' }] }),
    }),
    conversation(
      'staff-thread-refused-typed',
      'cr-9-T4, bug cr-8-accessibility-p1-5 (1.20.0): a refused reply is the thread again, the text kept beside its error',
      {
        form: formOf({
          values: { thread: '1', text: 'REPLY-KEPT ' + 'ب'.repeat(40) },
          errors: [{ field: 'text', code: 'too_long' }],
        }),
      },
    ),
    conversation('staff-patient-thread', 'DS-118, R102: a patient’s conversation', withPatient()),
    conversation('staff-patient-thread-earlier', 'DS-92: older lines on the record', {
      ...withPatient({
        earlier: `${portalPaths.staff.section(lang, patient.id, 'talk')}before/901/`,
      }),
    }),
    conversation('staff-patient-thread-refused', 'R102: a reply to a patient without text', {
      ...withPatient(),
      form: formOf({ errors: [{ field: 'text', code: 'required' }] }),
    }),
    conversation('staff-patient-thread-none', 'R102: nothing written yet', {
      ...withPatient({ messages: [] }),
    }),
  ]
}
