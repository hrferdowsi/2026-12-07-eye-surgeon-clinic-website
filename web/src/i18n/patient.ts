// (cr-8-T27) The patient page's words, Persian and English: home, visits, cancel, details, the
// change request and adding a person (F13, F17; S41, S66 to S70; DS-65, DS-78, DS-82, DS-83,
// DS-86, DS-87; mockups/patient.fa.html, patient.en.html). From content/messages.md, "The patient
// page (cr-8-10)", "Next step", "After a visit" and "Confirmed from the design", and from the
// mockup. Words neither gives are marked "W9" and listed in the cycle report for marketing. No
// payment, private note, colleague message or pathway word is here (DS-82, MK-47).
import type { CoreLang, FieldErrorCode, PortalFieldErrorCode } from '@clinic/shared/core'

type Errors = Partial<Record<FieldErrorCode | PortalFieldErrorCode, string>>

/** How a person on the account is related to its holder, as the card says it. */
export type CardRel = 'self' | 'child' | 'spouse' | 'parent' | 'other'

export interface PatientDict {
  homeHeading: (name: string) => string
  visitsHeading: (name: string) => string
  detailsHeading: (name: string) => string
  changeHeading: (name: string) => string
  addHeading: string
  cancelHeading: (when: string, name: string) => string
  /** The heading when the account has no person yet. */
  noPersonHeading: string
  people: string
  openHidden: string
  number: string
  rels: Record<CardRel, string>
  unverified: string
  addPerson: string
  noPerson: string
  allArchived: string
  next: string
  nextOf: (name: string) => string
  withDoctor: (doctor: string) => string
  seeOrCancel: string
  noVisit: string
  book: string
  questions: string
  noQuestions: string
  questionsWaiting: (n: string) => string
  answer: string
  nextStep: string
  checkup: (date: string) => string
  bookCheckup: string
  record: string
  recordLink: string
  /** (DS-82, bug cr-8-sit7-functional-5) before the latest shared entry's heading. */
  latest: string
  phone: string
  satisfaction: {
    heading: (date: string) => string
    good: string
    could_be_better: string
    poor: string
    box: string
    optional: string
    private: string
    send: string
  }
  safety: string
  upcoming: string
  cancel: string
  directions: string
  cancelRule: string
  tooLate: string
  past: string
  visited: string
  noPast: string
  cancelOpens: string
  cancelDo: string
  keep: string
  changeAsk: string
  waiting: string
  waitingTag: string
  declined: (reason: string) => string
  numberStays: string
  name: string
  notSet: string
  sees: string
  changeHint: string
  send: string
  cancelForm: string
  changeProblems: Record<'nothing_changed' | 'already_waiting', string>
  addHint: string
  relLegend: string
  add: string
  addProblems: Record<'self_exists' | 'token_reused' | 'failed', string>
  summary: (n: string) => string
  errors: Partial<Record<string, Errors>>
}

