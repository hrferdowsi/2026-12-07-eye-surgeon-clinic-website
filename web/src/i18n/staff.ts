// The staff pages' words (W9; design-spec F8 and "Staff"; mockups/staff.fa.html). Strings from
// the mockup and the design are kept as written; the ones the design does not give are marked
// "W9" and listed in the cycle report for the designer. (cr-8-T14a) R38 is superseded: the staff
// pages exist in English too (staffEn, below; mockups/staff.en.html).
import type {
  EmailProblem,
  CoreLang,
  Lang,
  FieldErrorCode,
  HeardFrom,
  LoginStatus,
  PathwayStage,
  PatientRowVM,
  RecordSection,
  Relationship,
  Weekday,
  Whom,
} from '@clinic/shared/core'
import { formsEn, names as namesEn } from './forms-en.js'
import { formsFa, names as namesFa } from './forms-fa.js'
import type { FormsDict } from './forms-types.js'

type Errors = Partial<Record<FieldErrorCode, string>>
/** (cr-11-T48) The phones of the staff forms (openapi Q2). */
export type PhoneFieldName = 'tel' | 'landline' | 'em_tel'

/** (cr-11-T48, T50) The refusals of a phone in three parts named `field`: `number` for the number
 *  itself, the forms' own words for the country and the code. An unknown code is said without
 *  "call the office": the reader is the office. */
const phoneRefusals = (
  { phone }: FormsDict,
  field: PhoneFieldName,
  number: Errors,
  unknown: string,
): Record<string, Errors> => ({
  [field]: { ...phone.errors.tel, ...number },
  [`${field}_cc`]: { ...phone.errors.tel_cc, invalid: unknown },
  [`${field}_country`]: { ...phone.errors.tel_country },
})

export interface StaffDict {
  /** A field left empty, when its own message is missing. */
  required: string
  /** (cr-8-T14a) Between the items of a list in running text. */
  sep: string
  /** (cr-8-T14a) A day and a time. */
  when: (day: string, time: string) => string
  /** (cr-8-T14a) The tabs inside the Requests section (staff.fa.html#requests); `admin` is the
   *  admin's own label for the requests staff send to the admin. */
  requestTabs: { label: string; call: string; change: string; adminOwn: string; admin: string }
  /** (cr-8-T14a) The tabs inside the Office hours section (staff.fa.html#hours). */
  hoursTabs: { label: string; hours: string; closures: string; week: string }
  skip: string
  office: (doctor: string) => string
  staffPage: string
  title: string
  signOut: string
  tabsLabel: string
  tabs: { day: string; requests: string; closures: string; week: string }
  /** W9: the tab count's accessible name. */
  newCount: (n: string) => string
  /** W9: R26a, architecture section 7: the ceilings reached today. */
  bookingsPaused: string
  requestsPaused: string
  /** The notice on the first page after a correction or a deletion (W13; the design's
   *  «States»). The request deletion sentence is "W13". */
  done: { corrected: string; deleted: string; requestDeleted: string }
  failed: string
  failedRest: string
  offline: string
  offlineRest: string
  sending: string
  signIn: {
    heading: string
    user: string
    pass: string
    submit: string
    wrong: string
    /** W9. */
    locked: string
    ended: string
    accounts: string
  }
  day: {
    counts: (booked: string, free: string) => string
    /** W9. */
    unconfirmed: (n: string) => string
    previous: string
    today: string
    next: string
    print: string
    /** W9. */
    notOfficeDay: string
    findLabel: string
    find: string
    free: string
    confirmed: string
    newTag: string
    confirm: string
    cancel: string
    edit: string
    add: string
    closeTime: string
    closed: string
    /** W9: a closed row whose closure spans more than one time reopens all of it. */
    reopenTime: string
    reopenSpan: string
    cancelled: string
    /** W9. */
    cancelledByPatient: string
    footnote: string
    /** W9: the list's accessible name. */
    listLabel: (day: string) => string
  }
  /** (cr-8-T19) The day list's visits (DS-67 to DS-69), check-in linking (DS-68) and the doctors'
   *  hours (staff.fa.html#day, #checkin, #hours). Marked (proposal) where the mockup is silent. */
  visit: {
    status: {
      booked: string
      arrived: string
      in_exam: string
      seen: string
      no_show: string
    }
    /** (cr-11-T39, DS-115) Under the visit's time, once the patient is here. */
    arrivedAt: (time: string) => string
    notLinked: string
    more: string
    menuFor: (name: string) => string
    openVisitRecord: string
    /** The column headings from 64rem, and the labels of what "More" holds. */
    heads: Record<'time' | 'patient' | 'status' | 'with' | 'phone', string>
    facts: Record<
      'typed' | 'reason' | 'payment' | 'reference' | 'source' | 'referral' | 'email' | 'note',
      string
    >
    notRecorded: string
    /** The record page's visits (R70, cr-8-T20), in one line. */
    arrivedSince: (time: string) => string
    paymentNone: string
    notChecked: string
    freeTimes: (n: string, span: string, one: boolean) => string
    freeOpen: string
    /** The free times' first and last start. */
    span: (from: string, to: string) => string
    heading: (day: string) => string
    todayCount: (booked: string, here: string) => string
    key: { status: string; marks: string; notLinked: string }
    possibleSurgery: string
    stage: string
    number: string
    typedNumber: (n: string) => string
    referral: string
    doctor: string
    payment: { paid: string; part: string; unpaid: string }
    /** (bug cr-8-sit6-functional-1; R80, BA-73) the doctor's mark on the day row. */
    fee: {
      free: string
      adjust: string
      /** (change request row-fee-reason) The doctor, and their reason when there is one. */
      by: (name: string, why?: string) => string
      percent: (n: string) => string
      amount: (n: string) => string
    }
    checkIn: string
    toExam: string
    seenDo: string
    noShow: string
    backToBooked: string
    move: string
    moveTo: string
    moveDo: string
    goDate: string
    year: string
    month: string
    day: string
    doctorField: string
    allDoctors: string
    show: string
    /** (proposal; marketing; bug cr-11-sit5-accessibility-3-1) The link into one day's free times. */
    timesOf: (day: string) => string
    problems: Record<
      'not_booked' | 'already' | 'moved' | 'not_linked' | 'order' | 'taken' | 'seen',
      string
    >
    /** (cr-11-T129, R70a, DS-161; messages.md) The record an unlinked visit may belong to. */
    match: {
      likely: string
      possible: (n: string, one: boolean) => string
      none: string
      /** One record on the check-in page. */
      possibleRecord: string
      same: string
      what: Record<'number' | 'phone' | 'name', string>
      conflict: string
      link: string
      other: string
    }
    /** (cr-11-T146, BA-143; messages.md "Correcting a wrong link") {name} and {number} are the
     *  record's, and are put in by `Filled`. */
    wrong: {
      another: string
      remove: string
      question: string
      stays: string
      again: string
      cancel: string
      visit: string
      changed: string
      sameEmail: string
      checkEmail: string
      now: string
    }
    /** (cr-11-T131, BA-146, MK-93) */
    mustChange: string
    /** (cr-11-T133, R33b, BA-158; messages.md "Moving a visit") The page that moves a visit. {name},
     *  {date}, {time} and {doctor} of `done` are put in by `Filled`. */
    time: {
      title: string
      patient: string
      now: string
      reference: string
      legend: string
      before: string
      save: string
      cancel: string
      none: string
      taken: string
      done: string
    }
    // the link page (DS-68)
    linkBack: string
    linkHeading: string
    likely: string
    likelyNone: string
    matched: string
    thisOne: string
    /** (bug cr-8-sit5-functional-1; R70, 1.14.0 StaffLinkVM.arrives false) before the day it
     *  only links. */
    thisOneLink: string
    openRecord: string
    searchAgain: string
    results: string
    noneOfThese: string
    noneLead: string
    create: string
    linkProblems: Record<'already_linked' | 'not_booked' | 'seen', string> & {
      search_limited?: string
    }
    // the doctors' hours (staff.fa.html#hours)
    hoursHeading: string
    colDoctor: string
    colDays: string
    colHours: string
    colSlot: string
    colActs: string
    noHours: string
    fixed: string
    setHours: string
    editHours: string
    opens: string
    closes: string
    slot: string
    minutes: (n: string) => string
    hoursTo: (a: string, b: string) => string
    save: string
    inactive: string
    hoursNote: string
    hoursErrors: {
      hours: string
      slot_minutes: string
      /** (bug cr-8-sit5-accessibility-1, contract 1.14.0) one sentence per field, beside it. */
      opens: (day: string) => string
      closes: (day: string) => string
      required: (day: string) => string
      /** The summary names the doctor whose form was refused. */
      of: (name: string) => string
    }
    // the booking form and the confirm page (openapi 1.9.0 problems)
    routine: string
    linked: string
    patient: string
  }
  row: {
    /** (cr-2, BA-5) The language a booking or request was made in, as the office reads it; a
     *  language other than Persian is shown in bold. */
    langs: Record<Lang, string>
    abroad: string
    adult: string
    child: (age: string) => string
    /** W9: a child whose age was not given (staff bookings may leave it out). */
    childNoAge: string
    byOffice: string
    reference: (ref: string) => string
    note: string
    closedNote: string
    /** W9: a request turned into a booking. */
    booked: string
    /** W9. */
    email: string
    other: string
    /** (bug cr-8-T29-regression-3; messages.md "Reasons", R91, R94) */
    routine: string
    postOp: string
    /** (cr-11-T50, T49; BA-93) A name split at its last space by the migration. */
    nameCheck: string
    /** (cr-11-T50, BA-97) Whom the patient asked to see. */
    whom: Record<Whom, string>
  }
  requests: {
    heading: string
    days: string
    via: string
    callBy: string
    /** A request nobody has called yet. (The day list's mark is `day.newTag`.) */
    newTag: string
    called: string
    markCalled: string
    toBooking: string
    close: string
    /** (cr-11-T50; staff.*.html#requests) In the row's menu. */
    edit: string
    /** W9. */
    closedTag: string
    /** W9: R26 cause. */
    noneFree: string
    paused: string
    empty: (months: string) => string
    /** W9: pages of 50. */
    page: (n: string, of: string) => string
    previous: string
    next: string
    ways: Record<'call' | 'whatsapp' | 'email', string>
  }
  /** (cr-8-T15a) Creating a record (S44, R60, R61; staff.fa.html#new, #similar; DS-62). */
  record: {
    heading: string
    lead: string
    first: string
    last: string
    /** (cr-11-T48, DS-100) The English spelling: its closed control, two labels and hint. */
    english: { open: string; labels: readonly [string, string]; hint: string }
    tel: string
    email: string
    oneOf: string
    optional: string
    identity: string
    father: string
    nid: string
    passport: string
    passportNote: string
    nationality: string
    birth: string
    birthHint: string
    day: string
    month: string
    year: string
    months: readonly string[]
    choose: string
    sex: string
    female: string
    male: string
    contact: string
    landline: string
    lang: string
    langs: Record<Lang, string>
    province: string
    city: string
    address: string
    postal: string
    postalHint: string
    /** The contact's name in one line, where a page shows it whole. */
    emName: string
    emFirst: string
    emLast: string
    emRel: string
    emTel: string
    insurance: string
    insurer: string
    insuranceNo: string
    supp: string
    suppNo: string
    insurerOther: string
    insurerNone: string
    source: string
    refName: string
    account: string
    loginNew: string
    loginGuardian: string
    loginNone: string
    guardian: string
    guardianHint: string
    rel: string
    rels: Record<Exclude<Relationship, 'self'>, string>
    /** (cr-11-T48, MK-59) The line above the button, before and after the notice's address. */
    kept: readonly [string, string]
    submit: string
    cancel: string
    tokenReused: string
    errors: Partial<Record<string, Errors>>
    similarHeading: string
    similarWarning: string
    /** (cr-11-T129, BA-144) The new record made from a booking. */
    fromBooking: { line: string; age: (n: string) => string; number: string }
    /** (cr-11-T70, MK-70) A listed record without an email, and the second button beside it. */
    noEmail: string
    openAndAdd: string
    /** (cr-11-T129, R105, 1.27.8) At the desk the button links the visit too, and checks in on its day. */
    checkInAndAdd: string
    linkAndAdd: string
    creating: string
    matched: string
    matchedWhat: Record<PatientRowVM['matched'][number], string>
    open: string
    anyway: string
    backToForm: string
  }
  /** (cr-8-T15b) A record's head, sections, details and linked accounts (S46, S48; DS-60, DS-63;
   *  R54, R59 to R61, R65, R66; staff.fa.html#rec-details, #issue). */
  rec: {
    title: string
    sectionsLabel: string
    sections: Record<RecordSection['section'], string>
    number: string
    age: (n: string) => string
    merged: string
    allergy: string
    allergyText: string
    notSet: string
    emergency: string
    /** (cr-11-T49, BA-93, R2b) The terms of a name to check and of the English spelling. */
    name: string
    nameEn: string
    /** (cr-11-T49, R104; messages.md) Two emails that differ. */
    recordEmail: string
    accountEmail: string
    /** (cr-11-T68, MK-70; messages.md, "One patient, two emails") */
    emails: {
      both: string
      differ: string
      problems: Record<EmailProblem, string>
    }
    /** (cr-11-T49, Q8; messages.md) */
    agreement: string
    referral: string
    edit: string
    save: string
    verify: string
    linksHeading: string
    noLinks: string
    signInWith: string
    self: string
    status: Record<Exclude<LoginStatus, 'active'>, string>
    issue: string
    issueNote: string
    issueTick: string
    issueDo: string
    issueError: string
    unlink: string
    linkAnother: string
    /** (cr-11-T90, DS-145) The page that links the record to another account. */
    linkLogin: {
      heading: string
      back: (name: string) => string
      lead: (name: string) => string
      rel: (name: string) => string
      relError: (name: string) => string
      choose: string
    }
    linkDo: string
    /** (1.15.0, bug cr-8-sit7-accessibility-4) `add` named no patient login (422). */
    linkUnknown: string
    ownLogin: string
    ownLoginHint: string
    problems: Record<'self_exists' | 'already_linked' | 'token_reused', string>
  }
  /** (cr-8-T14b) The patients found (R62, DS-61; staff.fa.html#patients; F12). */
  patients: {
    heading: string
    hint: string
    withArchived: string
    create: string
    /** (cr-11-T48, DS-116) What was searched and how many were found. */
    found: (n: string, q: string, one: boolean) => string
    none: string
    /** (cr-11-T38's words) Too many searches (429); the wait is not sent. */
    limited: string
    number: string
    born: (year: string) => string
    verified: string
    unverified: string
    duplicate: string
    archived: string
    stage: string
    stages: Record<Exclude<PathwayStage, 'none'>, string>
    errors: Errors
  }
  find: {
    heading: string
    none: string
    bookings: string
    requests: string
    errors: Errors
  }
  bookingForm: {
    heading: string
    /** W9. */
    headingRequest: string
    when: string
    whenTime: string
    /** (bug cr-11-T130-techlead-1) From the one fixed time to the months. Proposed to marketing. */
    another: string
    /** (cr-11-T130, DS-163) The name of the month buttons' group. */
    month: string
    /** (cr-11-T130) Under the days: `n` is `booking.staff_months_ahead`. */
    onlyFree: (n: string) => string
    /** W9: no free time is left to choose in the month shown. */
    noFree: string
    taken: string
    /** (cr-11-T50, DS-100) */
    names: readonly [string, string]
    tel: string
    child: string
    yes: string
    no: string
    age: string
    reason: string
    /** (cr-8-T45, DS-84) The optional operation question, as on the public form. */
    op: string
    opChoices: { yes: string; no: string; unsure: string }
    note: string
    optional: string
    submit: string
    cancel: string
    errors: Partial<Record<string, Errors>>
    /** W9: the error summary heading. */
    summary: (n: string) => string
  }
  confirm: {
    cancelHeading: (name: string) => string
    noMessage: string
    callYourself: string
    /** W9: R32, the number is not Iranian. */
    abroadNumber: string
    freeLegend: string
    freeOpen: string
    freeClosed: string
    cancelYes: string
    cancelNo: string
    deleteHeading: (name: string) => string
    deleteBooking: (when: string) => string
    /** W9. */
    deleteRequest: string
    deleteYes: string
    deleteNo: string
  }
  edit: {
    booking: string
    /** W9. */
    request: string
    fixed: string
    /** W9: a request's line. */
    requestLine: (when: string, ref: string) => string
    submit: string
    cancel: string
    deleteHeading: string
    deleteLead: string
    /** W9. */
    deleteLeadRequest: string
    deleteBooking: string
    /** W9. */
    deleteRequest: string
    /** W9: a request kept with an email only. */
    telOptional: string
    errors: Partial<Record<string, Errors>>
  }
  closures: {
    heading: string
    day: string
    span: string
    whole: string
    hours: string
    from: string
    to: string
    note: string
    noteOptional: string
    submit: string
    list: string
    wholeDay: string
    range: (from: string, to: string) => string
    reopen: string
    held: (n: string) => string
    heldRest: string
    empty: string
    errors: Partial<Record<'date' | 'span' | 'from' | 'to' | 'note', Errors>>
  }
  week: {
    heading: (range: string) => string
    /** (cr-8-T14a) The week's first and last days. */
    range: (from: string, to: string) => string
    /** (cr-8-T14a) A share in per cent. */
    percent: (n: string) => string
    previous: string
    next: string
    booked: string
    ofOpen: (n: string) => string
    requests: string
    noneFree: string
    cancelled: string
    /** W9: R35. */
    abroad: string
    reason: string
    heard: string
    notSaid: string
    langLine: (byLang: Record<Lang, string>, child: string, adult: string) => string
    abroadLine: string
    abroadItem: (country: string, total: string, answered: string) => string
    /** W9. */
    abroadNone: string
    /** W9. */
    empty: string
  }
  weekdays: Record<Weekday, string>
  sources: Record<HeardFrom, string>
}

