// The staff pages' words (W9; design-spec F8 and "Staff"; mockups/staff.fa.html). Persian only
// (R38 withdrawn). Strings from the mockup and the design are kept as written; the ones the
// design does not give are marked "W9" and listed in the cycle report for the designer.
import type { Lang, FieldErrorCode, HeardFrom, Weekday } from '@clinic/shared/core'

type Errors = Partial<Record<FieldErrorCode, string>>

export interface StaffDict {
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
  }
  requests: {
    heading: string
    days: string
    via: string
    callBy: string
    called: string
    markCalled: string
    toBooking: string
    close: string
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
    onlyFree: string
    /** W9: no free time is left to choose. */
    noFree: string
    taken: string
    name: string
    tel: string
    child: string
    yes: string
    no: string
    age: string
    reason: string
    note: string
    optional: string
    submit: string
    cancel: string
    errors: Partial<Record<'slot' | 'name' | 'tel' | 'child' | 'age' | 'reason' | 'note', Errors>>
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
    errors: Partial<Record<'name' | 'tel' | 'age' | 'note' | 'child', Errors>>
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

export const staffFa: StaffDict = {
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
    counts: (booked, free) => `${booked} نوبت گرفته‌شده، ${free} نوبت خالی`,
    unconfirmed: (n) => `${n} تازه`,
    previous: 'روز قبل',
    today: 'امروز',
    next: 'روز بعد',
    print: 'چاپ',
    notOfficeDay: 'این روز روز کاری مطب نیست و نوبتی در آن نیست.',
    findLabel: 'یافتن نوبت با کد پیگیری یا شمارهٔ موبایل',
    find: 'یافتن',
    free: 'خالی',
    confirmed: 'تأیید شده',
    newTag: 'تازه',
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
  },
  requests: {
    heading: 'درخواست‌های تماس',
    days: 'روزهای بهتر:',
    via: 'راه تماس:',
    callBy: 'تماس تا:',
    called: 'تماس گرفته شد',
    markCalled: 'تماس گرفته شد',
    toBooking: 'تبدیل به نوبت',
    close: 'بستن درخواست',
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
    onlyFree: 'فقط ساعت‌های خالی در فهرست هستند.',
    noFree: 'تا ۴۵ روز آینده ساعت خالی‌ای نمانده است.',
    taken: 'این ساعت چند لحظه پیش گرفته شد. ساعت دیگری انتخاب کنید.',
    name: 'نام و نام خانوادگی بیمار',
    tel: 'شمارهٔ تماس',
    child: 'این نوبت برای کودک است؟',
    yes: 'بله',
    no: 'خیر',
    age: 'سن کودک',
    reason: 'علت مراجعه',
    note: 'یادداشت',
    optional: '(اختیاری)',
    submit: 'ثبت نوبت',
    cancel: 'انصراف',
    errors: {
      slot: { required: 'یک ساعت خالی انتخاب کنید.', invalid: 'یک ساعت خالی انتخاب کنید.' },
      name: {
        required: 'نام بیمار را بنویسید.',
        too_short: 'نام بیمار را کامل بنویسید.',
        too_long: 'نام بیش از ۸۰ حرف است.',
      },
      tel: { required: 'شمارهٔ تماس را بنویسید.', invalid: 'شمارهٔ تماس را کامل بنویسید.' },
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
      name: {
        required: 'نام بیمار را بنویسید.',
        too_short: 'نام بیمار را کامل بنویسید.',
        too_long: 'نام بیش از ۸۰ حرف است.',
      },
      tel: { required: 'شمارهٔ تماس را بنویسید.', invalid: 'شمارهٔ تماس را کامل بنویسید.' },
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

export { required as staffRequired }