const fa: PatientDict = {
  homeHeading: (name) => `صفحهٔ بیمار: ${name}`, // W9 (DS-65: the heading names the open person)
  visitsHeading: (name) => `نوبت‌های ${name}`,
  detailsHeading: (name) => `مشخصات ${name}`,
  changeHeading: (name) => `درخواست تغییر مشخصات ${name}`,
  addHeading: 'افزودن یک نفر به این حساب',
  cancelHeading: (when, name) => `نوبت ${when} برای ${name} لغو شود؟`, // W9: the name added (DS-65)
  noPersonHeading: 'صفحهٔ بیمار',
  people: 'افراد این حساب',
  openHidden: '(این پرونده باز است)',
  number: 'شمارهٔ پرونده',
  rels: {
    self: 'خودم',
    child: 'فرزند',
    spouse: 'همسر',
    parent: 'پدر یا مادر',
    other: 'عضو دیگر خانواده',
  },
  unverified: 'مطب هنوز مشخصات را بررسی نکرده است',
  addPerson: 'افزودن فرزند یا عضو دیگر خانواده',
  noPerson: 'هنوز پرونده‌ای به این حساب وصل نیست. یک نفر را اضافه کنید یا با مطب تماس بگیرید.', // W9
  allArchived: 'پرونده‌های این حساب بایگانی شده است. برای باز کردن دوباره با مطب تماس بگیرید.', // W9
  next: 'نوبت بعدی',
  nextOf: (name) => `نوبت بعدی ${name}`,
  withDoctor: (doctor) => `با ${doctor}`,
  seeOrCancel: 'دیدن یا لغو نوبت',
  noVisit: 'نوبتی ثبت نشده است.',
  book: 'گرفتن نوبت',
  questions: 'پرسش‌هایی که منتظر پاسخ شماست',
  noQuestions: 'پرسشی منتظر پاسخ شما نیست.',
  questionsWaiting: (n) => `${n} پرسش منتظر پاسخ شماست.`, // W9
  answer: 'نوشتن پاسخ',
  nextStep: 'قدم بعدی',
  checkup: (date) => `دکتر فردوسی خواسته است حدود ${date} برای معاینهٔ پس از عمل مراجعه کنید.`,
  bookCheckup: 'گرفتن نوبت این معاینه',
  record: 'پیام‌ها و پروندهٔ پزشکی',
  recordLink: 'دیدن همه و نوشتن پیام به مطب',
  latest: 'تازه‌ترین:',
  phone: 'تماس با مطب',
  satisfaction: {
    heading: (date) => `ویزیت ${date} چطور بود؟`,
    good: 'خوب',
    could_be_better: 'می‌توانست بهتر باشد',
    poor: 'بد',
    box: 'اگر مطب می‌توانست کاری را بهتر انجام دهد، اینجا بنویسید.',
    optional: '(اختیاری)',
    private:
      'حداکثر ۳۰۰ حرف. فقط مطب این را می‌خواند. پاسخ شما هرگز در سایت یا هیچ جای دیگری منتشر نمی‌شود.',
    send: 'فرستادن پاسخ',
  },
  safety:
    'پاسخ در روزهای کاری مطب داده می‌شود. اگر بینایی‌تان ناگهان کم شد، چشمتان پس از عمل درد شدید یا قرمزی رو به افزایش دارد، یا آسیب دیده است، منتظر پاسخ نمانید: با مطب تماس بگیرید یا به اورژانس چشم بروید.',
  upcoming: 'نوبت بعدی',
  cancel: 'لغو این نوبت',
  directions: 'نشانی و مسیر',
  cancelRule: 'لغو تا ۲ ساعت پیش از نوبت از همین‌جا ممکن است؛ پس از آن با مطب تماس بگیرید.',
  tooLate: 'کمتر از ۲ ساعت به این نوبت مانده است. برای لغو با مطب تماس بگیرید.',
  past: 'نوبت‌های گذشته',
  visited: 'مراجعه کردید',
  noPast: 'هنوز مراجعه‌ای ثبت نشده است.',
  cancelOpens: 'این زمان برای بیمار دیگری باز می‌شود.',
  cancelDo: 'لغو نوبت',
  keep: 'نوبت بماند',
  changeAsk: 'درخواست تغییر مشخصات',
  waiting: 'منتظر تأیید مطب:',
  waitingTag: 'تغییر در انتظار تأیید',
  declined: (reason) => `مطب این تغییر را انجام نداد: ${reason}`,
  numberStays: 'شمارهٔ پرونده تغییر نمی‌کند.',
  name: 'نام و نام خانوادگی',
  notSet: 'ثبت نشده',
  sees: 'چه کسی این را می‌بیند: کارکنان مطب.',
  changeHint: 'فقط آنچه را عوض شده است تغییر دهید. تا مطب تأیید نکند، مشخصات قبلی می‌ماند.',
  send: 'فرستادن درخواست',
  cancelForm: 'انصراف',
  changeProblems: {
    nothing_changed: 'چیزی تغییر نکرده است. آنچه را عوض شده است بنویسید.', // W9
    already_waiting:
      'یک درخواست تغییر هنوز منتظر تأیید مطب است. پس از پاسخ مطب، درخواست تازه بفرستید.', // W9
  },
  addHint:
    'برای فرزند یا عضو دیگر خانواده پروندهٔ جدا باز می‌شود، با شمارهٔ پروندهٔ خودش. مطب در اولین مراجعه مشخصات را بررسی می‌کند.',
  relLegend: 'این فرد چه نسبتی با شما دارد؟',
  add: 'افزودن',
  addProblems: {
    self_exists: 'پروندهٔ خود شما از پیش به این حساب وصل است.', // W9
    token_reused: 'این فرم یک بار فرستاده شده است. فهرست افراد این حساب را ببینید.', // W9
    failed: 'فرستاده نشد. چند دقیقهٔ دیگر دوباره بفرستید یا با مطب تماس بگیرید.', // 1.14.0, cr-8-sit5-pen-01
  },
  summary: (n) => `${n} مورد را کامل کنید`,
  errors: {
    first: { required: 'نام را بنویسید.', too_long: 'نام بیش از ۶۰ حرف است.' },
    last: { required: 'نام خانوادگی را بنویسید.', too_long: 'نام خانوادگی بیش از ۶۰ حرف است.' },
    tel: { invalid: 'شمارهٔ موبایل را کامل بنویسید؛ مثل ۰۹۱۲۰۰۰۱۲۳۴.' },
    email: { invalid: 'نشانی ایمیل را کامل بنویسید.' },
    nid: {
      invalid: 'این کد ملی درست نیست. ۱۰ رقم را دوباره ببینید.',
      checksum: 'این کد ملی درست نیست. ۱۰ رقم را دوباره ببینید.',
    },
    birth: {
      required: 'تاریخ تولد را بنویسید.', // W9
      invalid: 'این تاریخ وجود ندارد. روز، ماه و سال را دوباره ببینید.',
    },
    landline: { invalid: 'تلفن ثابت را با کد شهر بنویسید.' },
    postal: { invalid: 'کد پستی ۱۰ رقم است.' },
    em_tel: { invalid: 'شمارهٔ تماس ضروری را کامل بنویسید.' },
    rel: { required: 'نسبت این فرد با خودتان را انتخاب کنید.' }, // W9
    answer: { required: 'یکی از سه پاسخ را انتخاب کنید.' }, // W9
    comment: { too_long: 'این متن بیش از ۳۰۰ حرف است.' }, // W9
  },
}