const required = 'این خانه را پر کنید.'
const unknownFa = 'این کد کشور را نمی‌شناسیم. آن را بررسی کنید.'
const unknownEn = 'We do not know this country code. Check it.'
/** (cr-11-T50) Who a booking or a request is for. */
const visitorFa = {
  ...namesFa,
  ...phoneRefusals(
    formsFa,
    'tel',
    { required: 'شمارهٔ تماس را بنویسید.', invalid: 'شمارهٔ تماس را کامل بنویسید.' },
    unknownFa,
  ),
}
/** The English spelling has no refusals of its own among the forms' words. */
const spellingEn = {
  first_en: {
    required: 'Enter the first name in English too.',
    chars: 'Use only English letters for the first name in English.',
    too_long: 'The first name in English is longer than 40 letters.',
  },
  last_en: {
    required: 'Enter the last name in English too.',
    chars: 'Use only English letters for the last name in English.',
    too_long: 'The last name in English is longer than 40 letters.',
  },
}
const visitorEn = {
  ...namesEn,
  ...spellingEn,
  ...phoneRefusals(
    formsEn,
    'tel',
    { required: 'Enter the phone number.', invalid: 'Enter the full phone number.' },
    unknownEn,
  ),
}

export const staffFa: StaffDict = {
  required,
  sep: '، ',
  when: (day, time) => `${day}، ساعت ${time}`,
  requestTabs: {
    label: 'درخواست‌ها',
    call: 'درخواست‌های تماس',
    change: 'تغییر مشخصات بیماران',
    adminOwn: 'درخواست‌های من از مدیر',
    admin: 'درخواست‌ها به مدیر',
  },
  hoursTabs: {
    label: 'برنامهٔ مطب',
    hours: 'ساعت کار پزشکان',
    closures: 'روزهای کاری',
    week: 'شمار هفته',
  },
  skip: 'رفتن به متن صفحه',
  office: (doctor) => `مطب ${doctor}`,
  staffPage: 'صفحهٔ کارکنان',
  title: 'نوبت‌های مطب',
  signOut: 'خروج',
  tabsLabel: 'بخش‌های صفحهٔ کارکنان',
  tabs: {
    day: 'نوبت‌ها',
    requests: 'درخواست‌های تماس',
    closures: 'بستن روز و ساعت',
    week: 'شمار هفته',
  },
  newCount: (n) => `${n} تازه`,
  bookingsPaused:
    'سقف نوبت‌های اینترنتی امروز پر شده است؛ تا پایان امروز در سایت نوبتی گرفته نمی‌شود.',
  done: {
    corrected: 'اصلاح ثبت شد.',
    deleted: 'نوبت و مشخصات بیمار پاک شد.',
    requestDeleted: 'درخواست و مشخصات بیمار پاک شد.',
  },
  requestsPaused: 'سقف درخواست‌های تماس امروز پر شده است؛ تا پایان امروز درخواستی از سایت نمی‌رسد.',
  failed: 'ثبت نشد.',
  failedRest: 'دوباره تلاش کنید. اگر باز هم نشد، صفحه را دوباره باز کنید.',
  offline: 'به اینترنت وصل نیستید.',
  offlineRest: 'این فهرست ممکن است تازه نباشد.',
  sending: 'در حال ثبت…',
  signIn: {
    heading: 'ورود کارکنان مطب',
    user: 'نام کاربری',
    pass: 'گذرواژه',
    submit: 'ورود',
    wrong: 'نام کاربری یا گذرواژه درست نیست. پس از پنج بار نادرست، ورود ۱۵ دقیقه بسته می‌شود.',
    locked: 'ورود به این حساب ۱۵ دقیقه بسته است. پس از آن دوباره تلاش کنید.',
    ended: 'برای ادامه دوباره وارد شوید.',
    accounts: 'حساب کاربری را مدیر سایت می‌سازد. اگر گذرواژه را فراموش کرده‌اید، به او بگویید.',
  },
  day: {
    counts: (booked, free) => `${booked}\u00a0نوبت گرفته‌شده، ${free}\u00a0نوبت خالی`,
    unconfirmed: (n) => `${n}\u00a0تأیید نشده`,
    previous: 'روز قبل',
    today: 'امروز',
    next: 'روز بعد',
    print: 'چاپ',
    notOfficeDay: 'این روز روز کاری مطب نیست و نوبتی در آن نیست.',
    findLabel: 'یافتن نوبت با کد پیگیری یا شمارهٔ موبایل',
    find: 'یافتن',
    free: 'خالی',
    confirmed: 'تأیید شده',
    newTag: 'تأیید نشده',
    confirm: 'تأیید',
    cancel: 'لغو',
    edit: 'اصلاح',
    add: 'ثبت نوبت تلفنی',
    closeTime: 'بستن این ساعت',
    closed: 'بسته',
    reopenTime: 'باز کردن این ساعت',
    reopenSpan: 'باز کردن این بازه',
    cancelled: 'لغو شده',
    cancelledByPatient: 'بیمار لغو کرد',
    footnote:
      '«تازه» یعنی هنوز کسی در مطب این نوبت را تأیید نکرده است. «تأیید» فقط نشانهٔ مطب است که نوبت دیده شده؛ پیامی برای بیمار فرستاده نمی‌شود.',
    listLabel: (day) => `ساعت‌های ${day}`,
  },
  visit: {
    status: {
      booked: 'ثبت شده',
      arrived: 'حاضر در مطب',
      in_exam: 'در حال معاینه',
      seen: 'ویزیت شد',
      no_show: 'مراجعه نکرد',
    },
    arrivedAt: (time) => `رسید ${time}`,
    notLinked: 'بدون پرونده',
    more: 'بیشتر',
    menuFor: (name) => `کارهای دیگر برای ${name}`,
    openVisitRecord: 'باز کردن پرونده',
    heads: { time: 'ساعت', patient: 'بیمار', status: 'وضعیت', with: 'با', phone: 'تلفن' },
    facts: {
      typed: 'شمارهٔ پرونده‌ای که بیمار نوشته',
      reason: 'علت',
      payment: 'پرداخت',
      reference: 'کد پیگیری',
      source: 'ثبت',
      referral: 'معرف',
      email: 'ایمیل',
      note: 'یادداشت بیمار',
    },
    notRecorded: 'ثبت نشده',
    arrivedSince: (time) => `حاضر در مطب، از ${time}`,
    paymentNone: 'پرداخت: ثبت نشده',
    notChecked: '(بررسی نشده)',
    freeTimes: (n, span) => `${n} زمان خالی (${span})`,
    freeOpen: 'باز کردن',
    span: (from, to) => `${from} تا ${to}`,
    heading: (day) => `نوبت‌های ${day}`,
    todayCount: (booked, here) => `امروز · ${booked} نوبت، ${here} نفر در مطب`,
    key: {
      status: 'وضعیت هر نوبت یک برچسب است:',
      marks: 'و فقط وقتی کاری لازم است:',
      notLinked: '(هر سه یعنی نوبت هنوز به پرونده‌ای وصل نیست)',
    },
    possibleSurgery: 'احتمال جراحی',
    stage: 'مسیر جراحی',
    number: 'شمارهٔ پرونده',
    typedNumber: (n) => `شمارهٔ پرونده‌ای که بیمار نوشته: ${n} (بررسی نشده)`,
    referral: 'معرف:',
    // (proposal)
    doctor: 'پزشک:',
    payment: { paid: 'پرداخت شد', part: 'بخشی پرداخت شد', unpaid: 'پرداخت نشد' },
    fee: {
      free: 'بدون هزینه',
      adjust: 'تغییر مبلغ ویزیت',
      by: (name, why) => (why ? `(${name}: ${why})` : `(${name})`),
      percent: (n) => `${n}٪`,
      amount: (n) => `${n} تومان`,
    },
    checkIn: 'پذیرش',
    toExam: 'رفت برای معاینه',
    seenDo: 'ویزیت شد',
    noShow: 'مراجعه نکرد',
    backToBooked: 'برگرداندن به «ثبت شده»',
    // (proposal)
    move: 'دادن به پزشک دیگر',
    // (proposal)
    moveTo: 'پزشک تازه',
    // (proposal)
    moveDo: 'جابه‌جا کن',
    goDate: 'رفتن به تاریخ',
    // (proposal)
    year: 'سال',
    // (proposal)
    month: 'ماه',
    // (proposal)
    day: 'روز',
    doctorField: 'پزشک',
    allDoctors: 'همهٔ پزشکان',
    show: 'نمایش',
    timesOf: (day) => `ساعت‌های خالی ${day}`,
    problems: {
      // (proposal)
      not_booked: 'این نوبت لغو شده است؛ چیزی تغییر نکرد.',
      // (proposal)
      already: 'این بیمار پیش‌تر پذیرش شده است؛ چیزی تغییر نکرد.',
      // (proposal; contract 1.27.12)
      moved: 'وقت این نوبت در این فاصله عوض شده است؛ چیزی ثبت نشد. وقت کنونی آن در زیر آمده است.',
      // (proposal; marketing; bug cr-11-sit5-functional-03) Said of a visit whose link was changed to
      // another record meanwhile, and of one that has none.
      not_linked:
        'چیزی تغییر نکرد: اتصال این نوبت به پرونده دیگر آن‌طور نیست که صفحه نشان می‌داد. وضعیت کنونی آن در زیر آمده است. اگر به پرونده‌ای وصل نیست، اول پروندهٔ بیمار را به آن وصل کنید.',
      // (proposal)
      seen: 'این نوبت دیگر «ویزیت شد» است؛ پروندهٔ وصل به آن عوض نمی‌شود.',
      // (proposal)
      order: 'اول «پذیرش» را بزنید؛ بیمار هنوز در مطب ثبت نشده است.',
      // (proposal)
      taken: 'این پزشک در آن ساعت نوبت دیگری دارد، یا آن ساعت کار نمی‌کند؛ نوبت جابه‌جا نشد.',
    },
    match: {
      likely: 'پروندهٔ احتمالی',
      possible: (n) => `${n} پروندهٔ ممکن`,
      none: 'پرونده‌ای پیدا نشد',
      possibleRecord: 'پروندهٔ ممکن',
      same: 'یکسان:',
      what: { number: 'شمارهٔ پرونده', phone: 'تلفن', name: 'نام' },
      conflict: 'نام و تلفن این پرونده با نوبت فرق دارد.',
      link: 'وصل کردن به این پرونده',
      other: 'یافتن یا ساختن پروندهٔ دیگر',
    },
    wrong: {
      another: 'وصل کردن به پروندهٔ دیگر',
      remove: 'برداشتن اتصال',
      question: 'اتصال این نوبت به پروندهٔ {name}، {number}، برداشته شود؟',
      stays: 'نوبت لغو نمی‌شود، ولی دیگر در صفحهٔ این بیمار دیده نمی‌شود.',
      again:
        'وضعیت این نوبت به «ثبت شده» برمی‌گردد. پس از وصل کردن به پروندهٔ درست، بیمار را دوباره پذیرش کنید.',
      cancel: 'انصراف',
      visit: 'نوبت',
      changed: 'این نوبت به پروندهٔ {name}، {number}، وصل شد.',
      sameEmail:
        'ایمیل پروندهٔ {name}، {number}، همان ایمیل این نوبت است. شاید ایمیل بیمار دیگری باشد؛ آن را بررسی کنید.',
      checkEmail: 'بررسی ایمیل پرونده',
      now: 'اکنون به این پرونده وصل است',
    },
    mustChange: 'زمان باید تغییر کند: به بیمار تلفن بزنید',
    time: {
      title: 'تغییر زمان نوبت',
      patient: 'بیمار',
      now: 'زمان فعلی',
      reference: 'کد پیگیری',
      legend: 'روز و ساعت تازه',
      before:
        'کد پیگیری همان می‌ماند. پیامی برای بیمار فرستاده نمی‌شود؛ زمان تازه را تلفنی به او بگویید.',
      save: 'ثبت زمان تازه',
      cancel: 'انصراف',
      none: 'یک زمان انتخاب کنید.',
      taken: 'این زمان چند لحظه پیش گرفته شد. نوبت منتقل نشد؛ زمان دیگری انتخاب کنید.',
      done: 'نوبت {name} به {date}، ساعت {time}، با {doctor} منتقل شد. کد پیگیری همان است. پیامی برای بیمار فرستاده نمی‌شود؛ به او تلفن بزنید.',
    },
    linkBack: 'نوبت‌های امروز',
    linkHeading: 'این نوبت به پروندهٔ کدام بیمار مربوط است؟',
    likely: 'پرونده‌های مشابه',
    likelyNone: 'بیماری با این مشخصات پیدا نشد.',
    matched: 'مشابه در:',
    thisOne: 'همین بیمار است: پذیرش',
    // (proposal)
    thisOneLink: 'همین بیمار است: وصل به پرونده',
    openRecord: 'دیدن پرونده',
    searchAgain: 'جست‌وجوی دیگر',
    // (proposal)
    results: 'نتیجهٔ جست‌وجو',
    noneOfThese: 'هیچ‌کدام نیست؟',
    noneLead:
      'برای این بیمار پروندهٔ تازه بسازید؛ نام، شمارهٔ تلفن و ایمیل از نوبت برداشته می‌شود و می‌توانید هر کدام را تغییر دهید.',
    create: 'ساختن پروندهٔ تازه',
    linkProblems: {
      // (proposal)
      already_linked: 'این نوبت پیش‌تر به پرونده‌ای وصل شده است.',
      // (proposal)
      not_booked: 'این نوبت لغو شده است و پذیرش نمی‌شود.',
      // (proposal)
      seen: 'این نوبت دیگر «ویزیت شد» است؛ پروندهٔ وصل به آن عوض نمی‌شود.',
    },
    hoursHeading: 'ساعت کار پزشکان',
    colDoctor: 'پزشک',
    colDays: 'روزها',
    colHours: 'ساعت',
    colSlot: 'هر نوبت',
    colActs: 'کارها',
    noHours: 'ساعتی ثبت نشده است؛ نوبتی برای او پیشنهاد نمی‌شود.',
    // (proposal)
    fixed: 'ساعت‌های تنظیم‌شدهٔ مطب؛ از این صفحه تغییر نمی‌کند.',
    setHours: 'ثبت ساعت کار',
    editHours: 'اصلاح',
    // (proposal)
    opens: 'از',
    // (proposal)
    closes: 'تا',
    // (proposal)
    slot: 'مدت هر نوبت (دقیقه)',
    minutes: (n) => `${n} دقیقه`,
    hoursTo: (a, b) => `${a} تا ${b}`,
    // (proposal)
    save: 'ثبت ساعت‌ها',
    // (proposal)
    inactive: 'غیرفعال',
    hoursNote:
      'علت «عینک، لنز تماسی یا معاینهٔ معمول چشم» فقط نوبت‌های بینایی‌سنج را پیشنهاد می‌کند؛ تا وقتی ساعتی برای او ثبت نشده، بیمار شمارهٔ مطب را می‌بیند. نوبتی را می‌توان در همان ساعت به پزشک دیگری داد، اگر آن ساعتِ او خالی باشد.',
    hoursErrors: {
      // (proposal)
      hours: 'ساعت را به شکل ۱۶:۰۰ بنویسید؛ «از» و «تا» هر دو با هم.',
      // (proposal)
      slot_minutes:
        'مدت هر نوبت باید ۱۰ تا ۱۲۰ دقیقه باشد و ۶۰ بر آن بخش‌پذیر باشد، یا مضربی از ۶۰.',
      // (proposal)
      opens: (day) => `${day}، «از»: ساعت را به شکل ۱۶:۰۰ بنویسید.`,
      // (proposal)
      closes: (day) => `${day}، «تا»: ساعت را به شکل ۱۶:۰۰ و دیرتر از «از» بنویسید.`,
      // (proposal)
      required: (day) => `${day}: «از» و «تا» را هر دو بنویسید، یا هر دو را خالی بگذارید.`,
      // (proposal)
      of: (name) => `ساعت کار ${name}`,
    },
    // (proposal)
    routine:
      'نوبت «عینک، لنز تماسی یا معاینهٔ معمول چشم» با دکتر فردوسی گرفته نمی‌شود؛ پزشک دیگری را انتخاب کنید.',
    // (proposal)
    linked: 'این نوبت به پرونده‌ای وصل است و پاک نمی‌شود؛ می‌توانید آن را لغو کنید.',
    // (proposal)
    patient: 'بیمار:',
  },
  row: {
    langs: { fa: 'فارسی', en: 'انگلیسی', ar: 'عربی', tg: 'تاجیکی' },
    abroad: 'از خارج از ایران',
    adult: 'بزرگسال',
    child: (age) => `کودک، ${age} ساله`,
    childNoAge: 'کودک',
    byOffice: 'ثبت در مطب',
    reference: (ref) => `کد ${ref}`,
    note: 'یادداشت بیمار:',
    closedNote: 'یادداشت:',
    booked: 'به نوبت تبدیل شد',
    email: 'ایمیل:',
    other: 'مورد دیگر',
    routine: 'عینک، لنز تماسی یا معاینهٔ معمول چشم',
    postOp: 'معاینهٔ پس از عمل با دکتر فردوسی',
    nameCheck: 'نام را بررسی کنید', // for marketing
    whom: { doctor: formsFa.whom.doctor.name, optometrist: formsFa.whom.optometrist.name },
  },
  requests: {
    heading: 'درخواست‌های تماس',
    days: 'روزهای بهتر:',
    via: 'راه تماس:',
    callBy: 'تماس تا:',
    newTag: 'تازه',
    called: 'تماس گرفته شد',
    markCalled: 'تماس گرفته شد',
    toBooking: 'تبدیل به نوبت',
    close: 'بستن درخواست',
    edit: 'اصلاح درخواست',
    closedTag: 'بسته شد',
    noneFree: 'نوبت خالی نبود',
    paused: 'نوبت‌گیری سایت بسته بود',
    empty: (months) =>
      `درخواست تازه‌ای نیست. درخواست‌های بسته‌شده ${months} ماه نگه داشته می‌شوند.`,
    page: (n, of) => `صفحهٔ ${n} از ${of}`,
    previous: 'صفحهٔ قبل',
    next: 'صفحهٔ بعد',
    ways: { call: 'تلفن', whatsapp: 'واتس‌اپ', email: 'ایمیل' },
  },
  record: {
    heading: 'ساختن پروندهٔ تازه',
    lead: 'فقط نام، نام خانوادگی و یکی از شمارهٔ موبایل یا ایمیل لازم است. بقیه را هر وقت بیمار گفت کامل کنید.',
    first: 'نام',
    last: 'نام خانوادگی',
    english: {
      open: 'افزودن نام به انگلیسی (اختیاری)',
      labels: ['نام به انگلیسی', 'نام خانوادگی به انگلیسی'],
      hint: 'اگر گذرنامه دارید، مثل گذرنامه بنویسید. اگر ندارید، خالی بگذارید.',
    },
    tel: 'شمارهٔ موبایل',
    email: 'ایمیل',
    oneOf: 'دست‌کم یکی از این دو.',
    optional: '(اختیاری)',
    identity: 'هویت',
    father: 'نام پدر',
    nid: 'کد ملی',
    passport: 'شمارهٔ گذرنامه',
    passportNote: '(بیمار خارجی)',
    nationality: 'ملیت',
    birth: 'تاریخ تولد',
    birthHint: 'سال، ماه، روز',
    day: 'روز',
    month: 'ماه',
    year: 'سال',
    months: [
      'فروردین',
      'اردیبهشت',
      'خرداد',
      'تیر',
      'مرداد',
      'شهریور',
      'مهر',
      'آبان',
      'آذر',
      'دی',
      'بهمن',
      'اسفند',
    ],
    choose: 'انتخاب کنید',
    sex: 'جنسیت',
    female: 'زن',
    male: 'مرد',
    contact: 'تماس و نشانی',
    landline: 'تلفن ثابت',
    lang: 'زبان',
    langs: { fa: 'فارسی', en: 'انگلیسی', ar: 'عربی', tg: 'تاجیکی' },
    province: 'استان',
    city: 'شهر',
    address: 'نشانی',
    postal: 'کد پستی',
    postalHint: '۱۰ رقم',
    emName: 'تماس ضروری: نام',
    emFirst: 'تماس ضروری: نام',
    emLast: 'تماس ضروری: نام خانوادگی',
    emRel: 'نسبت',
    emTel: 'تماس ضروری: شماره',
    insurance: 'بیمه و معرف',
    insurer: 'بیمهٔ پایه',
    insuranceNo: 'شمارهٔ بیمه',
    supp: 'بیمهٔ تکمیلی',
    suppNo: 'شمارهٔ بیمه‌نامهٔ تکمیلی',
    insurerOther: 'بیمهٔ دیگر',
    insurerNone: 'ندارد',
    source: 'معرف',
    refName: 'نام پزشک یا بینایی‌سنج',
    account: 'حساب صفحهٔ بیمار',
    loginNew: 'برای این بیمار حساب تازه ساخته شود (رمز یک‌بارمصرف را به او می‌دهید)',
    loginGuardian: 'به حساب ولی یا همراه وصل شود (برای کودک)',
    loginNone: 'فعلاً بدون حساب',
    guardian: 'شمارهٔ پرونده یا ایمیل حساب ولی',
    guardianHint: 'فقط وقتی «به حساب ولی وصل شود» انتخاب شده است.',
    rel: 'نسبت ولی با بیمار',
    rels: {
      mother: 'مادر',
      father: 'پدر',
      guardian: 'سرپرست',
      spouse: 'همسر',
      child: 'فرزند',
      other: 'دیگر',
    },
    kept: [
      'این مشخصات در پروندهٔ بیمار در مطب نگه داشته می‌شود. اگر بیمار پرسید، متن کامل در',
      'است.',
    ],
    submit: 'ساختن پرونده',
    cancel: 'انصراف',
    tokenReused: 'این فرم یک بار فرستاده شده است. پرونده را در جست‌وجو پیدا کنید.', // W9
    errors: {
      ...namesFa,
      // (cr-11-T48) The summary names whose name is missing.
      em_first: { ...namesFa.first, required: 'نام تماس ضروری را بنویسید.' },
      em_last: { ...namesFa.last, required: 'نام خانوادگی تماس ضروری را بنویسید.' },
      ...phoneRefusals(
        formsFa,
        'tel',
        {
          required: 'شمارهٔ موبایل یا ایمیل را بنویسید؛ یکی کافی است.',
          invalid: 'شمارهٔ موبایل را کامل بنویسید؛ مثل ۰۹۱۲۰۰۰۱۲۳۴.',
        },
        unknownFa,
      ),
      email: {
        required: 'شمارهٔ موبایل یا ایمیل را بنویسید؛ یکی کافی است.',
        invalid: 'نشانی ایمیل را کامل بنویسید.',
      },
      nid: {
        invalid: 'این کد ملی درست نیست. ۱۰ رقم را دوباره ببینید.',
        checksum: 'این کد ملی درست نیست. ۱۰ رقم را دوباره ببینید.',
      },
      passport: { invalid: 'شمارهٔ گذرنامه فقط حرف لاتین و رقم دارد.' }, // W9
      birth: { invalid: 'این تاریخ وجود ندارد. روز، ماه و سال را دوباره ببینید.' }, // W9
      ...phoneRefusals(
        formsFa,
        'landline',
        { invalid: 'تلفن ثابت را با کد شهر بنویسید.' }, // W9
        unknownFa,
      ),
      postal: { invalid: 'کد پستی ۱۰ رقم است.' }, // W9
      ...phoneRefusals(
        formsFa,
        'em_tel',
        { invalid: 'شمارهٔ تماس ضروری را کامل بنویسید.' }, // W9
        unknownFa,
      ),
      guardian: {
        required: 'شمارهٔ پرونده یا ایمیل حساب ولی را بنویسید.', // W9
        // (cr-9-T4, bug cr-8-audience-1-p3-1; WCAG 3.3.1, 3.3.3) names the field and what to do
        invalid:
          'حساب ولی: هیچ حساب بیماری با این شمارهٔ پرونده یا ایمیل نیست. آن را دوباره ببینید، یا برای بیمار حساب تازه بسازید.',
      },
    },
    similarHeading: 'بیماری با مشخصات مشابه هست',
    similarWarning:
      'بیماری با مشخصات مشابه هست. پیش از ساختن پروندهٔ تازه، بررسی کنید که همین فرد نباشد.',
    creating: 'پرونده‌ای که می‌خواهید بسازید:',
    matched: 'مشابه در:',
    matchedWhat: {
      name: 'نام',
      tel: 'شمارهٔ تلفن',
      landline: 'تلفن ثابت',
      email: 'ایمیل',
      nid: 'کد ملی',
      passport: 'شمارهٔ گذرنامه',
      number_hint: 'شمارهٔ پرونده',
    },
    open: 'همین بیمار است: باز کردن پرونده',
    noEmail: 'ایمیل: ثبت نشده',
    openAndAdd: 'باز کردن پرونده و افزودن ایمیل',
    // (proposal)
    checkInAndAdd: 'همین بیمار است: پذیرش و افزودن ایمیل',
    // (proposal)
    linkAndAdd: 'همین بیمار است: وصل به پرونده و افزودن ایمیل',
    fromBooking: {
      line: 'این فرم با اطلاعات نوبت بیمار پر شده است. می‌توانید هر کدام را تغییر دهید؛ خود نوبت تغییر نمی‌کند.',
      age: (n) => `سنی که هنگام گرفتن نوبت نوشته شد: ${n} سال`,
      // (proposal)
      number: 'پروندهٔ تازه شمارهٔ خودش را می‌گیرد.',
    },
    anyway: 'فرد دیگری است: ساختن پروندهٔ تازه',
    backToForm: 'بازگشت به فرم',
  },
  rec: {
    title: 'پرونده',
    sectionsLabel: 'بخش‌های پرونده',
    sections: {
      details: 'مشخصات',
      care: 'یادداشت کادر درمان',
      private: 'یادداشت خصوصی',
      messages: 'پیام به همکار',
      talk: 'برای بیمار',
      visits: 'نوبت‌ها و پرداخت',
      path: 'مسیر جراحی',
      links: 'حساب‌ها', // W9
    },
    number: 'شمارهٔ پرونده',
    age: (n) => `${n} ساله`,
    merged: 'شمارهٔ پیشین:', // W9
    allergy: 'حساسیت:',
    allergyText: 'در یادداشت‌های کادر درمان ثبت شده است.', // W9
    notSet: 'ثبت نشده',
    emergency: 'تماس ضروری',
    name: 'نام و نام خانوادگی',
    nameEn: 'نام به انگلیسی',
    recordEmail: 'ایمیل پرونده',
    accountEmail: 'ایمیل حساب',
    emails: {
      both: 'استفاده از این برای هر دو',
      differ:
        'دو ایمیل متفاوت ثبت شده است. از بیمار بپرسید کدام را به کار می‌برد و همان را انتخاب کنید. تا آن وقت، ورود با ایمیل حساب یا شمارهٔ پرونده است.',
      problems: {
        email_changed:
          'این ایمیل در این فاصله تغییر کرده است. صفحه را تازه کنید و دوباره بررسی کنید.',
        email_in_use:
          'حساب دیگری این ایمیل را دارد؛ برای همین نمی‌توان آن را برای این حساب ثبت کرد.',
        has_email: 'این ایمیل از قبل در این پرونده ثبت شده است.',
      },
    },
    agreement: 'موافقت بیمار',
    referral: 'معرف',
    edit: 'اصلاح مشخصات',
    save: 'ثبت اصلاح',
    verify: 'مشخصات بررسی شد',
    linksHeading: 'حساب‌های وصل به این پرونده',
    noLinks: 'هیچ حسابی به این پرونده وصل نیست.', // W9
    signInWith: 'ورود با',
    self: 'خودش',
    status: {
      must_change: 'باید رمز را عوض کند',
      locked: 'بسته موقت (رمز نادرست)',
      disabled: 'بسته شده',
    },
    issue: 'رمز یک‌بارمصرف تازه',
    issueNote:
      'رمز فعلی این حساب از کار می‌افتد و هر جا باز مانده باشد بسته می‌شود. پیامک یا ایمیلی فرستاده نمی‌شود؛ رمز را خودتان به بیمار می‌دهید.',
    issueTick: 'بررسی کردم که درخواست‌کننده خود بیمار یا ولی اوست.',
    issueDo: 'ساختن رمز یک‌بارمصرف',
    issueError: 'پیش از ساختن رمز، بررسی کنید چه کسی درخواست کرده و تیک را بزنید.', // W9
    unlink: 'جدا کردن',
    linkAnother: 'وصل کردن به حسابی دیگر',
    linkLogin: {
      heading: 'وصل کردن این پرونده به حسابی دیگر',
      back: (name) => `مشخصات ${name}`,
      lead: (name) =>
        `این پرونده را به حساب کدام بیمار وصل می‌کنید؟ او با شماره و رمز خودش وارد می‌شود و پروندهٔ ${name} را هم می‌بیند.`,
      rel: (name) => `نسبت او با ${name}`,
      relError: (name) => `نسبت او با ${name} را انتخاب کنید.`,
      // (proposal)
      choose: 'صاحب حساب را از فهرست انتخاب کنید.',
    },
    linkDo: 'وصل کردن', // W9
    linkUnknown: 'هیچ حساب بیماری این شمارهٔ پرونده یا ایمیل را ندارد.',
    ownLogin: 'ساختن حساب برای خود بیمار',
    ownLoginHint: 'شمارهٔ پرونده نام کاربری او می‌شود و رمز یک‌بارمصرف را به او می‌دهید.', // W9
    problems: {
      self_exists: 'این پرونده یا این حساب از پیش حساب خود بیمار را دارد.', // W9
      already_linked: 'این حساب از پیش به این پرونده وصل است.', // W9
      token_reused: 'این فرم یک بار فرستاده شده است. فهرست زیر را ببینید.', // W9
    },
  },
  patients: {
    heading: 'بیماران',
    hint: 'ایمیل و کد ملی هم پیدا می‌شود.',
    withArchived: 'بایگانی‌شده‌ها هم',
    create: 'ساختن پروندهٔ تازه',
    found: (n, q) => `${n} بیمار برای «${q}»`,
    none: 'بیماری با این مشخصات پیدا نشد.',
    limited:
      'در زمان کوتاهی جست‌وجوهای زیادی انجام شده است؛ لطفاً یک دقیقهٔ دیگر دوباره جست‌وجو کنید.',
    number: 'شمارهٔ پرونده',
    born: (year) => `متولد ${year}`,
    verified: 'مشخصات بررسی شده',
    unverified: 'بررسی نشده',
    duplicate: 'شاید تکراری',
    archived: 'بایگانی شده',
    stage: 'مسیر جراحی',
    stages: {
      consultation: 'مشاوره',
      recommended: 'جراحی پیشنهاد شد',
      surgery_booked: 'تاریخ جراحی تعیین شد',
      operated: 'عمل انجام شد',
      follow_up_done: 'پایان مسیر',
    },
    errors: {
      required: 'نام، شمارهٔ تلفن یا شمارهٔ پرونده را بنویسید.', // W9
      too_short: 'دست‌کم دو حرف یا رقم بنویسید.', // W9
      too_long: 'این متن برای جست‌وجو بلند است.', // W9
    },
  },
  find: {
    heading: 'یافتن نوبت',
    none: 'نوبتی با این کد یا شماره پیدا نشد.',
    bookings: 'نوبت‌ها',
    requests: 'درخواست‌ها',
    errors: {
      required: 'کد پیگیری یا شمارهٔ موبایل را بنویسید.',
      invalid: 'کد پیگیری هشت رقم است؛ شمارهٔ موبایل را کامل بنویسید.',
      too_long: 'کد پیگیری هشت رقم است؛ شمارهٔ موبایل را کامل بنویسید.',
    },
  },
  bookingForm: {
    heading: 'ثبت نوبت تلفنی',
    headingRequest: 'تبدیل درخواست به نوبت',
    when: 'روز و ساعت',
    whenTime: 'ساعت',
    another: 'انتخاب روز یا ساعت دیگر',
    month: 'ماه',
    onlyFree: (n) => `فقط ساعت‌های خالی در فهرست هستند. تا ${n} ماه دیگر می‌توانید نوبت ثبت کنید.`,
    noFree: 'ساعت خالی‌ای نمانده است. ماه دیگری را انتخاب کنید.',
    taken: 'این ساعت چند لحظه پیش گرفته شد. ساعت دیگری انتخاب کنید.',
    names: formsFa.person.patient,
    tel: 'شمارهٔ تماس',
    child: 'این نوبت برای کودک است؟',
    yes: 'بله',
    no: 'خیر',
    age: 'سن کودک',
    reason: 'علت مراجعه',
    op: 'پزشکی گفته است که شاید به عمل نیاز باشد؟',
    opChoices: { yes: 'بله', no: 'خیر', unsure: 'مطمئن نیستم' },
    note: 'یادداشت',
    optional: '(اختیاری)',
    submit: 'ثبت نوبت',
    cancel: 'انصراف',
    errors: {
      slot: { required: 'یک ساعت خالی انتخاب کنید.', invalid: 'یک ساعت خالی انتخاب کنید.' },
      ...visitorFa,
      child: { required: 'بنویسید این نوبت برای کودک است یا نه.' },
      age: { required: 'سن کودک را به سال بنویسید.', invalid: 'سن کودک را به سال بنویسید.' },
      reason: { required: 'علت مراجعه را انتخاب کنید.', invalid: 'علت مراجعه را انتخاب کنید.' },
      note: { too_long: 'یادداشت بیش از ۳۰۰ حرف است.' },
    },
    summary: (n) => `${n} مورد را کامل کنید`,
  },
  confirm: {
    cancelHeading: (name) => `لغو نوبت ${name}`,
    noMessage: 'پیامی برای بیمار فرستاده نمی‌شود.',
    callYourself: 'خودتان با او تماس بگیرید:',
    abroadNumber: 'این شماره از خارج از ایران است.',
    freeLegend: 'با این ساعت چه شود؟',
    freeOpen: 'دوباره برای نوبت باز شود',
    freeClosed: 'بسته بماند',
    cancelYes: 'لغو نوبت',
    cancelNo: 'نوبت بماند',
    deleteHeading: (name) => `مشخصات ${name} پاک شود؟`,
    deleteBooking: (when) =>
      `نوبت ${when} لغو می‌شود و ساعت دوباره باز می‌شود. این کار برگشت ندارد.`,
    deleteRequest: 'درخواست و مشخصات بیمار از همهٔ فهرست‌ها پاک می‌شود. این کار برگشت ندارد.',
    deleteYes: 'پاک شود',
    deleteNo: 'بماند',
  },
  edit: {
    booking: 'اصلاح مشخصات نوبت',
    request: 'اصلاح مشخصات درخواست',
    fixed: 'زمان و کد پیگیری در این‌جا تغییر نمی‌کند.',
    requestLine: (when, ref) => `درخواست ${when}، کد ${ref}.`,
    submit: 'ثبت اصلاح',
    cancel: 'انصراف',
    deleteHeading: 'پاک‌کردن مشخصات بیمار',
    deleteLead:
      'وقتی بیمار می‌خواهد اطلاعاتش پاک شود. نوبت لغو می‌شود، ساعت دوباره برای نوبت باز می‌شود و نام، شماره و یادداشت بیمار از همهٔ فهرست‌ها و از «پیگیری نوبت» پاک می‌شود.',
    deleteLeadRequest:
      'وقتی بیمار می‌خواهد اطلاعاتش پاک شود. درخواست و نام، شماره و یادداشت بیمار از همهٔ فهرست‌ها پاک می‌شود.',
    deleteBooking: 'پاک‌کردن این نوبت و مشخصات بیمار',
    deleteRequest: 'پاک‌کردن این درخواست و مشخصات بیمار',
    telOptional: '(اگر بیمار ایمیل داده است، اختیاری)',
    errors: {
      ...visitorFa,
      child: { required: 'بنویسید این نوبت برای کودک است یا نه.' },
      age: { required: 'سن کودک را به سال بنویسید.', invalid: 'سن کودک را به سال بنویسید.' },
      note: { too_long: 'یادداشت بیش از ۳۰۰ حرف است.' },
    },
  },
  closures: {
    heading: 'بستن روز یا ساعت',
    day: 'روز',
    span: 'چه مدت؟',
    whole: 'همهٔ روز',
    hours: 'چند ساعت',
    from: 'از ساعت',
    to: 'تا ساعت',
    note: 'یادداشت',
    noteOptional: '(اختیاری؛ فقط کارکنان می‌بینند)',
    submit: 'بستن این بازه',
    list: 'بازه‌های بسته',
    wholeDay: 'همهٔ روز',
    range: (from, to) => `${from} تا ${to}`,
    reopen: 'باز کردن',
    held: (n) => `در این بازه ${n} نوبت هست.`,
    heldRest: 'بستن، نوبت‌ها را لغو نمی‌کند. هر کدام را جدا لغو کنید و با بیمار تماس بگیرید.',
    empty: 'هیچ روز یا ساعتی بسته نیست.',
    errors: {
      date: { required: 'روز را انتخاب کنید.', invalid: 'روزی از امروز به بعد انتخاب کنید.' },
      span: { required: 'بنویسید همهٔ روز بسته شود یا چند ساعت.' },
      from: {
        required: 'ساعت شروع را انتخاب کنید.',
        invalid: 'ساعتی از ساعت‌های مطب انتخاب کنید.',
      },
      to: {
        required: 'ساعت پایان را انتخاب کنید.',
        invalid: 'ساعت پایان باید بعد از ساعت شروع و در ساعت‌های مطب باشد.',
      },
      note: { too_long: 'یادداشت بیش از ۱۲۰ حرف است.' },
    },
  },
  week: {
    heading: (range) => `شمار هفتهٔ ${range}`,
    range: (from, to) => `${from} تا ${to}`,
    percent: (n) => `${n}٪`,
    previous: 'هفتهٔ قبل',
    next: 'هفتهٔ بعد',
    booked: 'نوبت‌های گرفته‌شده',
    ofOpen: (n) => `از ${n} نوبتِ باز`,
    requests: 'درخواست تماس',
    noneFree: 'درخواست چون نوبت خالی نبود',
    cancelled: 'لغو شده',
    abroad: 'نوبت از خارج از ایران',
    reason: 'علت مراجعه',
    heard: 'چطور آشنا شدند',
    notSaid: 'نگفته‌اند',
    langLine: (l, child, adult) =>
      `زبان: فارسی ${l.fa}، انگلیسی ${l.en}، عربی ${l.ar}، تاجیکی ${l.tg}. کودک ${child}، بزرگسال ${adult}.`,
    abroadLine: 'درخواست از خارج از ایران:',
    abroadItem: (country, total, answered) => `${country} ${total} (پاسخ داده شده ${answered})`,
    abroadNone: 'درخواستی از خارج از ایران نبود.',
    empty: 'در این هفته نوبت، درخواست یا لغوی ثبت نشده است.',
  },
  weekdays: {
    sat: 'شنبه',
    sun: 'یکشنبه',
    mon: 'دوشنبه',
    tue: 'سه‌شنبه',
    wed: 'چهارشنبه',
    thu: 'پنجشنبه',
    fri: 'جمعه',
  },
  sources: {
    acquaintance: 'آشنا یا بیمار قبلی',
    doctor: 'پزشک دیگر',
    search: 'جست‌وجو در گوگل',
    hospital: 'بیمارستان',
    'booking-site': 'سایت نوبت‌دهی',
    instagram: 'اینستاگرام',
    map: 'نقشه',
    other: 'مورد دیگر',
  },
}

