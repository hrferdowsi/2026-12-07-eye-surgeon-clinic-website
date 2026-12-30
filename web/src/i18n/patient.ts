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
  withDoctor: (doctor: string) => string
  noVisit: string
  book: string
  questions: string
  questionsWaiting: (n: string) => string
  /** (cr-9-T4, DS-89, MK-50) The oldest waiting question, quoted: who asked, and the rest. */
  asked: (who: string) => string
  drShort: (surname: string) => string
  officeWho: (name: string) => string
  andMore: (n: string) => string
  answer: string
  nextStep: string
  checkup: (date: string) => string
  /** (R95, BA-86) before the operation's date and place on the next-step card. */
  surgery: string
  bookCheckup: string
  /** (cr-11-T56, MK-88) In place of that button while online booking is off; the number follows. */
  callCheckup: string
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
  /** (cr-11-T55, R103, DS-111) Asking the office to delete the information of the open record. */
  erase: {
    heading: string
    ask: string
    phones: string
    question: (name: string) => string
    what: string
    send: string
    waiting: string
    declined: (reason: string) => string
    /** (openapi 1.27.10) Another record was opened meanwhile: nothing was sent. */
    otherRecord: string
  }
  numberStays: string
  name: string
  /** (cr-11) Shown when the record holds one or a change to it is waiting. */
  nameEn: string
  notSet: string
  sees: string
  changeHint: string
  /** (cr-11-T56, R104) Under the email of the patient's own record. */
  emailSignsIn: string
  /** An emergency contact stored in one piece, over its two fields. */
  emStored: (name: string) => string
  send: string
  cancelForm: string
  changeProblems: Record<'nothing_changed' | 'already_waiting' | 'other_record', string>
  addHint: string
  relLegend: string
  add: string
  addProblems: Record<'self_exists' | 'token_reused' | 'failed', string>
  summary: (n: string) => string
  /** (cr-9-T4, bug cr-8-audience-2-p1-4) P11: a form sent while offline; the text stays. */
  offline: string
  errors: Partial<Record<string, Errors>>
  /** (cr-8-T28) Booking from the patient page (patient.fa.html #book, #book-time, #book-done;
   *  DS-66, DS-72; R67, R72, R91). Words from content/messages.md (cr-8) and the mockup; "W9"
   *  where neither gives them. */
  booking: {
    heading: string
    steps: string
    stepLabels: readonly [string, string, string]
    who: string
    whoHint: string
    addOther: string
    reason: string
    /** (cr-11-T56, R20d) The account has one person: the questions name them. */
    whom: string
    whomFor: (name: string) => string
    reasonFor: (name: string) => string
    /** The closed optional group: its line, and the line under it (BA-138). */
    group: readonly [string, string]
    /** (MK-88) Booking is off and a visit is booked: the sentence and its link. */
    stillBooked: string
    visitsLink: string
    reasonPostOp: string
    reasonOther: string
    op: string
    opChoices: { yes: string; no: string; unsure: string }
    continue: string
    timeHeading: (names: string) => string
    change: string
    nextFree: string
    takeThis: string
    /** (bug cr-8-sit9-accessibility-3) the time step's error with one person. */
    slotOne: string
    chooseLegend: string
    bookChosen: string
    pairLead: string
    takePair: string
    separate: string
    timeFor: (name: string) => string
    choose: string
    bookEach: string
    routineNote: string
    routinePhone: string
    problems: {
      taken: string
      phone_limit: (name: string) => string
      no_times: string
      token_reused: string
      failed: string
    }
    doneHeading: (names: string, many: boolean) => string
    doneIn: (name: string) => string
    noSms: string
    reference: string
    officePhone: string
    seeVisits: string
  }
  /** (cr-8-T28) Messages and the medical record (patient.fa.html #record; R77, R78). */
  rec: {
    heading: (name: string) => string
    talk: string
    /** (openapi 1.27.9) A reply written while another record was opened. */
    otherRecord: string
    office: string
    you: string
    waiting: string
    noMessages: string
    withdrawn: string
    edited: string
    replyTo: (name: string) => string
    write: string
    sees: string
    max: string
    sendAnswer: string
    sendMessage: string
    shared: string
    sharedNone: string
    readOnly: string
  }
}

