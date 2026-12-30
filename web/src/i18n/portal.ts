// (cr-8) The portal's words, Persian and English (the portal is in these two only, P1). From
// content/messages.md, "Change request cr-8", and the designer's strings that file confirms
// (design-spec.md, "Content", "(cr-8) The portal"). Words neither file gives are marked
// "(proposal)" here and listed in build/cr-8/cycle-1-frontend-developer.md for marketing.
import type {
  AnyCr11Notice,
  CoreLang,
  DoctorTitle,
  PortalFieldErrorCode,
  PortalNotice,
  Role,
} from '@clinic/shared/core'
import type { FieldErrorCode } from '@clinic/shared/core'
import { names as namesEn } from './forms-en.js'
import { names as namesFa } from './forms-fa.js'

export type PortalSection =
  | 'home'
  | 'visits'
  | 'record'
  | 'details'
  | 'staffVisits'
  | 'patients'
  | 'messages'
  | 'requests'
  | 'hours'
  | 'admin'

/** The heading of each page that a later cr-8 task builds (the placeholders of cr-8-T6). */
export type PortalPage =
  | 'home'
  | 'visits'
  | 'cancel'
  | 'record'
  | 'details'
  | 'change'
  | 'addPerson'
  | 'book'
  | 'bookDone'
  | 'link'
  | 'newPatient'
  | 'similar'
  | 'staffRecord'
  | 'versions'
  | 'messages'
  | 'thread'
  | 'followUps'
  | 'doctors'
  | 'adminRequests'
  | 'changeRequests'
  | 'adminHome'
  | 'users'
  | 'newUser'
  | 'act'
  | 'merge'
  | 'audit'
  | 'figures'

type ErrorWords = Partial<Record<FieldErrorCode | PortalFieldErrorCode, string>>

export interface PortalDict {
  /** The language's own name, for the other page's language link. */
  langName: string
  skip: string
  /** Before the doctor's name in the bar; left out on a narrow phone. */
  officeOf: string
  siteTitle: string
  roles: Record<Role, string>
  titles: Record<DoctorTitle, string>
  changePassword: string
  signOut: string
  navPatient: string
  navStaff: string
  sections: Record<PortalSection, string>
  /** "3 unread": the hidden words after a section's count. */
  countHidden: string
  /** (cr-11-T37, R99) The profile menu; content/messages.md, "The portal's home, cards and profile
   *  menu". The label begins the pill's accessible name. */
  menu: {
    label: string
    profile: string
    act: string
    stop: (name: string) => string
  }
  /** The patient search on the Patients page: never in the bar (cr-11-43, MK-71). */
  search: { label: string; find: string }
  /** (cr-11-T88) content/messages.md, "The look-up that suggests as you type". */
  combo: {
    patients: { label: string; hint: string }
    pick: { label: string; hint: string }
    users: { label: string; hint: string }
    logins: { label: string; hint: string }
    list: Record<'patients' | 'users', string>
    searching: string
    found: Record<'patients' | 'users', (n: string, one: boolean) => string>
    keys: string
    more: (n: string) => string
    none: Record<'patients' | 'logins' | 'users', (q: string) => string>
    offer: Record<'create' | 'continue', string>
    /** With {name} and {number}: the script fills them from the option chosen. */
    chosen: string
    clear: string
    change: string
    changeName: string
    choose: string
    failed: string
    paused: string
    search: string
    number: string
    born: string
    tel: string
    signIn: string
    marks: Record<'unverified' | 'duplicate' | 'archived' | 'disabled', string>
  }
  acting: {
    region: string
    text: (name: string, role: string) => string
    stop: string
  }
  /** (cr-11-T1) A cr-11 notice has words from the task that shows it; without them no notice. */
  notices: Record<PortalNotice, string> & Partial<Record<AnyCr11Notice, string>>
  idle: { heading: string; text: string; stay: string; signOut: string }
  failed: { offline: string }
  account: {
    signInTitle: string
    signInHeading: string
    user: string
    userHint: string
    pass: string
    show: string
    submit: string
    sending: string
    remember: string
    rememberHint: string
    /** (cr-11-T121, BA-151) After the tick is taken away. */
    forgotten: string
    /** (cr-11-60, DS-173) While the device holds a number the tick is on, with this hint. */
    keptHint: string
    keptGone: string
    helpHeading: string
    helpText: string
    helpBook: string
    /** Before the office phone. */
    helpPassword: string
    noAccount: string
    create: string
    wrong: string
    locked: string
    ended: string
    expired: string
    signUpTitle: string
    signUpHeading: string
    contactLegend: string
    contactOptional: string
    email: string
    privacy: string
    privacyLink: string
    consent: string
    signUpSubmit: string
    signUpAfter: string
    signUpFailed: string
    tokenReused: string
    signInLink: string
    summary: (n: string) => string
    otpTitle: string
    otpHeading: string
    otpHeadingStaff: string
    once: string
    onceRest: string
    number: string
    signInName: string
    otp: string
    otpUse: string
    otpDays: string
    copy: string
    copied: string
    written: string
    giveIt: string
    /** (bug cr-8-sit2-functional-2) The same for a staff login. */
    giveItStaff: string
    saveNumber: string
    print: string
    back: string
    /** (cr-11-T132, MK-90) The printed sign-in slip; the other labels of its list are the page's. */
    slip: {
      heading: string
      page: string
      /** In place of the email a staff login signs in with, which is never on the paper (R51a). */
      ownEmail: string
      useBy: string
      until: (day: string) => string
      once: string
      keep: string
      tear: string
      tearStaff: string
      help: string
    }
    firstTitle: string
    firstHeading: string
    firstLead: string
    changeHeading: string
    current: string
    newPass: string
    again: string
    /** (cr-11-T28; R53, DS-110) The rules, under the field from the start; the length comes from
     *  PASSWORD_MIN. `ruleMet` is said, not drawn, of a line whose tick is on. */
    rules: string
    rule: { length: (min: string) => string; space: string; personal: string; common: string }
    ruleMet: string
    ruleHint: string
    /** (DS-119, R17) At the first sign-in, when no agreement is recorded. */
    agreeNote: string
    otherDevices: string
    save: string
    cancel: string
    lockedPassword: string
  }
  errors: Partial<Record<string, ErrorWords>>
  placeholder: string
  /** (bug cr-8-sit4-accessibility-1, DS-59) The error page inside the portal chrome. W9. */
  refused: { heading: string; lead: string; back: (section: string) => string }
  pages: Record<PortalPage, string>
}

