// (cr-8-T40 part 2) Gallery states of the requests pages (DS-78, DS-79), the merge (BA-55), the
// history (R88) and the figures (DS-81): each page as it opens, refused, with its 409 problem
// and empty, for the admin and (requests) for an assistant. Test data only (example.com).
import type {
  AdminAuditVM,
  AdminFiguresVM,
  AdminMergeVM,
  AdminRequestVM,
  CoreLang,
  FieldError,
  FormValues,
  PatientRowVM,
  PatientSuggestionVM,
  PersonRef,
  PickVM,
  PortalFieldName,
  RecordDetailsVM,
  SiteConfig,
  StaffAdminRequestsVM,
  StaffRef,
} from '@clinic/shared/core'
import { PATIENT_NUMBERS, PORTAL_NAMES } from '@clinic/shared/fixtures'
import { eraseStates } from './admin-erase.js'
import { portalStaffChromeOf, type PortalStaffState } from './staff.js'

export function adminStates2(config: SiteConfig, lang: CoreLang): PortalStaffState[] {
  const fa = lang === 'fa'
  const admin = portalStaffChromeOf(lang, 'admin')()
  const assistant = portalStaffChromeOf(lang, 'assistant')()
  const dr: StaffRef = { id: 1, name: config.doctor.name[lang], role: 'doctor', title: 'doctor' }
  const optometrist: StaffRef = {
    id: 3,
    name: fa ? 'بینایی‌سنج نمونه' : 'Sample Optometrist',
    role: 'doctor',
    title: 'optometrist',
  }
  const sec: StaffRef = {
    id: 5,
    name: fa ? 'منشی نمونه' : 'Sample Assistant',
    role: 'assistant',
    title: null,
  }
  const boss: StaffRef = {
    id: 2,
    name: fa ? 'مدیر نمونه' : 'Sample Admin',
    role: 'admin',
    title: null,
  }
  const mother = { id: 11, number: PATIENT_NUMBERS.mother, ...PORTAL_NAMES.mother }
  const son = { id: 12, number: PATIENT_NUMBERS.son, ...PORTAL_NAMES.son }
  const by = (login: StaffRef) => ({ login, actingAdmin: null })
  /** (cr-9-T4) The record 42 a refused raise form names (1.20.0 `subject`). */
  const subject42: PatientRowVM = {
    ...mother,
    id: 42,
    birthYear: 1982,
    tel: null,
    matched: [],
    verified: true,
    possibleDuplicate: false,
    archived: false,
    stage: 'none',
    allergy: false,
  }
  const patientBy = {
    login: { id: 41, patient: true as const, name: `${mother.first} ${mother.last}` },
    actingAdmin: null,
  }
  const req = (
    extra: Partial<AdminRequestVM> & Pick<AdminRequestVM, 'id' | 'kind'>,
  ): AdminRequestVM => ({
    status: 'open',
    raisedBy: by(sec),
    at: '2026-12-10T08:40:00Z',
    patient: mother,
    otherPatient: null,
    reason: '',
    rows: [],
    reply: '',
    history: [{ at: '2026-12-10T08:40:00Z', by: by(sec), event: 'raised' }],
    can: { decide: true },
    ...extra,
  })
  const items: AdminRequestVM[] = [
    req({
      id: 31,
      kind: 'delete',
      reason: fa ? 'بیمار دو بار حساب ساخته است.' : 'The patient made two accounts.',
    }),
    req({
      id: 32,
      kind: 'merge',
      otherPatient: son,
      reason: fa ? 'نام و شماره یکی است.' : 'The name and number are the same.',
    }),
    req({
      id: 33,
      kind: 'general',
      status: 'done',
      raisedBy: by(dr),
      patient: null,
      at: '2026-12-04T09:00:00Z',
      reason: fa
        ? 'ساعت کار بینایی‌سنج برای دوشنبه‌ها ثبت شود.'
        : 'Please set the optometrist’s Monday hours.',
      reply: fa ? 'ثبت شد.' : 'Done.',
      history: [
        { at: '2026-12-04T09:00:00Z', by: by(dr), event: 'raised' },
        { at: '2026-12-05T10:00:00Z', by: by(boss), event: 'done' },
      ],
      can: { decide: false },
    }),
  ]
  const form = (
    extra: Partial<StaffAdminRequestsVM['form']> = {},
  ): StaffAdminRequestsVM['form'] => ({
    token: '',
    values: {},
    errors: [],
    problem: null,
    ...extra,
  })
  const noFilter = { kind: '', status: '', raisedBy: '' }
  // (cr-8-T45, bug cr-8-sit11-mobile-2) A birth day, a mobile, an email and a long address in
  // Persian with a Latin word: the date keeps its order, the long values wrap in their cells.
  const changeLong = req({
    id: 43,
    kind: 'detail_change',
    raisedBy: patientBy,
    at: '2026-12-07T06:30:00Z',
    rows: [
      { field: 'birth', old: '1988-04-02', new: '1988-04-03' },
      // `tel` and `email` are sent although the shared type lists neither (FieldName, not
      // PortalFieldName): the backend casts them the same way (admin-records.ts).
      { field: 'tel' as PortalFieldName, old: '+989120000011', new: '+989120000077' },
      {
        field: 'email' as PortalFieldName,
        old: 'mother@example.com',
        new: 'a.very.long.second.address.for.the.same.person@example.com',
      },
      {
        field: 'address',
        old: fa ? 'تهران، خیابان نمونه، پلاک ۱۲' : '12 Sample Street, Tehran',
        new: fa
          ? 'تهران، خیابان نمونهٔ بسیار بلند شمالی، کوچهٔ دوم غربی، ساختمان Sample، پلاک ۴۰، واحد ۱۲'
          : '40 Second West Lane, Long Northern Sample Street, Sample Building, Unit 12, Tehran',
      },
    ],
  })
  const change = req({
    id: 41,
    kind: 'detail_change',
    raisedBy: patientBy,
    at: '2026-12-07T06:30:00Z',
    rows: [
      {
        field: 'address',
        old: fa ? 'تهران، خیابان نمونه، پلاک ۱۲' : '12 Sample Street, Tehran',
        new: fa
          ? 'تهران، خیابان نمونه، کوچهٔ دوم، پلاک ۴۰'
          : '40 Second Lane, Sample Street, Tehran',
      },
      { field: 'postal', old: '', new: '1234567890' },
      // (cr-11) The four names of CHANGEABLE_NAME_FIELDS.
      { field: 'first_en' as PortalFieldName, old: '', new: 'Sample' },
      { field: 'last_en' as PortalFieldName, old: 'Parrent', new: 'Parent' },
      { field: 'em_first' as PortalFieldName, old: '', new: fa ? 'زهرا' : 'Zahra' },
      { field: 'em_last' as PortalFieldName, old: '', new: fa ? 'نمونه' : 'Sample' },
      {
        field: 'province',
        old: config.portal.provinces[0]?.key ?? '',
        new: config.portal.provinces[1]?.key ?? '',
      },
    ],
  })
  const details = (
    first: string,
    last: string,
    extra: Partial<RecordDetailsVM> = {},
  ): RecordDetailsVM => ({
    first,
    last,
    father: '',
    nid: '',
    passport: '',
    nationality: '',
    birth: '1989-07-03',
    sex: 'female',
    tel: '+989120000000',
    landline: null,
    email: '',
    province: '',
    city: '',
    address: '',
    postal: '',
    emName: '',
    emRel: '',
    emTel: null,
    insurer: '',
    insuranceNo: '',
    supp: '',
    suppNo: '',
    lang: 'fa',
    source: null,
    refName: '',
    ...extra,
  })
  const row = (p: PersonRef, verified: boolean): PatientRowVM => ({
    ...p,
    verified,
    allergy: false,
    archived: false,
    birthYear: 1989,
    birth: '1989-07-03' as const,
    tel: '+989120000000',
    matched: [],
    possibleDuplicate: false,
    stage: 'none',
  })
  const mform = (extra: Partial<AdminMergeVM['form']> = {}): AdminMergeVM['form'] => ({
    token: '',
    values: {},
    errors: [],
    problem: null,
    ...extra,
  })
  const mergeBase: Omit<AdminMergeVM, 'step' | 'keep' | 'other' | 'form'> = {
    chrome: admin,
    differing: [],
    moves: { visits: 0, notes: 0, messages: 0, payments: 0, links: 0 },
  }
  /** (cr-11-T92, Q16) The records the look-ups of the choose step offer. */
  const found = (id: number, number: string, first: string, last: string): PatientSuggestionVM => ({
    id,
    number,
    first,
    last,
    birth: '1982-04-04',
    birthYear: 1982,
    telEnd: '0000',
    verified: id === mother.id,
    possibleDuplicate: id !== mother.id,
    archived: false,
  })
  const one = found(mother.id, mother.number, mother.first, mother.last)
  const two = found(son.id, son.number, mother.first, `${mother.last}${fa ? '‌فر' : 'far'}`)
  const nobody: PickVM<PatientSuggestionVM> = { q: '', chosen: null, results: null, more: false }
  const choosing = (
    pick: NonNullable<AdminMergeVM['pick']>,
    form: Partial<AdminMergeVM['form']> = {},
  ): AdminMergeVM => ({
    ...mergeBase,
    step: 'choose',
    keep: null,
    other: null,
    pick,
    form: mform(form),
  })
  const compare: AdminMergeVM = {
    ...mergeBase,
    step: 'compare',
    keep: { ...row(mother, true), details: details(mother.first, mother.last) },
    other: {
      ...row(son, false),
      details: details(mother.first, `${mother.last}${fa ? '‌فر' : 'far'}`, {
        landline: '+982122000000',
      }),
    },
    differing: ['last', 'landline'],
    moves: { visits: 1, notes: 0, messages: 2, payments: 0, links: 1 },
    form: mform({ values: { keep: String(mother.id), other: String(son.id) } }),
  }
  // (cr-8-T45, bug cr-8-sit11-functional-1) Both records hold a mobile and an email, and they
  // differ; with a long address and a birth date, so the table's wrapping and the Persian date
  // order (cr-8-sit11-mobile-2) show at 320 and 360 px.
  const longAddress = fa
    ? 'تهران، خیابان نمونهٔ بسیار بلند شمالی، کوچهٔ دوم غربی، ساختمان Sample، پلاک ۴۰، واحد ۱۲'
    : '40 Second West Lane, Long Northern Sample Street, Sample Building, Unit 12, Tehran'
  const compareContact: AdminMergeVM = {
    ...mergeBase,
    step: 'compare',
    keep: {
      ...row(mother, true),
      details: details(mother.first, mother.last, {
        tel: '+989120000011',
        email: 'mother@example.com',
        address: longAddress,
      }),
    },
    other: {
      ...row(son, false),
      details: details(mother.first, mother.last, {
        tel: '+989120000077',
        email: 'a.very.long.second.address.for.the.same.person@example.com',
        birth: '1989-04-03',
      }),
    },
    differing: ['birth', 'tel', 'email', 'address'] as PortalFieldName[],
    moves: { visits: 1, notes: 0, messages: 0, payments: 0, links: 0 },
    form: mform({ values: { keep: String(mother.id), other: String(son.id) } }),
  }
  /** (cr-11) The English spelling differs, and the emergency contact written in two names. */
  const compareNames: AdminMergeVM = {
    ...compare,
    keep: {
      ...row(mother, true),
      details: details(mother.first, mother.last, {
        firstEn: 'Sample',
        lastEn: 'Parent',
        emFirst: fa ? 'زهرا' : 'Zahra',
        emLast: fa ? 'نمونه' : 'Sample',
      }),
    },
    other: {
      ...row(son, false),
      details: details(mother.first, mother.last, { firstEn: 'Sampel', lastEn: 'Parrent' }),
    },
    differing: ['first_en', 'last_en', 'em_name'] as PortalFieldName[],
  }
  const auditRows: AdminAuditVM['rows'] = [
    {
      at: '2026-12-12T15:30:00Z',
      actor: boss,
      actingAdmin: null,
      action: 'patient_erase',
      patient: PATIENT_NUMBERS.son,
      targetLogin: null,
      fields: ['asked_by=phone'],
      reason: null,
    },
    {
      at: '2026-12-12T15:20:00Z',
      actor: sec,
      actingAdmin: null,
      action: 'suggest_limit',
      patient: null,
      targetLogin: null,
      fields: ['place=check_in'],
      reason: null,
    },
    {
      at: '2026-12-12T15:10:00Z',
      actor: dr,
      actingAdmin: boss,
      action: 'note_edit',
      patient: PATIENT_NUMBERS.mother,
      targetLogin: null,
      fields: ['text'],
      reason: null,
    },
    {
      at: '2026-12-12T15:06:00Z',
      actor: dr,
      actingAdmin: boss,
      action: 'act_start',
      patient: null,
      targetLogin: null,
      fields: ['reason'],
      reason: fa ? 'دکتر می‌گوید یادداشت ثبت نمی‌شود.' : 'The doctor says the note will not save.',
    },
    {
      at: '2026-12-12T12:55:00Z',
      actor: sec,
      actingAdmin: null,
      action: 'patient_edit',
      patient: PATIENT_NUMBERS.mother,
      targetLogin: null,
      fields: ['address', 'postal'],
      reason: null,
    },
    // (cr-9-T4, bug cr-8-sit11-mobile-6) decision and kind values are words, never the stored code
    {
      at: '2026-12-12T12:50:00Z',
      actor: boss,
      actingAdmin: null,
      action: 'admin_request_decide',
      patient: PATIENT_NUMBERS.mother,
      targetLogin: null,
      fields: ['declined'],
      reason: null,
    },
    {
      at: '2026-12-12T12:45:00Z',
      actor: boss,
      actingAdmin: null,
      action: 'admin_request_decide',
      patient: PATIENT_NUMBERS.mother,
      targetLogin: null,
      fields: ['done', 'address'],
      reason: null,
    },
    {
      at: '2026-12-12T12:40:00Z',
      actor: sec,
      actingAdmin: null,
      action: 'admin_request_raise',
      patient: PATIENT_NUMBERS.mother,
      targetLogin: null,
      fields: ['delete'],
      reason: null,
    },
    // (cr-11-sit4-functional-01, R103) the patient's information, not the record
    {
      at: '2026-12-12T12:38:00Z',
      actor: sec,
      actingAdmin: null,
      action: 'admin_request_raise',
      patient: PATIENT_NUMBERS.son,
      targetLogin: null,
      fields: ['delete', 'erase'],
      reason: null,
    },
    {
      at: '2026-12-12T12:32:00Z',
      actor: { id: 41, patient: true, name: `${mother.first} ${mother.last}` },
      actingAdmin: null,
      action: 'sign_in',
      patient: null,
      targetLogin: null,
      fields: [],
      reason: null,
    },
  ]
  const audit = (extra: Partial<AdminAuditVM> = {}): AdminAuditVM => ({
    chrome: admin,
    rows: auditRows,
    page: 1,
    pages: 3,
    filter: {},
    errors: [],
    ...extra,
  })
  const opt: StaffRef = {
    id: 3,
    name: fa ? 'بینایی‌سنج نمونه' : 'Sample Optometrist',
    role: 'doctor',
    title: 'optometrist',
  }
  const figures = (extra: Partial<AdminFiguresVM> = {}): AdminFiguresVM => ({
    chrome: admin,
    filter: {
      from_year: '2026',
      from_month: '11',
      from_day: '22',
      to_year: '2026',
      to_month: '12',
      to_day: '21',
      doctor: '',
    },
    errors: [],
    from: '2026-11-22',
    to: '2026-12-21',
    doctor: null,
    doctors: [dr, opt],
    byStatus: [
      { doctor: dr, booked: 74, seen: 62, noShow: 5, cancelled: 7 },
      { doctor: opt, booked: 31, seen: 28, noShow: 1, cancelled: 2 },
    ],
    newPatients: 18,
    paymentsByDay: [
      { date: '2026-12-19', total: 4_500_000, count: 10 },
      { date: '2026-12-21', total: 3_150_000, count: 7 },
    ],
    paymentsByMethod: {
      card_machine: 18_450_000,
      cash: 4_050_000,
      card_to_card: 2_250_000,
      other: 0,
    },
    free: 4,
    adjusted: 3,
    success: {
      seenSurgical: 23,
      seenRoutine: 39,
      reachedRecommended: 9,
      reachedBooked: 6,
      bookedBySource: [
        { source: 'doctor', referrer: fa ? 'دکتر نمونه' : 'Dr Sample', count: 2 },
        { source: 'doctor', referrer: '', count: 1 },
        { source: 'acquaintance', referrer: '', count: 2 },
        { source: 'none', referrer: '', count: 1 },
      ],
      followUpsDue: 20,
      followUpsBooked: 18,
      satisfaction: { good: 21, could_be_better: 4, poor: 1 },
      comments: [
        {
          at: '2026-12-15T14:00:00Z',
          doctor: dr,
          answer: 'could_be_better',
          comment: fa ? 'انتظار طولانی بود.' : 'The wait was long.',
        },
      ],
      minutesArrivedToExam: 14,
    },
    ...extra,
  })
  const reqErr: FieldError[] = [{ field: 'reply', code: 'required' }]
  return [
    {
      id: 'admin-requests',
      label: 'cr-8-T40 part 2, S62, DS-79: every request with filters and the admin’s decision',
      render: (r) =>
        r.staffPortal.adminRequests({ chrome: admin, items, filter: noFilter, form: form() }),
    },
    {
      id: 'admin-requests-refused',
      label: 'cr-8-T40 part 2, DS-79: “Not done” without a reply (422)',
      render: (r) =>
        r.staffPortal.adminRequests({
          chrome: admin,
          items,
          filter: noFilter,
          form: form({
            values: { request: '31', decision: 'declined', reply: '' },
            errors: reqErr,
          }),
        }),
    },
    {
      id: 'admin-requests-closed',
      label: 'cr-8-T40 part 2: a request already decided (409 closed)',
      render: (r) =>
        r.staffPortal.adminRequests({
          chrome: admin,
          items,
          filter: noFilter,
          form: form({ problem: 'closed' }),
        }),
    },
    {
      id: 'admin-requests-filtered-none',
      label: 'cr-8-T40 part 2, M5: the filter matches nothing',
      render: (r) =>
        r.staffPortal.adminRequests({
          chrome: admin,
          items: [],
          filter: { kind: 'merge', status: 'declined', raisedBy: '' },
          form: form(),
        }),
    },
    {
      id: 'own-requests',
      label:
        'cr-8-T40 part 2, S56, DS-79: an assistant’s own requests, status in words and the reply',
      render: (r) =>
        r.staffPortal.adminRequests({
          chrome: assistant,
          items: items.map((x) => ({ ...x, can: { decide: false } })),
          filter: noFilter,
          form: form(),
        }),
    },
    {
      id: 'own-requests-raise-refused',
      label:
        'cr-8-T43 (1.18.0): a merge asked with the record’s own number and no reason (422), the form open',
      render: (r) =>
        r.staffPortal.adminRequests({
          chrome: assistant,
          items: items.map((x) => ({ ...x, can: { decide: false } })),
          filter: noFilter,
          form: form({
            values: { kind: 'merge', patient: '42', other_patient: '10482', reason: '' },
            errors: [
              { field: 'other_patient', code: 'invalid' },
              { field: 'reason', code: 'required' },
            ],
          }),
          // (cr-9-T4, bug cr-8-audience-1-p2-2; 1.20.0) the record the form is about
          subject: subject42,
        }),
    },
    {
      id: 'own-requests-delete-refused',
      label:
        'cr-9-T4, bug cr-8-audience-1-p2-2 (1.20.0 subject): a delete asked with no reason (422), the form names the record',
      render: (r) =>
        r.staffPortal.adminRequests({
          chrome: assistant,
          items: items.map((x) => ({ ...x, can: { decide: false } })),
          filter: noFilter,
          form: form({
            values: { kind: 'delete', patient: '42', reason: '' },
            errors: [{ field: 'reason', code: 'required' }],
          }),
          subject: subject42,
        }),
    },
    {
      id: 'own-requests-erase-refused',
      label:
        'cr-11-sit4-functional-01 (422): deleting the patient’s information asked with no reason',
      render: (r) =>
        r.staffPortal.adminRequests({
          chrome: assistant,
          items: items.map((x) => ({ ...x, can: { decide: false } })),
          filter: noFilter,
          form: form({
            values: { kind: 'delete', erase: 'on', patient: '42', reason: '' },
            errors: [{ field: 'reason', code: 'required' }],
          }),
          subject: subject42,
        }),
    },
    {
      id: 'own-requests-doctor',
      label: 'cr-8-T43, BA-74: a doctor’s own requests, the general kind only',
      render: (r) =>
        r.staffPortal.adminRequests({
          chrome: portalStaffChromeOf(lang, 'drFerdousi')(),
          items: [],
          filter: noFilter,
          form: form(),
        }),
    },
    {
      id: 'own-requests-empty',
      label: 'cr-8-T40 part 2: no request yet',
      render: (r) =>
        r.staffPortal.adminRequests({
          chrome: assistant,
          items: [],
          filter: noFilter,
          form: form(),
        }),
    },
    {
      id: 'change-requests',
      label: 'cr-8-T40 part 2, S57, DS-78: a change of details, now and requested side by side',
      render: (r) =>
        r.staffPortal.changeRequests({
          chrome: assistant,
          items: [change],
          filter: { kind: 'detail_change', status: 'open', raisedBy: '' },
          form: form(),
        }),
    },
    {
      id: 'change-requests-long',
      label:
        'cr-8-T45 (bug cr-8-sit11-mobile-2): a birth date, mobile, email and a long address, wrapped',
      render: (r) =>
        r.staffPortal.changeRequests({
          chrome: assistant,
          items: [changeLong],
          filter: { kind: 'detail_change', status: 'open', raisedBy: '' },
          form: form(),
        }),
    },
    {
      id: 'change-requests-refused',
      label: 'cr-8-T40 part 2, DS-78: declined without a reason (422)',
      render: (r) =>
        r.staffPortal.changeRequests({
          chrome: assistant,
          items: [change],
          filter: { kind: 'detail_change', status: 'open', raisedBy: '' },
          form: form({
            values: { request: '41', decision: 'declined', reply: '' },
            errors: reqErr,
          }),
        }),
    },
    {
      id: 'change-requests-stale',
      label: 'cr-8-T40 part 2: the record changed since the request (409 stale)',
      render: (r) =>
        r.staffPortal.changeRequests({
          chrome: assistant,
          items: [change],
          filter: { kind: 'detail_change', status: 'open', raisedBy: '' },
          form: form({ problem: 'stale' }),
        }),
    },
    {
      id: 'change-requests-empty',
      label: 'cr-8-T40 part 2: no change of details waiting',
      render: (r) =>
        r.staffPortal.changeRequests({
          chrome: assistant,
          items: [],
          filter: { kind: 'detail_change', status: 'open', raisedBy: '' },
          form: form(),
        }),
    },
    // (cr-11-T54, DS-112, BA-105) the calendar question of a doctor's account, unanswered; the names
    // refused, with the calendar's number of bookings not sent; an assistant is asked nothing
    ...(
      [
        ['admin-new-user-calendar', 'cr-11-T54, DS-112: a doctor, the calendar not chosen (422)'],
        ['admin-new-user-names', 'cr-11-T54, Q1: the names refused (422); no number of bookings'],
        ['admin-new-user-assistant', 'cr-11-T54, BA-105: an assistant has no calendar question'],
      ] as const
    ).map(([id, label]): PortalStaffState => {
      const names = id === 'admin-new-user-names'
      return {
        id,
        label,
        render: (r) =>
          r.admin.newUser({
            chrome: admin,
            calendarsWithoutLogin: [
              names ? dr : { ...dr, upcoming: 1 },
              ...(names ? [] : [{ ...optometrist, upcoming: 4 }]),
            ],
            form: {
              token: 'sample-form-token',
              values: {
                first_fa: names ? '' : 'نمونه',
                last_fa: names ? 'Sample' : 'بینایی‌سنج',
                first_en: 'Sample',
                last_en: names ? '' : 'Optometrist',
                role: id === 'admin-new-user-assistant' ? 'assistant' : 'doctor',
                title: names ? '' : 'optometrist',
                email: id === 'admin-new-user-assistant' ? 'sample' : 'optometrist2@example.com',
                doctor: names ? 'new' : '',
              },
              errors: names
                ? [
                    { field: 'first_fa', code: 'required' },
                    { field: 'last_fa', code: 'chars' },
                    { field: 'last_en', code: 'required' },
                  ]
                : id === 'admin-new-user-assistant'
                  ? [{ field: 'email', code: 'invalid' }]
                  : [{ field: 'doctor', code: 'required' }],
              problem: null,
            },
          }),
      }
    }),
    {
      id: 'admin-merge',
      label: 'cr-8-T40 part 2, R63: choose the two records',
      render: (r) =>
        r.admin.merge({ ...mergeBase, step: 'choose', keep: null, other: null, form: mform() }),
    },
    {
      id: 'admin-merge-choose-refused',
      label:
        'cr-9-T4, bugs cr-8-accessibility-p1-3, cr-8-sit11-accessibility-2 (1.20.0 422): one number empty, one unknown, kept',
      render: (r) =>
        r.admin.merge({
          ...mergeBase,
          step: 'choose',
          keep: null,
          other: null,
          form: mform({
            values: { keep: '', other: '9999999' },
            errors: [
              { field: 'keep', code: 'required' },
              { field: 'other', code: 'invalid' },
            ],
          }),
        }),
    },
    {
      id: 'admin-merge-same',
      label: 'cr-8-T40 part 2: both numbers are one record (409 same)',
      render: (r) =>
        r.admin.merge({
          ...mergeBase,
          step: 'choose',
          keep: null,
          other: null,
          form: mform({
            values: { keep: PATIENT_NUMBERS.mother, other: PATIENT_NUMBERS.mother },
            problem: 'same',
          }),
          pick: { keep: { ...nobody, chosen: one }, other: { ...nobody, chosen: one } },
        }),
    },
    {
      id: 'admin-merge-pick',
      label: 'cr-11-T92, DS-145: the first record chosen, the second searched; it is not offered',
      render: (r) =>
        r.admin.merge(
          choosing({
            keep: { ...nobody, chosen: one },
            other: { ...nobody, q: mother.first, results: [two] },
          }),
        ),
    },
    {
      id: 'admin-merge-pick-unchosen',
      label: 'cr-11-T92, Q16: compared with a name typed and nobody chosen (422 choose, required)',
      render: (r) =>
        r.admin.merge(
          choosing(
            { keep: { ...nobody, q: mother.first, results: [one, two] }, other: nobody },
            {
              errors: [
                { field: 'keep', code: 'choose' },
                { field: 'other', code: 'required' },
              ],
            },
          ),
        ),
    },
    {
      id: 'admin-merge-pick-none',
      label: 'cr-11-T92: nobody found in the second field',
      render: (r) =>
        r.admin.merge(
          choosing({
            keep: { ...nobody, chosen: one },
            other: { ...nobody, q: fa ? 'رضایی' : 'rezaei', results: [] },
          }),
        ),
    },
    {
      id: 'admin-merge-pick-limited',
      label: 'cr-11-T92, Q17: too many searches (429); what was typed stays',
      render: (r) =>
        r.admin.merge(
          choosing(
            { keep: { ...nobody, chosen: one }, other: { ...nobody, q: mother.first } },
            { problem: 'search_limited' },
          ),
        ),
    },
    {
      id: 'admin-merge-compare-names',
      label: 'cr-11: two records whose English names differ',
      render: (r) => r.admin.merge(compareNames),
    },
    {
      id: 'admin-merge-compare',
      label: 'cr-8-T40 part 2, BA-55: side by side, the counts that move and “cannot be undone”',
      render: (r) => r.admin.merge(compare),
    },
    {
      id: 'admin-merge-contact',
      label:
        'cr-8-T45 (bug cr-8-sit11-functional-1): both records differ in mobile and email; a long address wraps',
      render: (r) => r.admin.merge(compareContact),
    },
    {
      id: 'admin-merge-refused',
      label: 'cr-8-T40 part 2, BA-55: confirmed without the tick (422 sure)',
      render: (r) =>
        r.admin.merge({
          ...compare,
          form: mform({
            values: {
              keep: String(mother.id),
              other: String(son.id),
              pick_last: 'other',
            } as FormValues,
            errors: [{ field: 'sure', code: 'required' }],
          }),
        }),
    },
    {
      id: 'admin-audit',
      label: 'cr-8-T40 part 2, R88: the history, acting lines with both names, a pager',
      render: (r) => r.admin.audit(audit()),
    },
    {
      id: 'admin-audit-refused',
      label: 'cr-8-T40 part 2 (1.13.0): a filter with a wrong date and an unknown user',
      render: (r) =>
        r.admin.audit(
          audit({
            rows: [],
            pages: 1,
            filter: {
              login: 'nobody@example.com',
              from_year: '1405',
              from_month: '13',
              from_day: '1',
            },
            errors: [
              { field: 'login', code: 'invalid' },
              { field: 'from', code: 'invalid' },
            ],
          }),
        ),
    },
    {
      id: 'admin-audit-empty',
      label: 'cr-8-T40 part 2, M5: nothing in the history matches',
      render: (r) => r.admin.audit(audit({ rows: [], pages: 1 })),
    },
    {
      id: 'admin-figures',
      label: 'cr-8-T40 part 2, DS-81, R85, R97: every figure as a table with a caption',
      render: (r) => r.admin.figures(figures()),
    },
    {
      id: 'admin-figures-refused',
      label:
        'cr-8-T40 part 2 (1.17.0, figures-form): “to” before “from”: the form refilled, the error beside it',
      render: (r) =>
        r.admin.figures(
          figures({
            filter: {
              from_year: '2026',
              from_month: '12',
              from_day: '21',
              to_year: '2026',
              to_month: '11',
              to_day: '22',
              doctor: '1',
            },
            errors: [{ field: 'to', code: 'invalid' }],
          }),
        ),
    },
    {
      id: 'admin-figures-empty',
      label: 'cr-8-T40 part 2, M5: no visit in the period',
      render: (r) =>
        r.admin.figures(
          figures({
            byStatus: [],
            newPatients: 0,
            paymentsByDay: [],
            paymentsByMethod: { card_machine: 0, cash: 0, card_to_card: 0, other: 0 },
            free: 0,
            adjusted: 0,
          }),
        ),
    },
    ...eraseStates(config, lang),
  ]
}
