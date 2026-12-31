// (cr-11-T55; DS-111 as amended by B-7, R103, BA-104, MK-66) The words of the page that deletes a
// patient's information, and of the locked records. The headings, the tick, the field, the
// buttons and "This cannot be undone." are content/messages.md word for word; the rest is
// design/mockups/admin.fa.html#delete, and in English and on the locked records' pages a proposal
// for marketing (build/cr-11/cycle-9-frontend-developer-3.md).
import type { CoreLang } from '@clinic/shared/core'
import type { CardRel } from './patient.js'

type Codes = Partial<Record<'required' | 'invalid', string>>
export type StayKey = 'visits' | 'notes' | 'messages' | 'pathway' | 'payments'

export interface EraseDict {
  title: string
  heading: (name: string) => string
  back: string
  byPatient: (date: string) => string
  byStaff: (name: string, date: string) => string
  /** The words of the request, in the page's own quotation marks. */
  quoted: (words: string) => string
  has: (counts: string) => string
  medicalStays: string
  whole: string
  gone: string
  locked: string
  stays: string
  /** What the deletion clears, in the words of the list; fields of one thing share its word. */
  fields: Record<string, string>
  upcoming: (count: string, times: string, many: boolean) => string
  /** A login that keeps another record loses only its link. */
  link: { before: string; after: string }
  login: { before: string; after: string }
  requests: (count: string, many: boolean) => string
  identity: string
  counts: Record<StayKey, (count: string, many: boolean) => string>
  loginStays: string
  loginOther: string
  /** (cr-11-sit4-functional-05) The records a kept login still opens, by name, between the two. */
  opens: Record<'one' | 'more', { before: string; after: string }>
  /** Whose such a record is, seen from the account holder. */
  rels: Record<CardRel, string>
  /** (cr-11-sit4-pen-04) 409: what would go or stay is no longer what the page showed. */
  changed: string
  always: string
  also: string
  alsoHint: string
  alsoKinds: Record<'booking' | 'request', (name: string, at: string) => string>
  asked: string
  askedBy: Record<'portal' | 'phone' | 'desk', string>
  checked: string
  number: string
  undo: string
  tell: string
  tellGone: string
  confirm: string
  cancel: string
  already: (number: string) => string
  errors: Partial<Record<string, Codes>>
  sealed: {
    title: string
    intro: string
    none: string
    on: (date: string) => string
    pager: string
    prev: string
    next: string
    page: (n: string, of: string) => string
    back: string
    heading: string
    readOnly: string
    father: string
    birth: string
    sex: string
    number: string
    notes: string
    noNotes: string
    messages: string
    noMessages: string
    staff: string
    noStaff: string
    pathway: string
    noPathway: string
    erase: string
    eraseText: string
    sure: string
  }
}

