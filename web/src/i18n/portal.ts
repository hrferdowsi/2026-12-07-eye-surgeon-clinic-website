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
  office: (doctor: string) => string
  siteTitle: string
  roles: Record<Role, string>
  titles: Record<DoctorTitle, string>
  signedInAs: string
  changePassword: string
  signOut: string
  navPatient: string
  navStaff: string
  sections: Record<PortalSection, string>
  /** "3 unread": the hidden words after a section's count. */
  countHidden: string
  /** (cr-8-T14b) The patient search under the sections of every staff page (DS-61). */
  search: { label: string; find: string }
  acting: {
    region: string
    text: (name: string, role: string) => [string, string, string]
    ends: (minutes: string) => string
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
    forgot: string
    noAccount: string
    create: string
    noAccountNeeded: string
    bookPlain: string
    wrong: string
    locked: string
    ended: string
    expired: string
    signUpTitle: string
    signUpHeading: string
    first: string
    last: string
    contactLegend: string
    contactOptional: string
    tel: string
    telHint: string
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
    otpSpace: string
    copy: string
    copied: string
    written: string
    giveIt: string
    /** (bug cr-8-sit2-functional-2) The same for a staff login. */
    giveItStaff: string
    print: string
    back: string
    slip: {
      page: string
      /** A staff login's slip: the sign-in page, not the patient page. */
      pageStaff: string
      number: string
      otp: string
      first: string
      phone: string
    }
    firstTitle: string
    firstHeading: string
    firstLead: string
    changeHeading: string
    current: string
    newPass: string
    again: string
    hint: (min: string) => string
    staffHint: (min: string) => string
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
  office: (doctor) => `مطب ${doctor}`,
  siteTitle: 'صفحهٔ بیمار',
  roles: { admin: 'مدیر', doctor: 'پزشک', assistant: 'منشی', patient: 'بیمار' },
  titles: { doctor: 'پزشک', optometrist: 'بینایی‌سنج (اپتومتریست)' },
  signedInAs: 'وارد شده با',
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
  search: { label: 'جست‌وجو با نام، شمارهٔ تلفن یا شمارهٔ پرونده', find: 'یافتن' },
  acting: {
    region: 'کار به جای کاربر دیگر',
    text: (name, role) => [
      'شما به جای ',
      `${name} (${role})`,
      ` کار می‌کنید. هر کاری انجام دهید به نام «مدیر به جای ${name}» ثبت می‌شود.`,
    ],
    ends: (minutes) => `پس از ${minutes} دقیقه خودبه‌خود پایان می‌یابد.`,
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
    hours_saved: 'ثبت شد.',
    account_linked: 'حساب به پرونده وصل شد.',
  },
  idle: {
    heading: 'هنوز این‌جا هستید؟',
    text: 'برای حفظ امنیت پرونده، تا ۲ دقیقهٔ دیگر از حساب خارج می‌شوید. آنچه نوشته‌اید و هنوز نفرستاده‌اید می‌ماند اگر ادامه بدهید.',
    stay: 'ادامه می‌دهم',
    signOut: 'خروج',
  },
  failed: { offline: 'به اینترنت وصل نیستید. پس از وصل‌شدن، دوباره دکمه را بزنید.' },
  account: {
    signInTitle: 'ورود بیماران',
    signInHeading: 'ورود بیماران',
    user: 'شمارهٔ پرونده یا ایمیل',
    userHint:
      'شمارهٔ پرونده روی برگه‌ای است که مطب به شما داده است. کارکنان مطب هم از همین‌جا وارد می‌شوند.',
    pass: 'رمز',
    show: 'رمز را هنگام نوشتن نشان بده',
    submit: 'ورود',
    sending: 'در حال ورود…',
    forgot:
      'رمز ندارید یا آن را فراموش کرده‌اید؟ با مطب تماس بگیرید؛ منشی به شما یک رمز یک‌بارمصرف می‌دهد.',
    noAccount: 'هنوز حساب ندارید؟',
    create: 'ساختن حساب بیمار',
    noAccountNeeded: 'برای گرفتن نوبت به حساب نیاز ندارید.',
    bookPlain: 'گرفتن نوبت با نام و شمارهٔ تلفن',
    wrong: 'شمارهٔ پرونده، ایمیل یا رمز درست نیست. دوباره امتحان کنید یا با مطب تماس بگیرید.',
    locked:
      'چند بار رمز نادرست وارد شد و ورود برای مدتی بسته است. کمی بعد دوباره امتحان کنید یا با مطب تماس بگیرید.',
    ended: 'برای حفظ امنیت پرونده، پس از مدتی بی‌کاری از حساب خارج شدید. دوباره وارد شوید.',
    expired: 'این رمز یک‌بارمصرف دیگر کار نمی‌کند. با مطب تماس بگیرید تا رمز تازه‌ای به شما بدهند.',
    signUpTitle: 'ساختن حساب بیمار',
    signUpHeading: 'ساختن حساب بیمار',
    first: 'نام',
    last: 'نام خانوادگی',
    contactLegend: 'شمارهٔ موبایل یا ایمیل',
    contactOptional: '(دست‌کم یکی)',
    tel: 'شمارهٔ موبایل',
    telHint: 'با عددهای فارسی یا انگلیسی، هر طور راحت‌ترید.',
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
    signInLink: 'ورود بیماران',
    // (proposal) as the booking form's summary
    summary: (n) => `${n} مورد را کامل کنید`,
    otpTitle: 'رمز یک‌بارمصرف',
    otpHeading: 'حساب شما ساخته شد',
    // (proposal)
    otpHeadingStaff: 'رمز یک‌بارمصرف',
    once: 'این رمز فقط همین یک بار نشان داده می‌شود.',
    onceRest: 'آن را یادداشت کنید یا از صفحه عکس بگیرید.',
    number: 'شمارهٔ پرونده',
    // (proposal) a staff login signs in with an email
    signInName: 'ایمیل ورود',
    otp: 'رمز یک‌بارمصرف',
    otpUse: 'با آن وارد شوید و رمز تازه‌ای بگذارید.',
    otpDays: 'این رمز تا ۷ روز کار می‌کند.',
    otpSpace: 'فاصلهٔ میان دو بخش مهم نیست.',
    copy: 'رونوشت رمز',
    // (proposal)
    copied: 'رمز رونوشت شد.',
    written: 'یادداشت کردم؛ ورود',
    giveIt: 'آن را به بیمار بدهید یا برایش بنویسید.',
    // (proposal)
    giveItStaff: 'آن را به صاحب این ورود بدهید یا برایش بنویسید.',
    print: 'چاپ برگهٔ ورود',
    // (proposal)
    back: 'بازگشت',
    slip: {
      page: 'ورود به صفحهٔ بیمار:',
      // (proposal)
      pageStaff: 'صفحهٔ ورود:',
      number: 'شمارهٔ پرونده:',
      otp: 'رمز یک‌بارمصرف:',
      first: 'در اولین ورود، رمز تازه‌ای انتخاب کنید که فقط خودتان بدانید.',
      phone: 'تلفن مطب:',
    },
    firstTitle: 'رمز تازه',
    firstHeading: 'رمز تازه‌ای بگذارید',
    firstLead:
      'رمزی که به شما داده شده فقط برای یک بار ورود است. رمزی انتخاب کنید که فقط خودتان بدانید.',
    changeHeading: 'تغییر رمز',
    current: 'رمز فعلی',
    newPass: 'رمز تازه',
    again: 'تکرار رمز تازه',
    hint: (min) => `دست‌کم ${min} نویسه. شمارهٔ پرونده، ایمیل یا همان رمز یک‌بارمصرف نباشد.`,
    staffHint: (min) => `دست‌کم ${min} نویسه. ایمیل ورود یا همان رمز یک‌بارمصرف نباشد.`,
    otherDevices: 'پس از تغییر رمز، این حساب در هر دستگاه دیگری که باز مانده است بسته می‌شود.',
    save: 'ثبت رمز تازه',
    cancel: 'انصراف',
    lockedPassword:
      'چند بار رمز نادرست وارد شد و تغییر رمز برای مدتی بسته است. کمی بعد دوباره امتحان کنید.',
  },
  // (proposal) the field errors of the account forms, in the booking form's manner
  errors: {
    first: { required: 'نام را بنویسید.', too_long: 'نام بیش از ۶۰ حرف است.' },
    last: { required: 'نام خانوادگی را بنویسید.', too_long: 'نام خانوادگی بیش از ۶۰ حرف است.' },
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
    current: { required: 'رمز فعلی را بنویسید.', invalid: 'رمز فعلی درست نیست.' },
    new: {
      required: 'رمز تازه را بنویسید.',
      too_short: 'رمز تازه کوتاه است.',
      too_long: 'رمز تازه بیش از اندازه بلند است.',
      weak: 'رمز تازه نباید شمارهٔ پرونده، ایمیل یا همان رمز یک‌بارمصرف باشد.',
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
  office: (doctor) => `Office of ${doctor}`,
  siteTitle: 'Patient page',
  roles: { admin: 'Admin', doctor: 'Doctor', assistant: 'Assistant', patient: 'Patient' },
  titles: { doctor: 'Doctor', optometrist: 'Optometrist' },
  signedInAs: 'Signed in as',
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
  search: { label: 'Search by name, phone or patient number', find: 'Find' },
  acting: {
    region: 'Acting as another user',
    text: (name, role) => [
      'You are acting as ',
      `${name} (${role})`,
      `. Everything you do is recorded as "admin as ${name}".`,
    ],
    // (proposal)
    ends: (minutes) => `It ends by itself in ${minutes} minutes.`,
    stop: 'Stop',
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
    hours_saved: 'Saved.',
    account_linked: 'The account was linked to the record.',
  },
  idle: {
    heading: 'Still here?',
    // (proposal) the second sentence, as the Persian
    text: 'To keep your record safe, you will be signed out in 2 minutes. What you have typed and not sent stays if you continue.',
    stay: 'I am continuing',
    signOut: 'Sign out',
  },
  // (proposal)
  failed: {
    offline: 'You are not connected to the internet. Once you are, press the button again.',
  },
  account: {
    signInTitle: 'Patient sign-in',
    signInHeading: 'Patient sign-in',
    user: 'Patient number or email',
    userHint:
      'Your patient number is on the slip the office gave you. Office staff sign in here too.',
    pass: 'Password',
    show: 'Show the password as I type',
    submit: 'Sign in',
    // (proposal)
    sending: 'Signing in…',
    forgot:
      'No password, or forgotten it? Phone the office. The assistant will give you a one-time password.',
    noAccount: 'No account yet?',
    create: 'Create a patient account',
    noAccountNeeded: 'You do not need an account to book.',
    bookPlain: 'Book with your name and phone number',
    wrong: 'The patient number, email or password is not right. Try again, or phone the office.',
    locked:
      'The password was wrong several times, so sign-in is paused for a while. Try again later, or phone the office.',
    ended:
      'To keep your record safe, you were signed out after a while without activity. Please sign in again.',
    // (proposal) A4, A5, A7 to A9 in English ("to be written" in the design)
    expired:
      'This one-time password no longer works. Phone the office and they will give you a new one.',
    signUpTitle: 'Create a patient account',
    signUpHeading: 'Create a patient account',
    first: 'First name',
    last: 'Last name',
    contactLegend: 'Mobile number or email',
    contactOptional: '(at least one)',
    tel: 'Mobile number',
    telHint: 'In Persian or English digits, as you prefer.',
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
    signInLink: 'Patient sign-in',
    summary: (n) => `Complete ${n} ${n === '1' ? 'thing' : 'things'}`,
    otpTitle: 'One-time password',
    otpHeading: 'Your account is ready',
    otpHeadingStaff: 'One-time password',
    once: 'It is shown only this once.',
    onceRest: 'Write it down, or take a picture of the screen.',
    number: 'Patient number',
    signInName: 'Sign-in email',
    otp: 'One-time password',
    otpUse: 'Sign in with it and choose a new password.',
    otpDays: 'It works for 7 days.',
    otpSpace: 'The space between the two parts does not matter.',
    copy: 'Copy the password',
    copied: 'The password is copied.',
    written: 'I have written it down. Sign in',
    giveIt: 'Give it to the patient or write it down for them.',
    // (proposal)
    giveItStaff: 'Give it to the person this sign-in belongs to, or write it down for them.',
    print: 'Print the sign-in slip',
    back: 'Back',
    slip: {
      page: 'Patient page:',
      // (proposal)
      pageStaff: 'Sign-in page:',
      number: 'Patient number:',
      otp: 'One-time password:',
      first: 'At your first sign-in, choose a new password that only you know.',
      phone: 'Office phone:',
    },
    firstTitle: 'New password',
    firstHeading: 'Choose a new password',
    firstLead: 'The password you were given works only once. Choose one that only you know.',
    changeHeading: 'Change password',
    current: 'Current password',
    newPass: 'New password',
    again: 'New password again',
    hint: (min) =>
      `At least ${min} characters. Not your patient number, your email or the one-time password.`,
    staffHint: (min) =>
      `At least ${min} characters. Not your sign-in email or the one-time password.`,
    // (proposal)
    otherDevices: 'Once the password is changed, this account is signed out on every other device.',
    save: 'Save the new password',
    cancel: 'Cancel',
    lockedPassword:
      'The password was wrong several times, so changing it is paused for a while. Try again later.',
  },
  errors: {
    first: { required: 'Write your first name.', too_long: 'The first name is over 60 letters.' },
    last: { required: 'Write your last name.', too_long: 'The last name is over 60 letters.' },
    tel: {
      required: 'Write a mobile number or an email; one is enough.',
      invalid: 'Write the whole mobile number, like 0912 000 1234.',
    },
    email: {
      required: 'Write a mobile number or an email; one is enough.',
      invalid: 'Write the whole email address.',
      too_long: 'The email address is too long.',
      taken: 'This email cannot be used. Please phone the office.',
    },
    consent: { required: 'To create the account, tick the agreement.' },
    current: {
      required: 'Write your current password.',
      invalid: 'The current password is not right.',
    },
    new: {
      required: 'Write a new password.',
      too_short: 'The new password is too short.',
      too_long: 'The new password is too long.',
      weak: 'The new password must not be your patient number, your email or the one-time password.',
    },
    again: {
      required: 'Write the new password again.',
      mismatch: 'The two passwords are not the same. Please type them again.',
    },
  },
  placeholder: 'This section is not built yet.',
  // W9
  refused: {
    heading: 'This page is not open to this account',
    lead: 'If you think you should see it, ask the office’s admin.',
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
