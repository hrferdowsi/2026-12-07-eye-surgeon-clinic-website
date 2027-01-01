// (cr-11-T55) Gallery states of the page that deletes a patient's information (DS-111, R103), of
// the erase request on the admin's list, and of the locked records. Test data only (example.com).
import {
  fromSlotValue,
  type AdminEraseVM,
  type AdminRequestVM,
  type AdminSealedRecordVM,
  type AdminSealedVM,
  type AuthorVM,
  type CoreLang,
  type PatientRowVM,
  type PortalFieldName,
  type Reason,
  type SiteConfig,
  type StaffAdminRequestsVM,
  type StaffRef,
  type VisitWithMoneyVM,
} from '@clinic/shared/core'
import { PATIENT_NUMBERS, PORTAL_NAMES } from '@clinic/shared/fixtures'
import { portalStaffChromeOf, type PortalStaffState } from './staff.js'

const at = (date: string, hhmm: string) => {
  const i = fromSlotValue(`${date}T${hhmm}`)
  if (i === null) throw new Error(`fixture: bad time ${date} ${hhmm}`)
  return i
}

export function eraseStates(config: SiteConfig, lang: CoreLang): PortalStaffState[] {
  const fa = lang === 'fa'
  const chrome = portalStaffChromeOf(lang, 'admin')()
  const dr: StaffRef = { id: 1, name: config.doctor.name[lang], role: 'doctor', title: 'doctor' }
  const sec: StaffRef = {
    id: 5,
    name: fa ? 'منشی نمونه' : 'Sample Assistant',
    role: 'assistant',
    title: null,
  }
  const by = (login: AuthorVM['login']): AuthorVM => ({ login, actingAdmin: null })
  const mother = { id: 11, number: PATIENT_NUMBERS.mother, ...PORTAL_NAMES.mother }
  const son = { id: 12, number: PATIENT_NUMBERS.son, ...PORTAL_NAMES.son }
  const patientBy = by({ id: 41, patient: true, name: `${mother.first} ${mother.last}` })
  const patient: PatientRowVM = {
    ...mother,
    birthYear: 1968,
    birth: '1968-05-14',
    tel: '+989120000011',
    matched: [],
    verified: true,
    possibleDuplicate: false,
    archived: false,
    stage: 'operated',
    allergy: false,
  }
  const request = (
    id: number,
    raisedBy: AuthorVM,
    reason: string,
    extra: Partial<AdminRequestVM> = {},
  ): AdminRequestVM => ({
    id,
    kind: 'delete',
    status: 'open',
    raisedBy,
    at: '2026-12-10T08:40:00Z',
    patient: mother,
    otherPatient: null,
    reason,
    rows: [],
    reply: '',
    history: [{ at: '2026-12-10T08:40:00Z', by: raisedBy, event: 'raised' }],
    can: { decide: true },
    erase: true,
    ...extra,
  })
  const asks = request(
    51,
    patientBy,
    fa ? 'لطفاً اطلاعاتم را پاک کنید.' : 'Please delete my information.',
  )
  const phoned = request(
    52,
    by(sec),
    fa ? 'بیمار تلفنی خواست.' : 'The patient asked for it by phone.',
    { at: '2026-12-09T07:15:00Z' },
  )
  const contact = ['tel', 'email', 'province', 'city', 'address', 'postal']
  const numbers = ['nid', 'insurer', 'insurance_no', 'supp', 'supp_no']
  const rest = ['em_first', 'em_last', 'em_rel', 'em_tel', 'ref_name', 'lang']
  const fields = (...names: string[]) => names as PortalFieldName[]
  const nothing = { visits: 0, notes: 0, messages: 0, payments: 0, pathway: 0, followUps: 0 }
  const erase = (extra: Partial<AdminEraseVM> = {}): AdminEraseVM => ({
    chrome,
    patient,
    scope: 'sealed',
    goes: {
      fields: fields(...contact, ...numbers, ...rest),
      upcoming: [
        {
          bookingId: 71,
          startsAt: at('2026-12-12', '16:30'),
          name: { first: mother.first, last: mother.last, firstEn: '', lastEn: '' },
          doctor: dr,
        },
      ],
      requests: 1,
      logins: [
        {
          signIn: PATIENT_NUMBERS.mother,
          deleted: false,
          own: true,
          opens: [{ ...son, relationship: 'mother' }],
        },
      ],
    },
    stays: { visits: 3, notes: 2, messages: 4, payments: 2, pathway: 1, followUps: 2 },
    also: [],
    request: asks,
    shown: 'sample-shown-1',
    form: { token: '', values: {}, errors: [], problem: null },
    ...extra,
  })
  const also: AdminEraseVM['also'] = [
    {
      value: 'booking:81',
      name: { first: mother.first, last: mother.last, firstEn: '', lastEn: '' },
      at: at('2026-10-04', '16:00'),
      kind: 'booking',
    },
    {
      value: 'request:12',
      name: { first: mother.first, last: mother.last, firstEn: '', lastEn: '' },
      at: at('2026-09-20', '10:12'),
      kind: 'request',
    },
  ]
  const requests = (items: AdminRequestVM[], kind = ''): StaffAdminRequestsVM => ({
    chrome,
    items,
    filter: { kind, status: '', raisedBy: '' },
    form: { token: '', values: {}, errors: [], problem: null },
  })
  const sealedRows: AdminSealedVM['rows'] = [
    { ...mother, sealedAt: '2026-12-11T09:00:00Z' },
    { ...son, sealedAt: '2026-11-02T09:00:00Z' },
  ]
  const visit = (
    date: string,
    status: 'seen' | 'no_show',
    extra: Partial<VisitWithMoneyVM> = {},
    reason: Reason = 'strabismus',
  ): VisitWithMoneyVM => ({
    booking: {
      id: Number(date.replace(/-/g, '').slice(4)),
      reference: `4829${date.slice(5, 7)}${date.slice(8)}`,
      startsAt: at(date, '16:30'),
      endsAt: at(date, '16:45'),
      status: 'booked',
      confirmed: true,
      cancelledBy: null,
      name: `${mother.first} ${mother.last}`,
      phone: '+989120000011',
      abroad: false,
      child: false,
      age: null,
      reason,
      note: '',
      lang,
      source: 'staff',
      heardFrom: null,
      doctor: dr,
      patient,
      visitStatus: status,
      arrivedAt: null,
      patientNumberHint: null,
      surgeryHint: null,
      referralName: '',
      payment: null,
      fee: null,
      bookedBy: 'staff',
    },
    payment: null,
    fee: null,
    can: { payment: false, fee: false, state: false },
    ...extra,
  })
  const none = { edit: false, withdraw: false, share: false, versions: false }
  const record = (extra: Partial<AdminSealedRecordVM> = {}): AdminSealedRecordVM => ({
    chrome,
    person: mother,
    father: fa ? 'حسن' : 'Hassan',
    birth: '1968-05-14',
    sex: 'female',
    sealedAt: '2026-12-11T09:00:00Z',
    visits: [
      visit('2026-11-28', 'seen', {
        payment: {
          state: 'paid',
          amount: 450_000,
          method: 'card_machine',
          receipt: '881204',
          note: '',
          at: at('2026-11-28', '17:40'),
          by: by(sec),
          corrected: false,
        },
      }),
      visit('2026-10-04', 'no_show', {}, 'eyelids'),
      visit('2026-08-15', 'seen', {}, 'other'),
    ],
    notes: [
      {
        id: 91,
        at: at('2026-11-28', '17:20'),
        author: by(dr),
        heading: config.portal.note_headings[0]?.key ?? '',
        text: fa ? 'افتادگی پلک راست؛ جراحی پیشنهاد شد.' : 'Right eyelid droops; surgery advised.',
        edited: true,
        withdrawn: false,
        shared: false,
        can: none,
      },
      {
        id: 90,
        at: at('2026-10-04', '16:40'),
        author: by(sec),
        heading: '',
        text: fa ? 'تلفن پاسخ نداد.' : 'No answer on the phone.',
        edited: false,
        withdrawn: true,
        shared: false,
        can: none,
      },
    ],
    messages: [
      {
        id: 301,
        at: at('2026-11-20', '09:12'),
        author: patientBy,
        fromPatient: true,
        mine: false,
        isQuestion: true,
        answered: true,
        text: fa ? 'پیش از عمل ناشتا باشم؟' : 'Should I fast before the operation?',
        edited: false,
        withdrawn: false,
      },
      {
        id: 302,
        at: at('2026-11-20', '11:02'),
        author: by(sec),
        fromPatient: false,
        mine: false,
        isQuestion: false,
        answered: false,
        text: fa ? 'بله، از شب پیش.' : 'Yes, from the night before.',
        edited: false,
        withdrawn: false,
      },
    ],
    staffMessages: [
      {
        id: 401,
        threadId: 401,
        at: at('2026-11-21', '10:05'),
        author: by(sec),
        to: dr,
        patient: mother,
        text: fa ? 'بیمارستان ساعت ۷ را تأیید کرد.' : 'The hospital confirmed 7 o’clock.',
        edited: false,
        withdrawn: false,
        unread: false,
        can: { edit: false, withdraw: false, versions: false },
      },
    ],
    pathway: [
      {
        stage: 'operated',
        at: at('2026-12-02', '12:00'),
        by: by(dr),
        surgeryDate: '2026-12-02',
        place: config.portal.hospitals[0]?.key ?? null,
        procedure: fa ? 'جراحی افتادگی پلک راست' : 'Right eyelid drooping surgery',
      },
      {
        stage: 'recommended',
        at: at('2026-11-28', '17:20'),
        by: by(dr),
        surgeryDate: null,
        place: null,
        procedure: '',
      },
    ],
    followUps: [
      { dueOn: '2026-12-09', kind: 'post_op', note: '', cleared: true },
      {
        dueOn: '2027-03-15',
        kind: 'requested',
        note: fa ? 'معاینهٔ میدان بینایی؛ تنها نیاید.' : 'Visual field test; not to come alone.',
        cleared: false,
      },
    ],
    mayDelete: false,
    form: { token: '', values: {}, errors: [], problem: null },
    ...extra,
  })
  return [
    {
      id: 'admin-requests-erase',
      label:
        'cr-11-T55, R103: the patient’s request and the office’s: no “done”, the way to the page',
      render: (r) => r.staffPortal.adminRequests(requests([asks, phoned])),
    },
    {
      id: 'admin-requests-filter-erase',
      label:
        'cr-11-sit6-functional-2-01: the requests, only those to delete a patient’s information',
      render: (r) => r.staffPortal.adminRequests(requests([asks, phoned], 'erase')),
    },
    {
      id: 'admin-erase',
      label: 'cr-11-T55, DS-111, B-7: the medical part is locked; the login keeps another record',
      render: (r) => r.admin.erase(erase()),
    },
    {
      id: 'admin-erase-all',
      label: 'cr-11-T55, R103: no medical content, nobody asked on the site; the login goes too',
      render: (r) =>
        r.admin.erase(
          erase({
            scope: 'all',
            goes: {
              fields: fields('first', 'last', 'birth', 'sex', 'tel', 'lang'),
              upcoming: [],
              requests: 0,
              logins: [{ signIn: 'mother@example.com', deleted: true }],
            },
            stays: nothing,
            request: null,
          }),
        ),
    },
    {
      id: 'admin-erase-logins',
      label:
        'cr-11-T55, B-7: two logins, one of them with this record alone; two visits; rows to tick',
      render: (r) =>
        r.admin.erase(
          erase({
            goes: {
              ...erase().goes,
              upcoming: [
                ...erase().goes.upcoming,
                {
                  bookingId: 72,
                  startsAt: at('2026-12-26', '17:00'),
                  name: { first: mother.first, last: mother.last, firstEn: '', lastEn: '' },
                  doctor: dr,
                },
              ],
              requests: 2,
              logins: [
                { signIn: 'mother@example.com', deleted: true },
                { signIn: PATIENT_NUMBERS.son, deleted: false },
              ],
            },
            stays: { ...nothing, visits: 1 },
            also,
            request: phoned,
          }),
        ),
    },
    {
      id: 'admin-erase-refused',
      label: 'cr-11-T55 (422): the way, the tick and another record’s number; the ticked rows stay',
      render: (r) =>
        r.admin.erase(
          erase({
            also,
            request: null,
            form: {
              token: '',
              values: { asked_by: '', checked: '', patient_no: '1234567', also: ['request:12'] },
              errors: [
                { field: 'asked_by', code: 'required' },
                { field: 'checked', code: 'required' },
                { field: 'patient_no', code: 'invalid' },
              ],
              problem: null,
            },
          }),
        ),
    },
    {
      id: 'admin-erase-medical',
      label:
        'cr-11-sit4-functional-04: medical records may be deleted: the visits, notes and messages go too',
      render: (r) =>
        r.admin.erase(
          erase({
            scope: 'all',
            goes: {
              ...erase().goes,
              fields: fields('first', 'last', 'father', 'birth', 'sex', ...contact, ...numbers),
              logins: [
                {
                  signIn: PATIENT_NUMBERS.mother,
                  deleted: false,
                  opens: [
                    { ...mother, id: 13, number: '1048218', relationship: 'self' },
                    { ...son, relationship: 'mother' },
                  ],
                },
              ],
            },
          }),
        ),
    },
    {
      id: 'admin-erase-rows',
      label:
        'cr-11-T171: nothing medical, but a visit the patient did not come to: it stays, naming nobody',
      render: (r) =>
        r.admin.erase(
          erase({
            scope: 'all',
            goes: { ...erase().goes, upcoming: [], logins: [] },
            stays: { ...nothing, visits: 1 },
          }),
        ),
    },
    {
      id: 'admin-erase-checkup',
      label: 'cr-11-sit6-functional-01: a check-up alone makes a record medical: it is locked',
      render: (r) =>
        r.admin.erase(
          erase({ stays: { ...nothing, followUps: 1 }, goes: { ...erase().goes, logins: [] } }),
        ),
    },
    {
      id: 'admin-erase-changed',
      label:
        'cr-11-sit4-pen-04 (409 changed): the record changed since the page was opened; nothing went',
      render: (r) =>
        r.admin.erase(
          erase({
            shown: 'sample-shown-2',
            form: {
              token: '',
              // the page never ticks it again by itself, whatever is sent back
              values: { asked_by: 'phone', checked: 'yes', patient_no: PATIENT_NUMBERS.mother },
              errors: [],
              problem: 'changed',
            },
          }),
        ),
    },
    {
      id: 'admin-erase-already',
      label: 'cr-11-T55 (409 already): the information was deleted meanwhile',
      render: (r) =>
        r.admin.erase(
          erase({
            patient: { ...patient, first: '', last: '', tel: null, birth: null, birthYear: null },
            scope: 'all',
            goes: { fields: [], upcoming: [], requests: 0, logins: [] },
            stays: nothing,
            request: null,
            form: { token: '', values: {}, errors: [], problem: 'already' },
          }),
        ),
    },
    {
      id: 'admin-sealed',
      label: 'cr-11-T55, R103: the locked records, the second of three pages',
      render: (r) => r.admin.sealed({ chrome, rows: sealedRows, page: 2, pages: 3 }),
    },
    {
      id: 'admin-sealed-empty',
      label: 'cr-11-T55, M5: no locked record',
      render: (r) => r.admin.sealed({ chrome, rows: [], page: 1, pages: 1 }),
    },
    {
      id: 'admin-sealed-record',
      label: 'cr-11-T55, R103, BA-104: a locked record, read only',
      render: (r) => r.admin.sealedRecord(record()),
    },
    {
      id: 'admin-sealed-record-refused',
      label: 'cr-11-T55 (422): the office may delete medical records; nothing ticked, no number',
      render: (r) =>
        r.admin.sealedRecord(
          record({
            father: '',
            birth: null,
            sex: '',
            visits: [],
            notes: [],
            messages: [],
            staffMessages: [],
            pathway: [],
            followUps: [],
            mayDelete: true,
            form: {
              token: '',
              values: { sure: '', patient_no: '' },
              errors: [
                { field: 'sure', code: 'required' },
                { field: 'patient_no', code: 'required' },
              ],
              problem: null,
            },
          }),
        ),
    },
  ]
}