const fa: EraseDict = {
  title: 'پاک کردن اطلاعات بیمار',
  heading: (name) => `پاک کردن اطلاعات ${name}؟`,
  back: 'درخواست‌ها',
  byPatient: (date) => `درخواست از صفحهٔ بیمار، ${date}:`,
  byStaff: (name, date) => `درخواست ${name}، ${date}:`,
  quoted: (words) => `«${words}»`,
  has: (counts) => `این پرونده ${counts} دارد.`,
  medicalStays: 'بخش پزشکی آن پاک نمی‌شود؛ قفل می‌شود و فقط مدیر آن را باز می‌کند.',
  whole: 'همهٔ این پرونده پاک می‌شود.',
  gone: 'پاک می‌شود',
  locked: 'قفل می‌شود و فقط مدیر آن را باز می‌کند',
  stays: 'می‌ماند',
  fields: {
    first: 'نام',
    last: 'نام',
    first_en: 'نام',
    last_en: 'نام',
    father: 'نام پدر',
    birth: 'تاریخ تولد',
    sex: 'جنسیت',
    tel: 'شمارهٔ موبایل',
    landline: 'تلفن ثابت',
    email: 'ایمیل',
    province: 'نشانی',
    city: 'نشانی',
    address: 'نشانی',
    postal: 'کد پستی',
    nid: 'کد ملی',
    passport: 'شمارهٔ گذرنامه',
    nationality: 'ملیت',
    insurer: 'بیمهٔ پایه',
    insurance_no: 'بیمهٔ پایه',
    supp: 'بیمهٔ تکمیلی',
    supp_no: 'بیمهٔ تکمیلی',
    em_first: 'تماس ضروری',
    em_last: 'تماس ضروری',
    em_name: 'تماس ضروری',
    em_rel: 'تماس ضروری',
    em_tel: 'تماس ضروری',
    ref_name: 'معرف',
    lang: 'زبان',
  },
  upcoming: (count, times, many) =>
    `${count} نوبت پیش رو (${times}): لغو ${many ? 'می‌شوند' : 'می‌شود'}`,
  link: { before: 'پیوند حساب ورود', after: 'به این پرونده، و نشست‌های باز آن' },
  login: { before: 'حساب ورود', after: 'و نشست‌های آن' },
  requests: (count) => `${count} درخواست باز`,
  identity: 'نام، نام پدر، تاریخ تولد، جنسیت، شمارهٔ پرونده',
  counts: {
    visits: (n) => `${n} ویزیت گذشته`,
    notes: (n) => `${n} یادداشت`,
    messages: (n) => `${n} پیام`,
    pathway: () => 'مسیر جراحی',
    payments: (n) => `${n} پرداخت`,
  },
  loginStays: 'حساب ورود',
  loginOther: 'پروندهٔ دیگری هم به آن وصل است؛ از این پس دیگر این پرونده را باز نمی‌کند.',
  opens: {
    one: { before: 'پروندهٔ', after: 'به آن وصل است؛ از این پس فقط آن پرونده را باز می‌کند.' },
    more: {
      before: 'پرونده‌های',
      after: 'به آن وصل‌اند؛ از این پس فقط آن پرونده‌ها را باز می‌کند.',
    },
  },
  rels: {
    self: 'خودش',
    child: 'فرزند',
    spouse: 'همسر',
    parent: 'پدر یا مادر',
    other: 'عضو دیگر خانواده',
  },
  changed:
    'پس از باز شدن این صفحه چیزی در این پرونده تغییر کرد؛ هنوز چیزی پاک نشده است. فهرست‌های زیر وضع کنونی را نشان می‌دهند. آن‌ها را بخوانید، علامت بررسی هویت را دوباره بزنید و دوباره بفرستید.',
  always:
    'همیشه می‌ماند: یک خط سابقه با تاریخ، مدیر، راه درخواست و شمارهٔ پرونده، بدون نام؛ جمع‌های آمار. نسخه‌های پشتیبان تا ۳۰ روز.',
  also: 'با همین تلفن یا ایمیل، بدون پرونده',
  alsoHint: 'آن‌هایی را که برای همین بیمار است انتخاب کنید تا اطلاعات آن‌ها هم پاک شود.',
  alsoKinds: {
    booking: (name, at) => `نوبت ${name}، ${at}`,
    request: (name, at) => `درخواست تماس ${name}، ${at}`,
  },
  asked: 'بیمار چطور درخواست داد؟',
  askedBy: { portal: 'از صفحهٔ بیمار', phone: 'تلفنی', desk: 'حضوری' },
  checked: 'هویت درخواست‌کننده را بررسی کرده‌ام.',
  number: 'برای تأیید، شمارهٔ پرونده را بنویسید.',
  undo: 'این کار برگشت ندارد.',
  tell: 'به بیمار تلفنی خبر دهید.',
  tellGone: 'پس از آن، ورود با این حساب مثل حسابی ناشناخته پاسخ می‌گیرد؛ به بیمار تلفنی خبر دهید.',
  confirm: 'پاک کردن برای همیشه',
  cancel: 'انصراف',
  already: (number) => `اطلاعات پروندهٔ ${number} پیش‌تر پاک شده است. کاری نمانده است.`,
  errors: {
    asked_by: { required: 'انتخاب کنید بیمار چطور درخواست داد.' },
    checked: { required: 'هویت درخواست‌کننده را بررسی کنید و این را علامت بزنید.' },
    patient_no: {
      required: 'شمارهٔ پرونده را بنویسید.',
      invalid: 'این شمارهٔ این پرونده نیست. شماره را دوباره ببینید.',
    },
    request: {
      invalid:
        'درخواستی که این کار برای آن بود پیش‌تر پاسخ گرفته است. اگر پاک کردن هنوز لازم است، دوباره بفرستید.',
    },
    sure: { required: 'برای پاک کردن، تأیید کنید که مطمئن هستید.' },
  },
  sealed: {
    title: 'پرونده‌های قفل‌شده',
    intro:
      'اطلاعات این بیماران پاک شده و فقط بخش پزشکی مانده است. این پرونده‌ها در جست‌وجو نیستند و فقط مدیر آن‌ها را باز می‌کند.',
    none: 'پروندهٔ قفل‌شده‌ای نیست.',
    on: (date) => `قفل شده در ${date}`,
    pager: 'صفحه‌های پرونده‌های قفل‌شده',
    prev: 'صفحهٔ قبل',
    next: 'صفحهٔ بعد',
    page: (n, of) => `صفحهٔ ${n} از ${of}`,
    back: 'پرونده‌های قفل‌شده',
    heading: 'پروندهٔ قفل‌شده',
    readOnly: 'فقط برای خواندن. هر بار باز کردن این پرونده در سابقه ثبت می‌شود.',
    father: 'نام پدر',
    birth: 'تاریخ تولد',
    sex: 'جنسیت',
    number: 'شمارهٔ پرونده',
    notes: 'یادداشت‌ها',
    noNotes: 'یادداشتی نیست.',
    messages: 'پیام‌های بیمار و مطب',
    noMessages: 'پیامی نیست.',
    staff: 'پیام‌های همکاران دربارهٔ این بیمار',
    noStaff: 'پیامی نیست.',
    pathway: 'مسیر جراحی',
    noPathway: 'در مسیر جراحی نبوده است.',
    erase: 'پاک کردن بخش پزشکی',
    eraseText: 'ویزیت‌ها، یادداشت‌ها، پیام‌ها و پرداخت‌های این پرونده هم پاک می‌شود.',
    sure: 'مطمئنم.',
  },
}