const fa: PortalDict = {
  langName: 'فارسی',
  skip: 'رفتن به متن صفحه',
  officeOf: 'مطب',
  siteTitle: 'صفحهٔ بیمار',
  roles: { admin: 'مدیر', doctor: 'پزشک', assistant: 'منشی', patient: 'بیمار' },
  titles: { doctor: 'پزشک', optometrist: 'بینایی‌سنج (اپتومتریست)' },
  changePassword: 'تغییر رمز',
  signOut: 'خروج',
  navPatient: 'بخش‌های صفحهٔ بیمار',
  navStaff: 'بخش‌های صفحهٔ کارکنان',
  sections: {
    home: 'خانه',
    visits: 'نوبت‌ها',
    record: 'پیام‌ها و پروندهٔ پزشکی',
    details: 'مشخصات',
    staffVisits: 'نوبت‌ها',
    patients: 'بیماران',
    messages: 'پیام‌ها',
    requests: 'درخواست‌ها',
    hours: 'برنامهٔ مطب',
    admin: 'مدیریت',
  },
  // (proposal)
  countHidden: 'تازه',
  menu: {
    label: 'منوی حساب:',
    profile: 'مشخصات من',
    act: 'کار به جای کاربر',
    stop: (name) => `پایان کار به جای ${name}`,
  },
  search: { label: 'جست‌وجو با نام، شمارهٔ تلفن یا شمارهٔ پرونده', find: 'یافتن' },
  combo: {
    patients: { label: 'جست‌وجوی بیمار', hint: 'نام، تلفن یا شمارهٔ پرونده' },
    pick: {
      label: 'بیمار',
      hint: 'نام، تلفن یا شمارهٔ پرونده را بنویسید و بیمار را از فهرست انتخاب کنید.',
    },
    users: {
      label: 'نام، ایمیل، شمارهٔ پرونده یا شمارهٔ ورود کاربر',
      hint: 'با نوشتن، کاربران پیشنهاد می‌شوند.',
    },
    logins: {
      label: 'صاحب حساب',
      hint: 'نام، ایمیل یا شمارهٔ ورود را بنویسید و صاحب حساب را از فهرست انتخاب کنید.',
    },
    list: { patients: 'بیماران پیداشده', users: 'کاربران پیداشده' },
    searching: 'در حال جست‌وجو…',
    found: { patients: (n) => `${n} بیمار پیدا شد`, users: (n) => `${n} کاربر پیدا شد` },
    keys: 'با کلیدهای بالا و پایین انتخاب کنید.',
    more: (n) => `${n} مورد اول. برای دیدن همه «جست‌وجو» را بزنید.`,
    none: {
      patients: (q) => `بیماری برای «${q}» پیدا نشد. املا را بررسی کنید یا شماره را بنویسید.`,
      users: (q) =>
        `کاربری برای «${q}» پیدا نشد. املا را بررسی کنید یا با شمارهٔ پرونده جست‌وجو کنید. بیماری که حساب ندارد در این فهرست نیست.`,
      logins: (q) =>
        `کاربری برای «${q}» پیدا نشد. املا را بررسی کنید یا با شمارهٔ ورود جست‌وجو کنید. بیماری که حساب ندارد در این فهرست نیست.`,
    },
    offer: { create: 'ساختن پروندهٔ تازه', continue: 'ادامه بدون پرونده' },
    chosen: '{name}، شمارهٔ پروندهٔ {number}، انتخاب شد.',
    clear: 'پاک کردن جست‌وجو',
    change: 'تغییر',
    changeName: 'تغییر بیمار',
    choose: 'بیمار را از فهرست انتخاب کنید.',
    failed: 'پیشنهادها نمایش داده نشد. «جست‌وجو» را بزنید.',
    paused: 'پیشنهادها برای یک دقیقه متوقف شد. «جست‌وجو» را بزنید.',
    search: 'جست‌وجو',
    number: 'شمارهٔ پرونده',
    born: 'متولد',
    tel: 'چهار رقم آخر تلفن',
    signIn: 'ورود با',
    marks: {
      unverified: 'بررسی نشده',
      duplicate: 'شاید تکراری',
      archived: 'بایگانی‌شده',
      disabled: 'غیرفعال',
    },
  },
  acting: {
    region: 'کار به جای کاربر دیگر',
    text: (name, role) => `به جای ${name} (${role}) کار می‌کنید`,
    stop: 'پایان',
  },
  notices: {
    password_changed: 'رمز تازهٔ شما ثبت شد.',
    sent: 'پیام شما فرستاده شد.',
    change_sent: 'درخواست شما به مطب رسید. پس از تأیید مطب، مشخصات به‌روز می‌شود.',
    thanks: 'ممنون. پاسخ شما به مطب رسید.',
    // (proposal) the rest until their pages' tasks give the words
    cancelled: 'نوبت لغو شد.',
    person_added: 'ثبت شد.',
    booked: 'نوبت ثبت شد.',
    checked_in: 'ثبت شد.',
    state_set: 'ثبت شد.',
    payment_saved: 'ثبت شد.',
    fee_saved: 'ثبت شد.',
    saved: 'ثبت شد.',
    verified: 'ثبت شد.',
    // (bug cr-8-sit5-functional-1, R70) linked before the day: not checked in
    linked: 'نوبت به پرونده وصل شد. تا آمدن بیمار «ثبت شده» می‌ماند.',
    unlinked: 'ثبت شد.',
    request_sent: 'درخواست شما فرستاده شد.',
    decided: 'ثبت شد.',
    merged: 'ثبت شد.',
    archived: 'ثبت شد.',
    restored: 'ثبت شد.',
    deleted: 'پاک شد.',
    act_ended: 'کار به جای کاربر دیگر پایان یافت.',
    login_disabled: 'ثبت شد.',
    login_enabled: 'ثبت شد.',
    hours_saved: 'ساعت کار هفتگی ثبت شد.',
    account_linked: 'حساب به پرونده وصل شد.',
    // (cr-11-T157; content/messages.md, "One patient, two emails" and "Correcting a wrong link")
    email_set:
      'این ایمیل برای پرونده و حساب ثبت شد. بیمار از این پس با آن یا با شمارهٔ پرونده وارد می‌شود.',
    email_added: 'ایمیل به پرونده افزوده شد.',
    email_record_only:
      'حساب دیگری این ایمیل را دارد؛ برای همین فقط در پرونده ثبت شد. بیمار با شمارهٔ پرونده وارد می‌شود.',
    visit_unlinked: 'اتصال برداشته شد. این نوبت به هیچ پرونده‌ای وصل نیست.',
    // The sentence of messages.md names a day, a person or a service that a notice does not carry:
    // its page writes it, and this stands where it does not.
    day_closed: 'ثبت شد.',
    day_opened: 'ثبت شد.',
    day_reopened: 'ثبت شد.',
    opening_removed: 'ثبت شد.',
    visit_moved: 'ثبت شد.',
    visit_relinked: 'ثبت شد.',
    switches_saved: 'ثبت شد.',
    // No words in messages.md: those of the like notices above.
    erase_asked: 'درخواست شما فرستاده شد.',
    erased: 'پاک شد.',
  },
  idle: {
    heading: 'هنوز این‌جا هستید؟',
    text: 'برای حفظ امنیت پرونده، تا ۲ دقیقهٔ دیگر از حساب خارج می‌شوید. آنچه نوشته‌اید و هنوز نفرستاده‌اید می‌ماند اگر ادامه بدهید.',
    stay: 'ادامه می‌دهم',
    signOut: 'خروج',
  },
  failed: { offline: 'به اینترنت وصل نیستید. پس از وصل‌شدن، دوباره دکمه را بزنید.' },
  account: {
    signInTitle: 'ورود به حساب',
    signInHeading: 'ورود به حساب',
    user: 'شمارهٔ پرونده یا ایمیل',
    userHint: 'شمارهٔ پرونده روی برگه‌ای است که مطب به شما داده است.',
    pass: 'رمز',
    show: 'رمز را هنگام نوشتن نشان بده',
    submit: 'ورود',
    sending: 'در حال ورود…',
    remember: 'شمارهٔ پرونده‌ام را در این دستگاه به یاد بسپار',
    forgotten: 'شماره از این دستگاه پاک شد.',
    rememberHint:
      'فقط شماره نگه داشته می‌شود، نه رمز. اگر دیگران هم از این دستگاه استفاده می‌کنند، تیک نزنید.',
    keptHint: 'برای پاک کردن شماره از این دستگاه، تیک را بردارید.',
    keptGone: 'شماره از این دستگاه پاک شد.',
    helpHeading: 'نمی‌توانید وارد شوید؟',
    helpText: 'باز هم می‌توانید نوبت بگیرید. فقط نام و شمارهٔ تلفن لازم است.',
    helpBook: 'گرفتن نوبت',
    helpPassword: 'برای رمز تازه، با مطب تماس بگیرید:',
    noAccount: 'هنوز حساب ندارید؟',
    create: 'ساختن حساب بیمار',
    wrong: 'نتوانستیم شما را وارد کنیم. شمارهٔ پرونده یا ایمیل، و رمز را دوباره بررسی کنید.',
    locked: 'ورود برای مدتی بسته است، چون چند بار رمز نادرست وارد شد. کمی بعد دوباره امتحان کنید.',
    ended: 'برای حفظ امنیت پرونده، پس از مدتی بی‌کاری از حساب خارج شدید. دوباره وارد شوید.',
    expired: 'این رمز یک‌بارمصرف دیگر کار نمی‌کند. برای رمز تازه با مطب تماس بگیرید:',
    signUpTitle: 'ساختن حساب بیمار',
    signUpHeading: 'ساختن حساب بیمار',
    contactLegend: 'شمارهٔ موبایل یا ایمیل',
    contactOptional: '(دست‌کم یکی)',
    email: 'ایمیل',
    privacy:
      'با ساختن حساب، یک پرونده به نام شما در مطب باز می‌شود. آنچه می‌نویسید فقط برای نوبت و درمان شما به کار می‌رود و به کسی داده نمی‌شود.',
    privacyLink: 'متن کامل حریم خصوصی',
    consent: 'با این شیوهٔ نگهداری اطلاعاتم موافقم.',
    signUpSubmit: 'ساختن حساب',
    signUpAfter:
      'پس از این، شمارهٔ پرونده و یک رمز یک‌بارمصرف روی صفحه می‌آید. کاغذ و قلم یا دوربین گوشی را آماده کنید.',
    signUpFailed: 'امروز از این‌جا نمی‌توان حساب تازه ساخت. با مطب تماس بگیرید.',
    tokenReused:
      'رمز یک‌بارمصرف فقط یک بار نشان داده می‌شود و دیگر این‌جا نیست. اگر آن را ندارید، با مطب تماس بگیرید.',
    signInLink: 'ورود به حساب',
    // (proposal) as the booking form's summary
    summary: (n) => `${n} مورد را کامل کنید`,
    otpTitle: 'رمز یک‌بارمصرف',
    otpHeading: 'حساب شما ساخته شد',
    // (proposal)
    otpHeadingStaff: 'رمز یک‌بارمصرف',
    once: 'این رمز فقط همین یک بار نشان داده می‌شود.',
    onceRest: 'پیش از بستن صفحه، آن را چاپ یا یادداشت کنید. با چاپگر عمومی یا مشترک چاپ نکنید.',
    number: 'شمارهٔ پرونده',
    // (proposal) a staff login signs in with an email
    signInName: 'ایمیل ورود',
    otp: 'رمز یک‌بارمصرف',
    otpUse: 'با آن وارد شوید و رمز تازه‌ای بگذارید.',
    otpDays: 'این رمز تا ۷ روز کار می‌کند.',
    copy: 'رونوشت رمز',
    // (proposal)
    copied: 'رمز رونوشت شد.',
    written: 'یادداشت کردم؛ ورود',
    giveIt: 'آن را به بیمار بدهید یا برایش بنویسید.',
    // (proposal)
    giveItStaff: 'آن را به صاحب این ورود بدهید یا برایش بنویسید.',
    saveNumber: 'این شماره را در گوشی خود، کنار نام مطب، ذخیره کنید.',
    print: 'چاپ برگهٔ ورود',
    // (proposal)
    back: 'بازگشت',
    slip: {
      heading: 'برگهٔ ورود',
      page: 'ورود به حساب',
      // (proposal) with tearStaff: a staff login has no number, and its email is not on the paper
      ownEmail: 'همان ایمیلی که با آن برایتان حساب ساخته‌اند',
      useBy: 'مهلت استفاده',
      until: (day) => `تا ${day}`,
      once: 'این رمز یک بار کار می‌کند. در اولین ورود، رمزی انتخاب کنید که فقط خودتان بدانید.',
      keep: 'تا آن وقت، هر کس این برگه را داشته باشد می‌تواند با آن وارد شود. آن را جای امنی نگه دارید.',
      tear: 'پس از اولین ورود، شماره را جایی یادداشت کنید و برگه را پاره کنید.',
      tearStaff: 'پس از اولین ورود، برگه را پاره کنید.',
      help: 'رمز کار نکرد؟ با مطب تماس بگیرید:',
    },
    firstTitle: 'رمز تازه',
    firstHeading: 'رمز تازه‌ای بگذارید',
    firstLead:
      'رمزی که به شما داده شده فقط برای یک بار ورود است. رمزی انتخاب کنید که فقط خودتان بدانید.',
    changeHeading: 'تغییر رمز',
    current: 'رمز فعلی',
    newPass: 'رمز تازه',
    again: 'تکرار رمز تازه',
    rules: 'شرط‌های رمز',
    rule: {
      length: (min) => `دست‌کم ${min} نویسه (تا ۱۲۸)`,
      space: 'بدون فاصله',
      personal: 'نه شمارهٔ پرونده، ایمیل، نام شما یا نام مطب',
      common: 'نه رمزی که همه می‌گذارند، نه یک نویسهٔ تکراری یا یک رشتهٔ ساده',
    },
    // (proposal)
    ruleMet: 'رعایت شده',
    ruleHint:
      'حروف، عدد و نشانه به هر خطی که می‌خواهید؛ حروف بزرگ یا نشانهٔ خاص لازم نیست. یک جملهٔ کوتاه که به یاد می‌ماند خوب است.',
    agreeNote: 'مشخصات و پروندهٔ شما در مطب نگه داشته می‌شود و فقط برای درمان شما به کار می‌رود.',
    otherDevices: 'پس از تغییر رمز، این حساب در هر دستگاه دیگری که باز مانده است بسته می‌شود.',
    save: 'ثبت رمز تازه',
    cancel: 'انصراف',
    lockedPassword:
      'چند بار رمز نادرست وارد شد و تغییر رمز برای مدتی بسته است. کمی بعد دوباره امتحان کنید.',
  },
  // (proposal) the field errors of the account forms, in the booking form's manner
  errors: {
    ...namesFa,
    tel: {
      required: 'شمارهٔ موبایل یا ایمیل را بنویسید؛ یکی کافی است.',
      invalid: 'شمارهٔ موبایل را کامل بنویسید؛ مثل ۰۹۱۲۰۰۰۱۲۳۴.',
    },
    email: {
      required: 'شمارهٔ موبایل یا ایمیل را بنویسید؛ یکی کافی است.',
      invalid: 'نشانی ایمیل را کامل بنویسید.',
      too_long: 'نشانی ایمیل بیش از اندازه بلند است.',
      taken: 'این ایمیل را نمی‌توان به کار برد. با مطب تماس بگیرید.',
    },
    consent: { required: 'برای ساختن حساب، تیک موافقت را بزنید.' },
    agree: { required: 'برای ادامه، تیک موافقت را بزنید.' },
    current: { required: 'رمز فعلی را بنویسید.', invalid: 'رمز فعلی درست نیست.' },
    new: {
      required: 'رمز تازه را بنویسید.',
      space: 'رمز نباید فاصله داشته باشد.',
      too_short: 'رمز باید دست‌کم {min} نویسه باشد.',
      // (proposal)
      too_long: 'رمز نباید بیش از ۱۲۸ نویسه باشد.',
      repeat: 'رمز نباید یک نویسهٔ تکراری یا رشته‌ای ساده مثل ۱۲۳۴۵۶۷۸۹۰۱۲ باشد.',
      // (openapi Q7) also answers a new password that is the one-time password again
      personal: 'رمز نباید شمارهٔ پرونده، ایمیل، نام شما، نام مطب یا همان رمز یک‌بارمصرف باشد.',
      common: 'این رمز را خیلی‌ها می‌گذارند؛ رمز دیگری انتخاب کنید.',
    },
    again: {
      required: 'رمز تازه را دوباره بنویسید.',
      mismatch: 'دو رمز یکی نیستند. دوباره بنویسید.',
    },
  },
  // (proposal)
  placeholder: 'این بخش هنوز ساخته نشده است.',
  // W9
  refused: {
    heading: 'این صفحه برای این حساب باز نیست',
    lead: 'اگر فکر می‌کنید باید آن را ببینید، از مدیر مطب بپرسید.',
    back: (section) => `رفتن به ${section}`,
  },
  pages: {
    home: 'خانه',
    visits: 'نوبت‌ها',
    cancel: 'لغو نوبت',
    record: 'پیام‌ها و پروندهٔ پزشکی',
    details: 'مشخصات',
    change: 'درخواست تغییر مشخصات',
    addPerson: 'افزودن فرزند یا عضو دیگر خانواده',
    book: 'گرفتن نوبت',
    bookDone: 'نوبت ثبت شد',
    link: 'این نوبت به پروندهٔ کدام بیمار مربوط است؟',
    newPatient: 'ساختن پروندهٔ تازه',
    similar: 'بیماری با مشخصات مشابه هست',
    staffRecord: 'پرونده',
    versions: 'نسخه‌های قبلی',
    messages: 'پیام‌ها',
    thread: 'پیام‌ها',
    followUps: 'معاینه‌های پس از عمل',
    doctors: 'برنامهٔ مطب',
    adminRequests: 'درخواست‌ها',
    changeRequests: 'درخواست‌های تغییر مشخصات',
    adminHome: 'مدیریت',
    users: 'کاربران',
    newUser: 'کاربر تازه',
    act: 'کار به جای او',
    merge: 'یکی کردن دو پرونده',
    audit: 'سابقهٔ دسترسی و تغییرات',
    figures: 'آمار مطب',
  },
}