const fa: PatientDict = {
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
  withDoctor: (doctor) => `با ${doctor}`,
  noVisit: 'نوبتی ثبت نشده است.',
  book: 'گرفتن نوبت',
  questions: 'پرسش‌هایی که منتظر پاسخ شماست',
  questionsWaiting: (n) => `${n} پرسش منتظر پاسخ شماست.`, // W9
  asked: (who) => `${who} از شما پرسیده است:`,
  drShort: (surname) => `دکتر ${surname}`,
  officeWho: (name) => `${name} (مطب)`,
  andMore: (n) => `و ${n} پرسش دیگر.`,
  answer: 'نوشتن پاسخ',
  nextStep: 'قدم بعدی',
  checkup: (date) => `دکتر فردوسی خواسته است حدود ${date} برای معاینهٔ پس از عمل مراجعه کنید.`,
  surgery: 'عمل شما:',
  bookCheckup: 'گرفتن نوبت این معاینه',
  callCheckup: 'برای گرفتن نوبت این معاینه با مطب تماس بگیرید:',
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
  erase: {
    heading: 'پاک کردن اطلاعات',
    ask: 'درخواست پاک کردن اطلاعات من',
    phones: 'مطب پیش از پاک کردن با شما تماس می‌گیرد تا مطمئن شود درخواست از خود شماست.',
    question: (name) => `از مطب می‌خواهید اطلاعات ${name} را پاک کند؟`, // for marketing (cr-11-T55)
    what: 'با فرستادن این درخواست چیزی همان لحظه پاک نمی‌شود. وقتی مطب اطلاعات را پاک کند، نوبت‌های گرفته‌شده هم لغو می‌شوند و این کار برگشت ندارد.', // for marketing (cr-11-T55)
    send: 'فرستادن درخواست پاک کردن', // for marketing (cr-11-T55)
    waiting: 'درخواست پاک کردن اطلاعات فرستاده شده و منتظر مطب است.', // for marketing (cr-11-T55)
    declined: (reason) => `مطب اطلاعات را پاک نکرد: ${reason}`, // for marketing (cr-11-T55)
    otherRecord:
      'در این فاصله پروندهٔ دیگری باز شده است و درخواستی فرستاده نشد. نام بالای صفحه را ببینید؛ اگر درخواست برای همین پرونده است، دوباره بفرستید.', // for marketing (1.27.10)
  },
  numberStays: 'شمارهٔ پرونده تغییر نمی‌کند.',
  name: 'نام و نام خانوادگی',
  nameEn: 'نام به انگلیسی',
  notSet: 'ثبت نشده',
  sees: 'چه کسی این را می‌بیند: کارکنان مطب.',
  changeHint: 'فقط آنچه را عوض شده است تغییر دهید. تا مطب تأیید نکند، مشخصات قبلی می‌ماند.',
  emailSignsIn: 'با تغییر ایمیل، ایمیل ورود به حساب هم تغییر می‌کند.',
  emStored: (name) => `نامی که ثبت شده است: ${name}`, // for marketing (cr-11-T56)
  send: 'فرستادن درخواست',
  cancelForm: 'انصراف',
  changeProblems: {
    nothing_changed: 'چیزی تغییر نکرده است. آنچه را عوض شده است بنویسید.', // W9
    already_waiting:
      'یک درخواست تغییر هنوز منتظر تأیید مطب است. پس از پاسخ مطب، درخواست تازه بفرستید.', // W9
    other_record:
      'در این فاصله پروندهٔ دیگری باز شده است و چیزی فرستاده نشد. نام بالای صفحه را ببینید و تغییر را دوباره بنویسید.', // contract 1.27.9, for marketing to confirm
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
  offline: 'به اینترنت وصل نیستید. آنچه نوشته‌اید می‌ماند؛ پس از وصل‌شدن دوباره بفرستید.',
  booking: {
    heading: 'گرفتن نوبت',
    steps: 'مراحل گرفتن نوبت',
    stepLabels: ['۱. برای چه کسی', '۲. زمان', '۳. ثبت نوبت'],
    who: 'این نوبت برای کیست؟',
    whoHint:
      'برای هر نفر یک نوبت جدا ثبت می‌شود. اگر دو نفر را انتخاب کنید، دو زمان پشت سر هم پیشنهاد می‌شود.',
    addOther: 'افزودن یک نفر دیگر',
    reason: 'علت مراجعه',
    whom: 'این نوبت با چه کسی باشد؟', // for marketing (cr-11-T56)
    whomFor: (name) => `می‌خواهید چه کسی ${name} را ببیند؟`,
    reasonFor: (name) => `علت مراجعهٔ ${name}`,
    group: [
      'یک پرسش اختیاری: احتمال نیاز به عمل', // for marketing (cr-11-T56)
      'می‌توانید این بخش را باز نکنید و نوبت بگیرید.',
    ],
    stillBooked: 'نوبت‌هایی را که گرفته‌اید همچنان می‌توانید ببینید یا لغو کنید.',
    visitsLink: 'نوبت‌ها',
    reasonPostOp: 'معاینهٔ پس از عمل با دکتر فردوسی',
    reasonOther: 'مورد دیگر یا مطمئن نیستم',
    op: 'پزشکی گفته است که شاید به عمل نیاز باشد؟',
    opChoices: { yes: 'بله', no: 'خیر', unsure: 'مطمئن نیستم' },
    continue: 'ادامه: انتخاب زمان',
    timeHeading: (names) => `زمان نوبت ${names}`,
    change: 'تغییر',
    nextFree: 'نزدیک‌ترین نوبت خالی',
    takeThis: 'گرفتن این نوبت',
    slotOne: 'یک زمان انتخاب کنید.',
    chooseLegend: 'یا زمان دیگری انتخاب کنید',
    bookChosen: 'گرفتن نوبت در زمان انتخاب‌شده', // W9
    pairLead: 'نزدیک‌ترین نوبت‌ها پشت سر هم',
    takePair: 'گرفتن این نوبت‌ها',
    separate: 'انتخاب زمان هر نفر، جدا',
    timeFor: (name) => `زمان ${name}`,
    choose: 'انتخاب کنید',
    bookEach: 'گرفتن نوبت‌ها', // W9
    routineNote:
      'این معاینه‌ها را بینایی‌سنج مطب انجام می‌دهد و اگر لازم باشد، دکتر فردوسی هم شما را می‌بیند.',
    routinePhone: 'برای این معاینه‌ها با مطب تماس بگیرید.',
    problems: {
      taken: 'این زمان چند لحظه پیش گرفته شد. زمان دیگری انتخاب کنید.',
      phone_limit: (name) =>
        `${name} دو نوبت در پیش دارد. برای نوبت دیگر، یکی را لغو کنید یا با مطب تماس بگیرید.`,
      no_times: 'در ۴۵ روز آینده زمان خالی نیست. با مطب تماس بگیرید.', // W9
      token_reused: 'این فرم یک بار فرستاده شده است. نوبت‌های خود را ببینید.', // W9
      // (1.14.0, bug cr-8-sit5-pen-01) the per-client limit or the daily ceiling
      failed: 'فرستاده نشد. چند دقیقهٔ دیگر دوباره بفرستید یا با مطب تماس بگیرید.',
    },
    doneHeading: (names, many) => (many ? `نوبت‌های ${names} ثبت شد` : `نوبت ${names} ثبت شد`),
    doneIn: (name) => `این نوبت در پروندهٔ ${name} ثبت شد و در صفحهٔ بیمار دیده می‌شود.`,
    noSms: 'پیامکی فرستاده نمی‌شود.',
    reference: 'کد پیگیری',
    officePhone: 'تلفن مطب:',
    seeVisits: 'دیدن نوبت‌ها',
  },
  rec: {
    heading: (name) => `پیام‌ها و پروندهٔ پزشکی ${name}`,
    talk: 'پیام‌ها',
    otherRecord:
      'در این فاصله پروندهٔ دیگری باز شده است و پیام شما فرستاده نشد. نام بالای صفحه را ببینید؛ اگر پیام برای همین پرونده است، دوباره بفرستید.', // for marketing (cr-11-T56)
    office: 'مطب',
    you: 'شما',
    waiting: 'پرسش: منتظر پاسخ شما',
    noMessages: 'هنوز پیامی نیست. اگر پرسشی دارید، همین‌جا بنویسید.', // W9
    withdrawn: 'این پیام پس گرفته شد.', // W9
    edited: 'اصلاح شده',
    replyTo: (name) => `پاسخ شما به ${name}`,
    write: 'پیام شما به مطب', // W9
    sees: 'چه کسی این را می‌بیند: کارکنان مطب.',
    max: 'حداکثر ۱۰۰۰ حرف',
    sendAnswer: 'فرستادن پاسخ',
    sendMessage: 'فرستادن پیام', // W9
    shared: 'پروندهٔ پزشکی: آنچه پزشک برای شما نوشته است',
    sharedNone:
      'هنوز چیزی از پرونده با شما به اشتراک گذاشته نشده است. پس از ویزیت، آنچه پزشک برای شما بنویسد اینجا دیده می‌شود.',
    readOnly: 'این نوشته‌ها را فقط می‌توانید بخوانید. اگر چیزی نادرست است، در پیام به مطب بنویسید.',
  },
  errors: {
    // (cr-11-T56) What is not here has the words of the staff's record form.
    first: { required: 'نام را بنویسید.' },
    last: { required: 'نام خانوادگی را بنویسید.' },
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
    // (cr-8-T28) W9
    who: {
      required: 'انتخاب کنید این نوبت برای کیست.',
      invalid: 'انتخاب کنید این نوبت برای کیست.',
    },
    reason: { required: 'علت مراجعه را انتخاب کنید.', invalid: 'علت مراجعه را انتخاب کنید.' },
    slot: {
      required: 'برای هر نفر یک زمان انتخاب کنید.',
      invalid: 'برای هر نفر یک زمان جدا انتخاب کنید؛ دو نفر در یک زمان نوبت نمی‌گیرند.',
    },
    text: { required: 'پیام را بنویسید.', too_long: 'پیام بیش از ۱۰۰۰ حرف است.' },
  },
}

const en: PatientDict = {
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
  withDoctor: (doctor) => `with ${doctor}`,
  noVisit: 'No visit is booked.',
  book: 'Book a visit',
  questions: 'Questions waiting for your answer',
  questionsWaiting: (n) => `${n} waiting for your answer.`, // W9
  asked: (who) => `${who} has asked you:`,
  drShort: (surname) => `Dr ${surname}`,
  officeWho: (name) => `${name} (office)`,
  andMore: (n) => `And ${n} more.`,
  answer: 'Write an answer',
  nextStep: 'Next step',
  checkup: (date) =>
    `Dr Ferdousi has asked you to come for a check-up after your operation around ${date}.`,
  surgery: 'Your operation:',
  bookCheckup: 'Book this check-up',
  callCheckup: 'To book this check-up, call the office:',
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
  erase: {
    heading: 'Deleting the information',
    ask: 'Ask the office to delete my information',
    phones: 'The office phones you first, to make sure the request is yours.',
    question: (name) => `Ask the office to delete the information of ${name}?`, // for marketing (cr-11-T55)
    what: 'Sending this request deletes nothing at once. When the office deletes the information, booked visits are cancelled too, and this cannot be undone.', // for marketing (cr-11-T55)
    send: 'Send the request to delete', // for marketing (cr-11-T55)
    waiting: 'Your request to delete the information was sent and is waiting for the office.', // for marketing (cr-11-T55)
    declined: (reason) => `The office did not delete the information: ${reason}`, // for marketing (cr-11-T55)
    otherRecord:
      'Another record was opened in the meantime, and no request was sent. Check the name above; if the request is for this record, send it again.', // for marketing (1.27.10)
  },
  numberStays: 'The patient number does not change.', // W9
  name: 'Name',
  nameEn: 'Name in English',
  notSet: 'Not given',
  sees: 'Who sees this: the office staff.',
  changeHint:
    'Change only what is different. Your details stay as they are until the office approves.', // W9
  emailSignsIn: 'If you change this email, the email you sign in with changes too.',
  emStored: (name) => `The name we have: ${name}`, // for marketing (cr-11-T56)
  send: 'Send the request', // W9
  cancelForm: 'Cancel',
  changeProblems: {
    nothing_changed: 'Nothing has changed. Enter what is different.', // W9
    already_waiting:
      'A change request is still waiting for the office. Send a new one after the office answers.', // W9
    other_record:
      'Another record was opened in the meantime, and nothing was sent. Check the name above and enter the change again.', // contract 1.27.9, for marketing to confirm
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
  summary: (n) => `${n} ${n === '1' ? 'field needs' : 'fields need'} your attention`,
  offline:
    'You are not connected to the internet. What you wrote stays here. Send again when you are connected.',
  booking: {
    heading: 'Book a visit',
    steps: 'Steps of booking',
    stepLabels: ['1. Who', '2. Time', '3. Booked'],
    who: 'Who is this visit for?',
    whoHint:
      'Each person gets a visit of their own. If you choose two people, two times in a row are offered.',
    addOther: 'Add another person',
    reason: 'Reason for the visit',
    whom: 'Who should this visit be with?', // for marketing (cr-11-T56)
    whomFor: (name) => `Who would you like ${name} to see?`, // for marketing (cr-11-T56)
    reasonFor: (name) => `Reason for the visit of ${name}`, // for marketing (cr-11-T56)
    group: [
      'One optional question: a possible operation', // for marketing (cr-11-T56)
      'You can leave this closed and still book.',
    ],
    stillBooked: 'You can still see or cancel the visits you have booked.',
    visitsLink: 'Visits',
    reasonPostOp: 'Check-up after an operation with Dr Ferdousi',
    reasonOther: 'Something else, or not sure',
    op: 'Has a doctor told you that you may need an operation?',
    opChoices: { yes: 'Yes', no: 'No', unsure: 'Not sure' },
    continue: 'Continue: choose a time',
    timeHeading: (names) => `A time for ${names}`,
    change: 'Change',
    nextFree: 'The nearest open time',
    takeThis: 'Book this time',
    slotOne: 'Choose a time.',
    chooseLegend: 'Or choose another time',
    bookChosen: 'Book the chosen time', // W9
    pairLead: 'The nearest times in a row',
    takePair: 'Book these times',
    separate: 'Choose a time for each person',
    timeFor: (name) => `Time for ${name}`,
    choose: 'Choose',
    bookEach: 'Book the visits', // W9
    routineNote:
      'These examinations are done by the office’s optometrist, and Dr Ferdousi also sees you if needed.',
    routinePhone: 'For these examinations, phone the office.',
    problems: {
      taken: 'This time was taken a moment ago. Choose another time.',
      phone_limit: (name) =>
        `${name} already has two upcoming visits. To book another, cancel one or phone the office.`,
      no_times: 'There is no open time in the next 45 days. Phone the office.', // W9
      token_reused: 'This form was already sent. See your visits.', // W9
      // (1.14.0, bug cr-8-sit5-pen-01) the per-client limit or the daily ceiling
      failed: 'This could not be sent. Try again in a few minutes, or phone the office.',
    },
    doneHeading: (names, many) =>
      many ? `The visits for ${names} are booked` : `The visit for ${names} is booked`,
    doneIn: (name) => `This visit is in ${name}'s record and shows on the patient page.`,
    noSms: 'No text message is sent.',
    reference: 'Reference',
    officePhone: 'Office phone:',
    seeVisits: 'See the visits',
  },
  rec: {
    heading: (name) => `Messages and medical record: ${name}`,
    talk: 'Messages',
    otherRecord:
      'Another record was opened in the meantime, and your message was not sent. Check the name above; if the message is for this record, send it again.', // for marketing (cr-11-T56)
    office: 'The office',
    you: 'You',
    waiting: 'Question: waiting for your answer',
    noMessages: 'No messages yet. If you have a question, write it here.', // W9
    withdrawn: 'This message was withdrawn.', // W9
    edited: 'Edited',
    replyTo: (name) => `Your answer to ${name}`,
    write: 'Your message to the office', // W9
    sees: 'Who sees this: the office staff.',
    max: 'Up to 1000 characters',
    sendAnswer: 'Send the answer',
    sendMessage: 'Send the message', // W9
    shared: 'Medical record: what the doctor wrote for you',
    sharedNone:
      'Nothing from your record has been shared with you yet. After a visit, what the doctor writes for you shows here.',
    readOnly:
      'You can only read these notes. If something is wrong, write to the office in a message.',
  },
  errors: {
    // (cr-11-T56) What is not here has the words of the staff's record form.
    first: { required: 'Enter the first name.' },
    last: { required: 'Enter the last name.' },
    tel: { invalid: 'Enter the full mobile number, for example 0912 000 1234.' },
    email: { invalid: 'Enter the full email address.' },
    nid: {
      invalid: 'This national code is not valid. Check the 10 digits.',
      checksum: 'This national code is not valid. Check the 10 digits.',
    },
    birth: {
      required: 'Enter the date of birth.', // W9
      invalid: 'This date does not exist. Check the day, month and year.',
    },
    landline: { invalid: 'Enter the landline with its area code.' },
    postal: { invalid: 'The postal code has 10 digits.' },
    em_tel: { invalid: 'Enter the full emergency contact number.' },
    rel: { required: 'Choose how this person is related to you.' }, // W9
    answer: { required: 'Choose one of the three answers.' }, // W9
    comment: { too_long: 'This is over 300 characters.' }, // W9
    // (cr-8-T28) W9
    who: { required: 'Choose who the visit is for.', invalid: 'Choose who the visit is for.' },
    reason: {
      required: 'Choose the reason for the visit.',
      invalid: 'Choose the reason for the visit.',
    },
    slot: {
      required: 'Choose a time for each person.',
      invalid: 'Choose a different time for each person; two people cannot have the same time.',
    },
    text: {
      required: 'Write your message.',
      too_long: 'The message is longer than 1000 characters.',
    },
  },
}

export const patientDict = (lang: CoreLang): PatientDict => (lang === 'fa' ? fa : en)