const en: EraseDict = {
  title: 'Delete a patient’s information',
  heading: (name) => `Delete the information of ${name}?`,
  back: 'Requests',
  byPatient: (date) => `Asked from the patient’s page, ${date}:`,
  byStaff: (name, date) => `Asked by ${name}, ${date}:`,
  quoted: (words) => `“${words}”`,
  has: (counts) => `This record has ${counts}.`,
  medicalStays: 'The medical part is not deleted: it is locked, and only the admin can open it.',
  whole: 'The whole of this record is deleted.',
  gone: 'Will be deleted',
  locked: 'Will be locked; only the admin can open it',
  stays: 'Stays',
  fields: {
    first: 'name',
    last: 'name',
    first_en: 'name',
    last_en: 'name',
    father: 'father’s name',
    birth: 'date of birth',
    sex: 'sex',
    tel: 'mobile number',
    landline: 'landline',
    email: 'email',
    province: 'address',
    city: 'address',
    address: 'address',
    postal: 'postal code',
    nid: 'national code',
    passport: 'passport number',
    nationality: 'nationality',
    insurer: 'basic insurance',
    insurance_no: 'basic insurance',
    supp: 'supplementary insurance',
    supp_no: 'supplementary insurance',
    em_first: 'emergency contact',
    em_last: 'emergency contact',
    em_name: 'emergency contact',
    em_rel: 'emergency contact',
    em_tel: 'emergency contact',
    ref_name: 'referred by',
    lang: 'language',
  },
  upcoming: (count, times, many) =>
    `${count} upcoming ${many ? 'visits' : 'visit'} (${times}): cancelled`,
  link: { before: 'The link of sign-in', after: 'to this record, and its open sessions' },
  login: { before: 'The sign-in', after: 'and its sessions' },
  requests: (count, many) => `${count} open ${many ? 'requests' : 'request'}`,
  identity: 'Name, father’s name, date of birth, sex, patient number',
  counts: {
    visits: (n, many) => `${n} past ${many ? 'visits' : 'visit'}`,
    notes: (n, many) => `${n} ${many ? 'notes' : 'note'}`,
    messages: (n, many) => `${n} ${many ? 'messages' : 'message'}`,
    pathway: () => 'the surgery pathway',
    payments: (n, many) => `${n} ${many ? 'payments' : 'payment'}`,
  },
  loginStays: 'The sign-in',
  loginOther: 'It is linked to another record too; from now on it no longer opens this one.',
  opens: {
    one: {
      before: 'The record of',
      after: 'is linked to it; from now on it opens only that one.',
    },
    more: {
      before: 'The records of',
      after: 'are linked to it; from now on it opens only those.',
    },
  },
  rels: {
    self: 'own record',
    child: 'child',
    spouse: 'spouse',
    parent: 'parent',
    other: 'other family member',
  },
  changed:
    'Something in this record changed after you opened this page, so nothing has been deleted. The lists below show what is true now. Read them, tick again that you have checked who is asking, and send it again.',
  always:
    'Always stays: one line in the history with the date, the admin, how it was asked and the patient number, without a name; the totals in the figures. Backup copies for up to 30 days.',
  also: 'With the same phone or email, without a record',
  alsoHint: 'Choose the ones that are this patient’s, and their information is deleted too.',
  alsoKinds: {
    booking: (name, at) => `Visit of ${name}, ${at}`,
    request: (name, at) => `Call request of ${name}, ${at}`,
  },
  asked: 'How did the patient ask?',
  askedBy: { portal: 'From the patient’s page', phone: 'By phone', desk: 'In person' },
  checked: 'I have checked who is asking.',
  number: 'To confirm, enter the patient number.',
  undo: 'This cannot be undone.',
  tell: 'Phone the patient to tell them.',
  tellGone:
    'After it, signing in with this account is answered like an unknown one; phone the patient to tell them.',
  confirm: 'Delete for good',
  cancel: 'Cancel',
  already: (number) =>
    `The information of record ${number} has already been deleted. There is nothing left to do.`,
  errors: {
    asked_by: { required: 'Choose how the patient asked.' },
    checked: { required: 'Check who is asking, then tick this.' },
    patient_no: {
      required: 'Enter the patient number.',
      invalid: 'This is not the number of this record. Check it again.',
    },
    request: {
      invalid:
        'The request this was for has already been answered. If the information still has to be deleted, send this again.',
    },
    sure: { required: 'To delete, confirm that you are sure.' },
  },
  sealed: {
    title: 'Locked records',
    intro:
      'These patients’ information was deleted and only the medical part is kept. The records are in no search, and only the admin can open them.',
    none: 'There are no locked records.',
    on: (date) => `Locked on ${date}`,
    pager: 'Pages of locked records',
    prev: 'Previous page',
    next: 'Next page',
    page: (n, of) => `Page ${n} of ${of}`,
    back: 'Locked records',
    heading: 'Locked record',
    readOnly: 'Read only. Each opening of this record is written in the history.',
    father: 'Father’s name',
    birth: 'Date of birth',
    sex: 'Sex',
    number: 'Patient number',
    notes: 'Notes',
    noNotes: 'No notes.',
    messages: 'Messages between the patient and the office',
    noMessages: 'No messages.',
    staff: 'Colleagues’ messages about this patient',
    noStaff: 'No messages.',
    pathway: 'Surgery pathway',
    noPathway: 'Was not on the surgery pathway.',
    erase: 'Delete the medical part',
    eraseText: 'The visits, notes, messages and payments of this record are deleted too.',
    sure: 'I am sure.',
  },
}

export const eraseDict = (lang: CoreLang): EraseDict => (lang === 'fa' ? fa : en)