const en: PatientDict = {
  homeHeading: (name) => `Patient page: ${name}`, // W9
  visitsHeading: (name) => `Visits: ${name}`, // W9
  detailsHeading: (name) => `Details: ${name}`, // W9
  changeHeading: (name) => `Ask to change the details: ${name}`, // W9
  addHeading: 'Add a person to this account',
  cancelHeading: (when, name) => `Cancel the visit for ${name} on ${when}?`, // W9
  noPersonHeading: 'Patient page',
  people: 'People on this account',
  openHidden: '(this record is open)',
  number: 'Patient number',
  rels: {
    self: 'Myself',
    child: 'Child',
    spouse: 'Spouse',
    parent: 'Parent',
    other: 'Other family member',
  },
  unverified: 'The office has not checked the details yet',
  addPerson: 'Add a child or another family member',
  noPerson: 'No record is linked to this account yet. Add a person, or phone the office.', // W9
  allArchived: 'The records on this account are archived. Phone the office to open them again.', // W9
  next: 'Next visit',
  nextOf: (name) => `Next visit for ${name}`,
  withDoctor: (doctor) => `with ${doctor}`,
  seeOrCancel: 'See or cancel the visit',
  noVisit: 'No visit is booked.',
  book: 'Book a visit',
  questions: 'Questions waiting for your answer',
  noQuestions: 'No question is waiting for your answer.',
  questionsWaiting: (n) => `${n} waiting for your answer.`, // W9
  answer: 'Write an answer',
  nextStep: 'Next step',
  checkup: (date) =>
    `Dr Ferdousi has asked you to come for a check-up after your operation around ${date}.`,
  bookCheckup: 'Book this check-up',
  record: 'Messages and medical record',
  recordLink: 'See everything and write to the office',
  latest: 'Latest:',
  phone: 'Phone the office',
  satisfaction: {
    heading: (date) => `How was your visit on ${date}?`,
    good: 'Good',
    could_be_better: 'Could be better',
    poor: 'Poor',
    box: 'If the office could have done something better, write it here.',
    optional: '(optional)',
    private:
      'Up to 300 characters. Only the office reads this. Your answer is never published on the site or anywhere else.',
    send: 'Send answer',
  },
  safety:
    'Replies come on the office’s working days. If your sight suddenly gets worse, your eye has severe pain or growing redness after an operation, or it has been injured, do not wait for a reply: phone the office or go to an eye emergency department.',
  upcoming: 'Next visit',
  cancel: 'Cancel this visit',
  directions: 'Address and directions',
  cancelRule: 'You can cancel here up to 2 hours before the visit; after that, phone the office.', // W9
  tooLate: 'The visit is less than 2 hours away. To cancel it, phone the office.', // W9
  past: 'Past visits',
  visited: 'Visited',
  noPast: 'No visit to the office is recorded yet.',
  cancelOpens: 'The time opens for another patient.', // W9
  cancelDo: 'Cancel the visit', // W9
  keep: 'Keep the visit', // W9
  changeAsk: 'Ask to change your details',
  waiting: 'Waiting for the office:', // W9
  waitingTag: 'Change waiting for approval', // W9
  declined: (reason) => `The office did not make this change: ${reason}`,
  numberStays: 'The patient number does not change.', // W9
  name: 'Name',
  notSet: 'Not given',
  sees: 'Who sees this: the office staff.',
  changeHint:
    'Change only what is different. Until the office approves, your details stay as they are.', // W9
  send: 'Send the request', // W9
  cancelForm: 'Cancel',
  changeProblems: {
    nothing_changed: 'Nothing has changed. Write what is different.', // W9
    already_waiting:
      'A change request is still waiting for the office. Send a new one after the office answers.', // W9
  },
  addHint:
    'A child or another family member gets a record of their own, with its own patient number. The office checks the details at the first visit.', // W9
  relLegend: 'How is this person related to you?', // W9
  add: 'Add', // W9
  addProblems: {
    self_exists: 'Your own record is already linked to this account.', // W9
    token_reused: 'This form was already sent. See the people on this account.', // W9
    failed: 'This could not be sent. Try again in a few minutes, or phone the office.', // 1.14.0, cr-8-sit5-pen-01
  },
  summary: (n) => `${n} to complete`,
  errors: {
    first: { required: 'Write the first name.', too_long: 'The first name is over 60 letters.' },
    last: { required: 'Write the last name.', too_long: 'The last name is over 60 letters.' },
    tel: { invalid: 'Write the whole mobile number, like 0912 000 1234.' },
    email: { invalid: 'Write the whole email address.' },
    nid: {
      invalid: 'This national code is not right. Check the 10 digits.',
      checksum: 'This national code is not right. Check the 10 digits.',
    },
    birth: {
      required: 'Write the date of birth.', // W9
      invalid: 'This date does not exist. Check the day, month and year.',
    },
    landline: { invalid: 'Write the landline with its area code.' },
    postal: { invalid: 'The postcode has 10 digits.' },
    em_tel: { invalid: 'Write the whole emergency contact number.' },
    rel: { required: 'Choose how this person is related to you.' }, // W9
    answer: { required: 'Choose one of the three answers.' }, // W9
    comment: { too_long: 'This is over 300 characters.' }, // W9
  },
}

export const patientDict = (lang: CoreLang): PatientDict => (lang === 'fa' ? fa : en)