/** (cr-8-T14a) The English staff pages. Words from mockups/staff.en.html, design-spec "(cr-8)
 *  The portal" and content/messages.md are used as written (marked M). Every other string is a
 *  plain rendering of the Persian one beside it, for marketing to confirm or replace: they are
 *  listed in build/cr-8/cycle-4-frontend-developer.md, "Words missing from content/messages.md". */
export const staffEn: StaffDict = {
  required: 'Fill in this field.',
  sep: ', ',
  when: (day, time) => `${day}, ${time}`,
  requestTabs: {
    label: 'Requests', // M
    call: 'Call requests',
    change: 'Patient details changes',
    adminOwn: 'My requests to the admin',
    admin: 'Requests to the admin',
  },
  hoursTabs: {
    label: 'Office hours', // M
    hours: 'Doctors’ hours',
    closures: 'Working days',
    week: 'Weekly figures',
  },
  skip: 'Skip to the page content', // M
  office: (doctor) => `Office of ${doctor}`, // M
  staffPage: 'Staff page',
  title: 'Office visits',
  signOut: 'Sign out', // M
  tabsLabel: 'Staff page sections', // M
  tabs: {
    day: 'Visits', // M
    requests: 'Call requests',
    closures: 'Close days and times',
    week: 'Weekly figures',
  },
  newCount: (n) => `${n} new`,
  bookingsPaused:
    'Today’s limit of online bookings has been reached; the site takes no more bookings until the end of today.',
  requestsPaused:
    'Today’s limit of call requests has been reached; no more requests come from the site until the end of today.',
  // W13: plain renderings of the design's Persian sentences, for marketing to confirm or replace.
  done: {
    corrected: 'Your changes are saved.', // for marketing (W13)
    deleted: 'The booking and the patient’s details are deleted.', // for marketing (W13)
    requestDeleted: 'The request and the patient’s details are deleted.', // for marketing (W13)
  },
  failed: 'Not saved.',
  failedRest: 'Try again. If it still does not work, open the page again.',
  offline: 'You are not connected to the internet.',
  offlineRest: 'This list may not be up to date.',
  sending: 'Saving…',
  signIn: {
    heading: 'Office staff sign-in',
    user: 'Username',
    pass: 'Password',
    submit: 'Sign in',
    wrong:
      'The username or password is not correct. After five wrong tries, sign-in is closed for 15 minutes.',
    locked: 'Sign-in to this account is closed for 15 minutes. Try again after that.',
    ended: 'Sign in again to continue.',
    accounts:
      'The admin creates accounts. If you have forgotten your password, ask the admin for a new one.',
  },
  day: {
    counts: (booked, free) => `${booked}\u00a0booked, ${free}\u00a0open`,
    unconfirmed: (n) => `${n}\u00a0not confirmed`,
    previous: 'Previous day', // M
    today: 'Today', // M
    next: 'Next day', // M
    print: 'Print', // M
    notOfficeDay: 'This day is not an office day and has no bookings.',
    findLabel: 'Find a booking by reference or mobile number',
    find: 'Find', // M
    free: 'Open', // M (MK-35: not "Free")
    confirmed: 'Confirmed',
    newTag: 'Not confirmed yet', // M
    confirm: 'Confirm', // M
    cancel: 'Cancel', // M
    edit: 'Correct', // M
    add: 'Enter a phone booking', // M
    closeTime: 'Close this time', // M
    closed: 'Closed',
    reopenTime: 'Open this time again',
    reopenSpan: 'Reopen this period',
    cancelled: 'Cancelled', // M
    cancelledByPatient: 'Cancelled by the patient',
    footnote:
      '“New” means no one at the office has confirmed this booking yet. “Confirm” is only the office’s mark that the booking was seen; no message is sent to the patient.',
    listLabel: (day) => `Times on ${day}`,
  },
  visit: {
    status: {
      booked: 'Booked',
      arrived: 'In the office',
      in_exam: 'In examination',
      seen: 'Seen',
      no_show: 'Did not attend',
    },
    arrivedAt: (time) => `arrived ${time}`,
    notLinked: 'No record yet',
    more: 'More',
    menuFor: (name) => `More for ${name}`,
    openVisitRecord: 'Open the record',
    heads: { time: 'Time', patient: 'Patient', status: 'Status', with: 'With', phone: 'Phone' },
    facts: {
      typed: 'Patient number the patient typed',
      reason: 'Reason',
      payment: 'Payment',
      reference: 'Reference',
      source: 'Source',
      referral: 'Referred by',
      email: 'Email',
      note: 'Patient’s note',
    },
    notRecorded: 'Not recorded',
    arrivedSince: (time) => `Arrived, since ${time}`,
    paymentNone: 'Payment: not recorded',
    notChecked: '(not checked)',
    freeTimes: (n, span, one) => (one ? `1 open time (${span})` : `${n} open times (${span})`),
    // MK-35 refuses the design's word for them: "Open", as `day.free`; so the action is "show".
    freeOpen: 'show',
    span: (from, to) => `${from} to ${to}`,
    heading: (day) => `Visits on ${day}`,
    todayCount: (booked, here) => `Today · ${booked} booked, ${here} in the office`,
    key: {
      status: 'Each visit has one status tag:',
      marks: 'and only when something is needed:',
      notLinked: '(all three mean the visit is not linked to a record yet)',
    },
    possibleSurgery: 'Possible operation',
    stage: 'Surgical pathway',
    number: 'Patient number',
    typedNumber: (n) => `Patient number the patient typed: ${n} (not checked)`,
    referral: 'Referred by:',
    // (proposal)
    doctor: 'Doctor:',
    payment: { paid: 'Paid', part: 'Partly paid', unpaid: 'Not paid' },
    fee: {
      free: 'No charge',
      adjust: 'Fee adjusted',
      by: (name, why) => (why ? `(${name}: ${why})` : `(${name})`),
      percent: (n) => `${n}%`,
      amount: (n) => `${n} toman`,
    },
    checkIn: 'Check in',
    toExam: 'Start examination',
    seenDo: 'Seen',
    noShow: 'Did not attend',
    backToBooked: 'Back to “Booked”',
    // (proposal)
    move: 'Move to another doctor',
    // (proposal)
    moveTo: 'New doctor',
    // (proposal)
    moveDo: 'Move',
    goDate: 'Go to date',
    // (proposal)
    year: 'Year',
    // (proposal)
    month: 'Month',
    // (proposal)
    day: 'Day',
    doctorField: 'Doctor',
    allDoctors: 'All doctors',
    show: 'Show',
    timesOf: (day) => `Free times on ${day}`,
    problems: {
      // (proposal)
      not_booked: 'This booking is cancelled. Nothing was changed.',
      // (proposal)
      already: 'This patient has already been checked in. Nothing was changed.',
      // (proposal; contract 1.27.12)
      moved:
        'The time of this visit was changed meanwhile. Nothing was saved; its time now is below.',
      // (proposal; marketing) as the Persian
      not_linked:
        'Nothing was changed: this visit’s link to a record is no longer as the page showed it. The visit as it is now is below. If it is not linked to a record, link it to the patient’s record first.',
      // (proposal)
      seen: 'This visit is already “seen”. Its record can no longer be changed.',
      // (proposal)
      order: 'Press “Check in” first: the patient is not yet recorded as in the office.',
      // (proposal)
      taken:
        'That doctor has another booking at this time, or does not work then. The booking was not moved.',
    },
    // (proposal)
    match: {
      likely: 'Likely record',
      possible: (n, one) => `${n} possible ${one ? 'record' : 'records'}`,
      none: 'No record found',
      possibleRecord: 'Possible record',
      same: 'Matches:',
      what: { number: 'patient number', phone: 'phone', name: 'name' },
      conflict: 'The name and phone on this record differ from the visit.',
      link: 'Link to this record',
      other: 'Find another or create one',
    },
    wrong: {
      another: 'Link to another record',
      remove: 'Remove the link',
      question: 'Remove the link between this visit and the record of {name}, {number}?',
      stays: 'The visit is not cancelled, but it no longer shows on this patient’s page.',
      again:
        'This visit goes back to “Booked”. After linking it to the right record, check the patient in again.',
      cancel: 'Cancel',
      visit: 'Visit',
      changed: 'This visit is now linked to the record of {name}, {number}.',
      sameEmail:
        'The record of {name}, {number}, has the same email as this visit. It may be another patient’s email: check it.',
      checkEmail: 'Check the email on the record',
      now: 'Linked to this record now',
    },
    mustChange: 'Time must change: phone the patient',
    time: {
      title: 'Change the time of the visit',
      patient: 'Patient',
      now: 'Current time',
      reference: 'Reference',
      legend: 'New day and time',
      before:
        'The reference stays the same. Nothing is sent to the patient; phone them with the new time.',
      save: 'Save the new time',
      cancel: 'Cancel',
      none: 'Choose a time.',
      taken: 'This time was taken a moment ago. The visit was not moved; choose another time.',
      done: 'The visit of {name} is moved to {date}, {time}, with {doctor}. The reference is the same. Nothing is sent to the patient; phone them.',
    },
    linkBack: 'Today’s visits',
    // (proposal)
    linkHeading: 'Which patient’s record does this booking belong to?',
    // (proposal)
    likely: 'Similar records',
    // (proposal)
    likelyNone: 'No patient with these details was found.',
    // (proposal)
    matched: 'Similar in:',
    // (proposal)
    thisOne: 'It is this patient: check in',
    // (proposal)
    thisOneLink: 'It is this patient: link',
    // (proposal)
    openRecord: 'Open the record',
    // (proposal)
    searchAgain: 'Search again',
    // (proposal)
    results: 'Search results',
    // (proposal)
    noneOfThese: 'None of these?',
    // (proposal)
    noneLead:
      'Create a new record for this patient. The name, phone and email are taken from the booking, and you can change any of them.',
    create: 'Create a new record',
    linkProblems: {
      // (proposal)
      already_linked: 'This booking is already linked to a record.',
      // (proposal)
      not_booked: 'This booking is cancelled and cannot be checked in.',
      // (proposal)
      seen: 'This visit is already “seen”. Its record can no longer be changed.',
    },
    // (proposal)
    hoursHeading: 'Doctors’ hours',
    colDoctor: 'Doctor',
    colDays: 'Days',
    colHours: 'Hours',
    colSlot: 'Each visit',
    colActs: 'Actions',
    // (proposal)
    noHours: 'No hours recorded: patients are not shown times with them.',
    // (proposal)
    fixed: 'The office’s configured hours; not changed from this page.',
    // (proposal)
    setHours: 'Record working hours',
    editHours: 'Correct',
    // (proposal)
    opens: 'From',
    // (proposal)
    closes: 'To',
    // (proposal)
    slot: 'Length of each visit (minutes)',
    minutes: (n) => `${n} minutes`,
    hoursTo: (a, b) => `${a} to ${b}`,
    // (proposal)
    save: 'Save the hours',
    // (proposal)
    inactive: 'Inactive',
    // (proposal) as the Persian
    hoursNote:
      'The reason “glasses, contact lenses or a routine eye test” shows only the optometrist’s times. Until hours are recorded for them, the patient sees the office number. A booking can be given to another doctor at the same time, if that doctor has no booking then.',
    hoursErrors: {
      // (proposal)
      hours: 'Enter the time as 16:00, with both “From” and “To”.',
      // (proposal)
      slot_minutes: 'Each visit is 10 to 120 minutes, and divides 60 or is a multiple of it.',
      // (proposal)
      opens: (day) => `${day}, “From”: enter the time as 16:00.`,
      // (proposal)
      closes: (day) => `${day}, “To”: enter the time as 16:00, later than “From”.`,
      // (proposal)
      required: (day) => `${day}: write both “From” and “To”, or leave both empty.`,
      // (proposal)
      of: (name) => `Hours of ${name}`,
    },
    // (proposal)
    routine:
      'A routine visit for glasses, contact lenses or an eye test is not booked with Dr Ferdousi. Choose another doctor.',
    // (proposal)
    linked: 'This booking is linked to a record and cannot be deleted. You can cancel it.',
    // (proposal)
    patient: 'Patient:',
  },
  row: {
    langs: { fa: 'Persian', en: 'English', ar: 'Arabic', tg: 'Tajik' }, // M (Persian)
    abroad: 'From outside Iran',
    adult: 'Adult', // M
    child: (age) => `Child, ${age}`, // M
    childNoAge: 'Child',
    byOffice: 'Entered at the office',
    reference: (ref) => `Ref. ${ref}`, // M
    note: 'Patient’s note:',
    closedNote: 'Note:',
    booked: 'Turned into a booking',
    email: 'Email:',
    other: 'Something else',
    routine: 'Glasses, contact lenses or a routine eye check',
    postOp: 'Check-up after an operation with Dr Ferdousi',
    nameCheck: 'Check the name',
    whom: { doctor: formsEn.whom.doctor.name, optometrist: formsEn.whom.optometrist.name },
  },
  requests: {
    heading: 'Call requests',
    days: 'Better days:',
    via: 'Way to reach them:',
    callBy: 'Call by:',
    newTag: 'New', // M
    called: 'Called',
    markCalled: 'Called',
    toBooking: 'Turn into a booking',
    close: 'Close the request',
    edit: 'Correct the request',
    closedTag: 'Closed',
    noneFree: 'No time was open',
    paused: 'Online booking was closed',
    empty: (months) => `No new requests. Closed requests are kept for ${months} months.`,
    page: (n, of) => `Page ${n} of ${of}`,
    previous: 'Previous page',
    next: 'Next page',
    ways: { call: 'Phone', whatsapp: 'WhatsApp', email: 'Email' },
  },
  record: {
    heading: 'Create a new record', // M
    lead: 'Only the first name, last name and a mobile number or email are needed. You can add the rest later.',
    first: 'First name',
    last: 'Last name',
    english: {
      open: 'Add the name in English (optional)',
      labels: ['First name in English', 'Last name in English'],
      hint: 'As in the passport, if there is one. Otherwise leave it empty.',
    },
    tel: 'Mobile number',
    email: 'Email',
    oneOf: 'At least one of these two.',
    optional: '(optional)',
    identity: 'Identity',
    father: 'Father’s name',
    nid: 'National code',
    passport: 'Passport number',
    passportNote: '(patient from abroad)',
    nationality: 'Nationality',
    birth: 'Date of birth',
    birthHint: 'Day, month, year',
    day: 'Day',
    month: 'Month',
    year: 'Year',
    months: [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ],
    choose: 'Choose',
    sex: 'Sex',
    female: 'Female',
    male: 'Male',
    contact: 'Contact and address',
    landline: 'Landline',
    lang: 'Language',
    langs: { fa: 'Persian', en: 'English', ar: 'Arabic', tg: 'Tajik' },
    province: 'Province',
    city: 'City',
    address: 'Address',
    postal: 'Postal code',
    postalHint: '10 digits',
    emName: 'Emergency contact: name',
    emFirst: 'Emergency contact: first name',
    emLast: 'Emergency contact: last name',
    emRel: 'Relationship',
    emTel: 'Emergency contact: number',
    insurance: 'Insurance and referral',
    insurer: 'Basic insurance',
    insuranceNo: 'Insurance number',
    supp: 'Supplementary insurance',
    suppNo: 'Supplementary policy number',
    insurerOther: 'Another insurer',
    insurerNone: 'None',
    source: 'Referred by',
    refName: 'Name of the doctor or optometrist',
    account: 'Patient page account',
    loginNew: 'Create an account for this patient (you give them the one-time password)',
    loginGuardian: 'Link to a guardian’s or companion’s account (for a child)',
    loginNone: 'No account for now',
    guardian: 'Patient number or email of the guardian’s account',
    guardianHint: 'Only when “link to a guardian’s account” is chosen.',
    rel: 'Guardian’s relationship to the patient',
    rels: {
      mother: 'Mother',
      father: 'Father',
      guardian: 'Guardian',
      spouse: 'Spouse',
      child: 'Child',
      other: 'Other',
    },
    kept: [
      "These details are kept in the patient's record at the office. If the patient asks, the full notice is at",
      '',
    ],
    submit: 'Create the record',
    cancel: 'Cancel',
    tokenReused: 'This form was already sent. Find the record with the search.',
    errors: {
      ...namesEn,
      ...spellingEn,
      em_first: { ...namesEn.first, required: 'Enter the emergency contact’s first name.' },
      em_last: { ...namesEn.last, required: 'Enter the emergency contact’s last name.' },
      ...phoneRefusals(
        formsEn,
        'tel',
        {
          required: 'Enter a mobile number or an email; one is enough.',
          invalid: 'Enter the full mobile number, for example 0912 000 1234.',
        },
        unknownEn,
      ),
      email: {
        required: 'Enter a mobile number or an email; one is enough.',
        invalid: 'Enter the full email address.',
      },
      nid: {
        invalid: 'This national code is not valid. Check the 10 digits again.',
        checksum: 'This national code is not valid. Check the 10 digits again.',
      },
      passport: { invalid: 'A passport number has only Latin letters and digits.' },
      birth: { invalid: 'This date does not exist. Check the day, month and year again.' },
      ...phoneRefusals(
        formsEn,
        'landline',
        { invalid: 'Enter the landline with its area code.' },
        unknownEn,
      ),
      postal: { invalid: 'A postal code has 10 digits.' },
      ...phoneRefusals(
        formsEn,
        'em_tel',
        { invalid: 'Enter the full emergency contact number.' },
        unknownEn,
      ),
      guardian: {
        required: 'Enter the patient number or email of the guardian’s account.',
        invalid:
          'Guardian’s account: no patient account has this patient number or email. Check it, or create a new account for the patient instead.',
      },
    },
    similarHeading: 'A patient with similar details already exists', // M
    similarWarning:
      'A patient with similar details already exists. Check that it is not the same person before you create a new record.', // M
    creating: 'The record you want to create:',
    matched: 'Similar:', // M
    matchedWhat: {
      name: 'name', // M
      tel: 'phone', // M
      landline: 'landline',
      email: 'email', // M
      nid: 'national code', // M
      passport: 'passport number',
      number_hint: 'patient number',
    },
    open: 'It is this patient: open the record', // M
    noEmail: 'Email: not recorded',
    openAndAdd: 'Open the record and add the email',
    // (proposal)
    checkInAndAdd: 'It is this patient: check in and add the email',
    // (proposal)
    linkAndAdd: 'It is this patient: link and add the email',
    fromBooking: {
      line: "This form is filled in from the patient's booking. You can change any of it; the booking itself does not change.",
      age: (n) => `Age given when the visit was booked: ${n}`,
      // (proposal)
      number: 'The new record gets its own number.',
    },
    anyway: 'It is someone else: create a new record', // M
    backToForm: 'Back to the form',
  },
  rec: {
    title: 'Patient record',
    sectionsLabel: 'Record sections',
    sections: {
      details: 'Details',
      care: 'Care team notes',
      private: 'Private notes',
      messages: 'Messages to colleagues',
      talk: 'Shared with the patient',
      visits: 'Visits and payment',
      path: 'Surgical pathway',
      links: 'Accounts', // W9
    },
    number: 'Patient number',
    age: (n) => `${n} years old`,
    merged: 'Earlier number:', // W9
    allergy: 'Allergy:',
    allergyText: 'recorded in the care team notes.', // W9
    notSet: 'Not recorded',
    emergency: 'Emergency contact',
    name: 'First and last name',
    nameEn: 'Name in English',
    recordEmail: 'Record email',
    accountEmail: 'Account email',
    emails: {
      both: 'Use this for both',
      differ:
        'Two different emails are recorded. Ask the patient which one they use, then choose it. Until then, they sign in with the account email or their patient number.',
      problems: {
        email_changed:
          'This email has changed since you opened the page. Refresh the page and check it again.',
        email_in_use:
          'Another account already uses this email, so it cannot be used for this account.',
        has_email: 'This record already has this email.',
      },
    },
    agreement: 'Patient’s agreement',
    referral: 'Referred by',
    edit: 'Edit details',
    save: 'Save changes',
    verify: 'Details checked',
    linksHeading: 'Accounts linked to this record',
    noLinks: 'No account is linked to this record.', // W9
    signInWith: 'Signs in with',
    self: 'Self',
    status: {
      must_change: 'Must change password',
      locked: 'Locked (wrong password)',
      disabled: 'Disabled',
    },
    issue: 'New one-time password',
    issueNote:
      'The account’s current password stops working, and it is signed out wherever it is open. No text or email is sent: you give the password to the patient yourself.',
    issueTick: 'I have checked that the person asking is the patient or their guardian.',
    issueDo: 'Make a one-time password',
    issueError: 'Before making a password, check who is asking and tick the box.', // W9
    unlink: 'Unlink',
    linkAnother: 'Link to another account',
    linkLogin: {
      heading: 'Link this record to another account',
      // (proposal)
      back: (name) => `Details of ${name}`,
      lead: (name) =>
        `Which patient's account should this record be linked to? They sign in with their own number and password, and will also see ${name}'s record.`,
      rel: (name) => `How they are related to ${name}`,
      relError: (name) => `Choose how they are related to ${name}.`,
      // (proposal)
      choose: 'Choose the account holder from the list.',
    },
    linkDo: 'Link', // W9
    linkUnknown: 'No patient account has this number or email.',
    ownLogin: 'Make an account for the patient',
    ownLoginHint:
      'The patient number becomes the sign-in, and you give the patient the one-time password.', // W9
    problems: {
      self_exists: 'This record or that account already has the patient’s own account.', // W9
      already_linked: 'That account is already linked to this record.', // W9
      token_reused: 'This form was already sent. See the list below.', // W9
    },
  },
  patients: {
    heading: 'Patients', // M
    hint: 'You can also search by email or national code.',
    withArchived: 'Include archived records',
    create: 'Create a new record', // M
    found: (n, q, one) => (one ? `1 patient for “${q}”` : `${n} patients for “${q}”`),
    none: 'No patient matches.', // M
    limited: 'There have been many searches in a short time; please search again in a minute.',
    number: 'Patient number', // M
    born: (year) => `Born ${year}`,
    verified: 'Details checked', // M
    unverified: 'Not checked',
    duplicate: 'Possible duplicate',
    archived: 'Archived',
    stage: 'Surgical pathway', // M
    stages: {
      consultation: 'Consultation', // M
      recommended: 'Operation advised', // M
      surgery_booked: 'Operation date set', // M
      operated: 'Operated', // M
      follow_up_done: 'Pathway closed', // M
    },
    errors: {
      required: 'Enter a name, phone number or patient number.',
      too_short: 'Enter at least two letters or digits.',
      too_long: 'This is too long to search for.',
    },
  },
  find: {
    heading: 'Find a booking',
    none: 'No booking was found with this reference or number.',
    bookings: 'Bookings',
    requests: 'Requests', // M
    errors: {
      required: 'Enter the reference or the mobile number.',
      invalid: 'The reference has eight digits; enter the full mobile number.',
      too_long: 'The reference has eight digits; enter the full mobile number.',
    },
  },
  bookingForm: {
    heading: 'Enter a phone booking', // M
    headingRequest: 'Turn the request into a booking',
    when: 'Day and time',
    whenTime: 'Time',
    another: 'Choose another day or time',
    month: 'Month',
    onlyFree: (n) =>
      `Only open times are in the list. You can enter a visit up to ${n} months ahead.`,
    noFree: 'No open time is left. Choose another month.',
    taken: 'This time was taken a moment ago. Choose another time.',
    names: formsEn.person.patient,
    tel: 'Phone number',
    child: 'Is this booking for a child?',
    yes: 'Yes', // M
    no: 'No', // M
    age: 'Child’s age',
    reason: 'Reason for the visit',
    op: 'Has a doctor told you that you may need an operation?',
    opChoices: { yes: 'Yes', no: 'No', unsure: 'Not sure' },
    note: 'Note',
    optional: '(optional)',
    submit: 'Save the booking',
    cancel: 'Back',
    errors: {
      slot: { required: 'Choose an open time.', invalid: 'Choose an open time.' },
      ...visitorEn,
      child: { required: 'Choose whether this booking is for a child.' },
      age: {
        required: 'Enter the child’s age in years.',
        invalid: 'Enter the child’s age in years.',
      },
      reason: {
        required: 'Choose the reason for the visit.',
        invalid: 'Choose the reason for the visit.',
      },
      note: { too_long: 'The note is longer than 300 characters.' },
    },
    summary: (n) => `${n} ${n === '1' ? 'field needs' : 'fields need'} your attention`,
  },
  confirm: {
    cancelHeading: (name) => `Cancel the booking of ${name}`,
    noMessage: 'No message is sent to the patient.',
    callYourself: 'Phone them yourself:',
    abroadNumber: 'This number is outside Iran.',
    freeLegend: 'What should happen to this time?',
    freeOpen: 'Open it again for booking',
    freeClosed: 'Keep it closed',
    cancelYes: 'Cancel the booking',
    cancelNo: 'Keep the booking',
    deleteHeading: (name) => `Delete the details of ${name}?`,
    deleteBooking: (when) =>
      `The booking on ${when} is cancelled and the time opens again. This cannot be undone.`,
    deleteRequest:
      'The request and the patient’s details are deleted from every list. This cannot be undone.', // M (last sentence)
    deleteYes: 'Delete',
    deleteNo: 'Keep',
  },
  edit: {
    booking: 'Correct the booking’s details',
    request: 'Correct the request’s details',
    fixed: 'The time and the reference do not change here.',
    requestLine: (when, ref) => `Request of ${when}, ref. ${ref}.`,
    submit: 'Save changes',
    cancel: 'Back',
    deleteHeading: 'Delete the patient’s details',
    deleteLead:
      'When the patient wants their details deleted. The booking is cancelled, the time opens again for booking, and the patient’s name, number and note are deleted from every list and from “Check your booking”.',
    deleteLeadRequest:
      'When the patient wants their details deleted. The request and the patient’s name, number and note are deleted from every list.',
    deleteBooking: 'Delete this booking and the patient’s details',
    deleteRequest: 'Delete this request and the patient’s details',
    telOptional: '(optional if the patient gave an email)',
    errors: {
      ...visitorEn,
      child: { required: 'Choose whether this booking is for a child.' },
      age: {
        required: 'Enter the child’s age in years.',
        invalid: 'Enter the child’s age in years.',
      },
      note: { too_long: 'The note is longer than 300 characters.' },
    },
  },
  closures: {
    heading: 'Close a day or hours',
    day: 'Day',
    span: 'For how long?',
    whole: 'The whole day',
    hours: 'Some hours',
    from: 'From',
    to: 'To',
    note: 'Note',
    noteOptional: '(optional; only staff see it)',
    submit: 'Close this period',
    list: 'Closed periods',
    wholeDay: 'The whole day',
    range: (from, to) => `${from} to ${to}`,
    reopen: 'Open again',
    held: (n) => `There are ${n} bookings in this period.`,
    heldRest: 'Closing does not cancel them. Cancel each one on its own and phone the patient.',
    empty: 'No day or time is closed.',
    errors: {
      date: { required: 'Choose the day.', invalid: 'Choose a day from today on.' },
      span: { required: 'Choose whether the whole day or some hours are closed.' },
      from: {
        required: 'Choose the start time.',
        invalid: 'Choose a time within the office hours.',
      },
      to: {
        required: 'Choose the end time.',
        invalid: 'The end time must be after the start time and within the office hours.',
      },
      note: { too_long: 'The note is longer than 120 characters.' },
    },
  },
  week: {
    heading: (range) => `Weekly figures, ${range}`,
    range: (from, to) => `${from} to ${to}`,
    percent: (n) => `${n}%`,
    previous: 'Previous week',
    next: 'Next week',
    booked: 'Booked visits',
    ofOpen: (n) => `of ${n} open times`,
    requests: 'Call requests',
    noneFree: 'Requests because no time was open',
    cancelled: 'Cancelled', // M
    abroad: 'Bookings from outside Iran',
    reason: 'Reason for the visit',
    heard: 'How they heard of the office',
    notSaid: 'Did not say',
    langLine: (l, child, adult) =>
      `Language: Persian ${l.fa}, English ${l.en}, Arabic ${l.ar}, Tajik ${l.tg}. Child ${child}, adult ${adult}.`,
    abroadLine: 'Requests from outside Iran:',
    abroadItem: (country, total, answered) => `${country} ${total} (${answered} answered)`,
    abroadNone: 'There were no requests from outside Iran.',
    empty: 'No booking, request or cancellation was recorded this week.',
  },
  weekdays: {
    sat: 'Saturday',
    sun: 'Sunday',
    mon: 'Monday',
    tue: 'Tuesday',
    wed: 'Wednesday',
    thu: 'Thursday',
    fri: 'Friday',
  },
  sources: {
    acquaintance: 'Someone they know or a former patient',
    doctor: 'Another doctor',
    search: 'A Google search',
    hospital: 'A hospital',
    'booking-site': 'A booking site',
    instagram: 'Instagram',
    map: 'A map',
    other: 'Something else',
  },
}

const DICTS: Record<CoreLang, StaffDict> = { fa: staffFa, en: staffEn }
/** (cr-8-T14a) The staff words in the page's language. */
export const staffDict = (lang: CoreLang): StaffDict => DICTS[lang]

export { required as staffRequired }