const en: PortalDict = {
  langName: 'English',
  skip: 'Skip to the page content',
  officeOf: 'Office of',
  siteTitle: 'Patient page',
  roles: { admin: 'Admin', doctor: 'Doctor', assistant: 'Assistant', patient: 'Patient' },
  titles: { doctor: 'Doctor', optometrist: 'Optometrist' },
  changePassword: 'Change password',
  signOut: 'Sign out',
  navPatient: 'Patient page sections',
  navStaff: 'Staff page sections',
  sections: {
    home: 'Home',
    visits: 'Visits',
    record: 'Messages and medical record',
    details: 'Your details',
    staffVisits: 'Visits',
    patients: 'Patients',
    messages: 'Messages',
    requests: 'Requests',
    hours: 'Office hours',
    admin: 'Admin',
  },
  countHidden: 'new',
  menu: {
    label: 'Account menu:',
    profile: 'My profile',
    act: 'Act as a user',
    stop: (name) => `Stop acting as ${name}`,
  },
  search: { label: 'Search by name, phone or patient number', find: 'Find' },
  combo: {
    patients: { label: 'Find a patient', hint: 'Name, phone or patient number' },
    pick: {
      label: 'Patient',
      hint: 'Enter a name, phone or patient number, then choose the patient from the list.',
    },
    users: {
      label: 'The user’s name, email, patient number or sign-in number',
      hint: 'Users are suggested as you type.',
    },
    logins: {
      label: 'Account holder',
      hint: 'Enter a name, email or sign-in number, then choose the account holder from the list.',
    },
    list: { patients: 'Matching patients', users: 'Matching users' },
    searching: 'Searching…',
    found: {
      patients: (n, one) => `${n} ${one ? 'patient' : 'patients'} found`,
      users: (n, one) => `${n} ${one ? 'user' : 'users'} found`,
    },
    keys: 'Use the up and down arrow keys to choose.',
    more: (n) => `The first ${n}. Press Search to see all.`,
    none: {
      patients: (q) => `No patient found for "${q}". Check the spelling, or enter a number.`,
      users: (q) =>
        `No user found for "${q}". Check the spelling, or search by patient number. A patient without an account is not listed here.`,
      logins: (q) =>
        `No user found for "${q}". Check the spelling, or search by sign-in number. A patient without an account is not listed here.`,
    },
    offer: { create: 'Create a new record', continue: 'Continue without a record' },
    chosen: '{name}, patient number {number}, chosen.',
    clear: 'Clear search',
    change: 'Change',
    changeName: 'Change patient',
    choose: 'Choose the patient from the list.',
    failed: 'Suggestions could not be loaded. Press Search.',
    paused: 'Suggestions are paused for a minute. Press Search.',
    search: 'Search',
    number: 'Patient number',
    born: 'born',
    tel: 'phone ending in',
    signIn: 'Signs in with',
    marks: {
      unverified: 'Not checked',
      duplicate: 'Possible duplicate',
      archived: 'Archived',
      disabled: 'Disabled',
    },
  },
  acting: {
    region: 'Acting as another user',
    text: (name, role) => `Acting as ${name} (${role})`,
    stop: 'Stop acting',
  },
  notices: {
    password_changed: 'Your new password is saved.',
    sent: 'Your message was sent.',
    change_sent: 'The office has your request. Your details change once the office approves it.',
    thanks: 'Thank you. The office has your answer.',
    cancelled: 'The visit is cancelled.',
    person_added: 'Saved.',
    booked: 'The visit is booked.',
    checked_in: 'Saved.',
    state_set: 'Saved.',
    payment_saved: 'Saved.',
    fee_saved: 'Saved.',
    saved: 'Saved.',
    verified: 'Saved.',
    // (bug cr-8-sit5-functional-1, R70) linked before the day: not checked in
    linked: 'The booking is linked to the record. It stays “Booked” until the patient arrives.',
    unlinked: 'Saved.',
    request_sent: 'Your request was sent.',
    decided: 'Saved.',
    merged: 'Saved.',
    archived: 'Saved.',
    restored: 'Saved.',
    deleted: 'Deleted.',
    act_ended: 'Acting as another user has ended.',
    login_disabled: 'Saved.',
    login_enabled: 'Saved.',
    // The page it lands on says whose (i18n/hours.ts); this stands where it cannot tell.
    hours_saved: 'The weekly hours are saved.',
    account_linked: 'The account was linked to the record.',
    // (cr-11-T157; content/messages.md, "One patient, two emails" and "Correcting a wrong link")
    email_set:
      'This email is now on the record and the account. The patient signs in with it or with their patient number.',
    email_added: 'The email is added to the record.',
    email_record_only:
      'Another account already uses this email, so it is saved on the record only. The patient signs in with their patient number.',
    visit_unlinked: 'The link is removed. This visit is not linked to any record.',
    // The sentence of messages.md names a day, a person or a service that a notice does not carry:
    // its page writes it, and this stands where it does not.
    day_closed: 'Saved.',
    day_opened: 'Saved.',
    day_reopened: 'Saved.',
    opening_removed: 'Saved.',
    visit_moved: 'Saved.',
    visit_relinked: 'Saved.',
    switches_saved: 'Saved.',
    // No words in messages.md: those of the like notices above.
    erase_asked: 'Your request was sent.',
    erased: 'Deleted.',
  },
  idle: {
    heading: 'Are you still there?',
    // (proposal) the second sentence, as the Persian
    text: 'To keep your record safe, you will be signed out in 2 minutes. What you have typed and not sent stays if you continue.',
    stay: 'Stay signed in',
    signOut: 'Sign out',
  },
  // (proposal)
  failed: {
    offline: 'You are not connected to the internet. Once you are, press the button again.',
  },
  account: {
    signInTitle: 'Sign in',
    signInHeading: 'Sign in',
    user: 'Patient number or email',
    userHint: 'Your patient number is on the slip the office gave you.',
    pass: 'Password',
    show: 'Show the password as I type',
    submit: 'Sign in',
    // (proposal)
    sending: 'Signing in…',
    remember: 'Remember my patient number on this device',
    forgotten: 'The number is removed from this device.',
    rememberHint:
      'Only the number is kept, never the password. Leave this empty if other people use this device.',
    keptHint: 'To remove the number from this device, take the tick away.',
    keptGone: 'The number is removed from this device.',
    helpHeading: 'Can’t sign in?',
    helpText: 'You can still book a visit. You only need your name and phone number.',
    helpBook: 'Book a visit',
    helpPassword: 'For a new password, phone the office:',
    noAccount: 'No account yet?',
    create: 'Create a patient account',
    wrong: 'We could not sign you in. Check your patient number or email, and your password.',
    locked: 'Sign-in is paused for a while after several wrong passwords. Try again later.',
    ended:
      'To keep your record safe, you were signed out after a while without activity. Please sign in again.',
    // (proposal) A4, A5, A7 to A9 in English ("to be written" in the design)
    expired: 'This one-time password no longer works. For a new one, phone the office:',
    signUpTitle: 'Create a patient account',
    signUpHeading: 'Create a patient account',
    contactLegend: 'Mobile number or email',
    contactOptional: '(at least one)',
    email: 'Email',
    privacy:
      'Creating an account opens a record in your name at the office. What you write is used only for your visits and your care, and is not shared.',
    privacyLink: 'The full privacy notice',
    consent: 'I agree to my details being kept in this way.',
    signUpSubmit: 'Create the account',
    signUpAfter:
      'Next, your patient number and a one-time password appear on the screen. Have a pen and paper, or your phone camera, ready.',
    signUpFailed: 'A new account cannot be created here today. Please phone the office.',
    tokenReused:
      'The one-time password is shown only once and is no longer here. If you do not have it, phone the office.',
    signInLink: 'Sign in',
    summary: (n) => `${n} ${n === '1' ? 'field needs' : 'fields need'} your attention`,
    otpTitle: 'One-time password',
    otpHeading: 'Your account is ready',
    otpHeadingStaff: 'One-time password',
    once: 'This password is shown only this once.',
    onceRest:
      'Print it or write it down before you close the page. Do not use a shared or public printer.',
    number: 'Patient number',
    signInName: 'Sign-in email',
    otp: 'One-time password',
    otpUse: 'Sign in with it and choose a new password.',
    otpDays: 'It works for 7 days.',
    copy: 'Copy the password',
    copied: 'The password is copied.',
    written: 'I have written it down. Sign in',
    giveIt: 'Give it to the patient or write it down for them.',
    // (proposal)
    giveItStaff: 'Give it to the person this sign-in belongs to, or write it down for them.',
    saveNumber: 'Save this number in your phone, next to the office’s name.',
    print: 'Print the sign-in slip',
    back: 'Back',
    slip: {
      heading: 'Sign-in slip',
      page: 'Sign in at',
      ownEmail: 'the one your account was made with',
      useBy: 'Use it by',
      until: (day) => day,
      once: 'This password works once. At your first sign-in, choose one that only you know.',
      keep: 'Until then, anyone who has this slip can sign in with it. Keep it safe.',
      tear: 'After your first sign-in, write the number down somewhere and tear this slip up.',
      tearStaff: 'After your first sign-in, tear this slip up.',
      help: 'Password not working? Call the office:',
    },
    firstTitle: 'New password',
    firstHeading: 'Choose a new password',
    firstLead: 'The password you were given works only once. Choose one that only you know.',
    changeHeading: 'Change password',
    current: 'Current password',
    newPass: 'New password',
    again: 'New password again',
    rules: 'Password rules',
    rule: {
      length: (min) => `At least ${min} characters (up to 128)`,
      space: 'No spaces',
      personal: 'Not your patient number, email or name, and not the office’s name',
      common: 'Not a common password, a repeated character or a plain run',
    },
    // (proposal)
    ruleMet: 'met',
    ruleHint:
      'Any letters, digits and signs, in any script. No capitals or symbols are required; a short sentence you remember works well.',
    agreeNote: 'The office keeps your details and your record, and uses them only for your care.',
    // (proposal)
    otherDevices: 'Once the password is changed, this account is signed out on every other device.',
    save: 'Save the new password',
    cancel: 'Cancel',
    lockedPassword:
      'The password was wrong several times, so changing it is paused for a while. Try again later.',
  },
  errors: {
    ...namesEn,
    tel: {
      required: 'Enter a mobile number or an email; one is enough.',
      invalid: 'Enter the full mobile number, for example 0912 000 1234.',
    },
    email: {
      required: 'Enter a mobile number or an email; one is enough.',
      invalid: 'Enter the full email address.',
      too_long: 'The email address is too long.',
      taken: 'This email cannot be used. Please phone the office.',
    },
    consent: { required: 'To create the account, tick the agreement.' },
    agree: { required: 'To go on, tick the agreement.' },
    current: {
      required: 'Enter your current password.',
      invalid: 'The current password is not correct.',
    },
    new: {
      required: 'Enter a new password.',
      // (proposal) the six refusals in English
      space: 'The password must not have a space in it.',
      too_short: 'The password must have at least {min} characters.',
      too_long: 'The password must not have more than 128 characters.',
      repeat:
        'The password must not be one repeated character or a plain run such as 123456789012.',
      personal:
        'The password must not hold your patient number, email or name, or the office’s name, and must not be the one-time password again.',
      common: 'Many people use this password. Choose another one.',
    },
    again: {
      required: 'Enter the new password again.',
      mismatch: 'The two passwords are not the same. Please type them again.',
    },
  },
  placeholder: 'This section is not built yet.',
  // W9
  refused: {
    heading: 'You do not have access to this page',
    lead: 'If you think you should, ask the admin.',
    back: (section) => `Go to ${section}`,
  },
  pages: {
    home: 'Home',
    visits: 'Visits',
    cancel: 'Cancel the visit',
    record: 'Messages and medical record',
    details: 'Your details',
    change: 'Ask to change your details',
    addPerson: 'Add a child or another family member',
    book: 'Book a visit',
    bookDone: 'The visit is booked',
    link: "Which patient's record does this booking belong to?",
    newPatient: 'Create a new record',
    similar: 'A patient with similar details already exists',
    staffRecord: 'Patient record',
    versions: 'Earlier versions',
    messages: 'Messages',
    thread: 'Messages',
    followUps: 'Check-ups after an operation',
    doctors: 'Office hours',
    adminRequests: 'Requests',
    changeRequests: 'Change requests',
    adminHome: 'Admin',
    users: 'Users',
    newUser: 'New user',
    act: 'Act as this user',
    merge: 'Merge two records',
    audit: 'Access and change history',
    figures: 'Figures',
  },
}

const DICTS: Record<CoreLang, PortalDict> = { fa, en }
export const portalDict = (lang: CoreLang): PortalDict => DICTS[lang]
