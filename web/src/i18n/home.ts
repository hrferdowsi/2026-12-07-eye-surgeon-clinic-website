// (cr-11-T38) The words of the homes of cards, the profile page and the admin's acting pages:
// content/messages.md, "The portal's home, cards and profile menu" and "Acting as a user: the
// look-up"; the profile's from the mockups (portal.*.html#profile, admin.fa.html#act-profile).
// "(proposal)" marks words neither gives; they are listed in the cycle's report.
import type { CoreLang } from '@clinic/shared/core'

export interface HomeDict {
  title: string
  openRecord: (name: string) => string
  /** (DS-113, BA-146) After the first day, on the card of the visits that must change. */
  phonePatient: string
  /** The staff cards: a name, and the line with something waiting or with nothing. */
  visits: {
    name: string
    /** `m`, the number in the office, when the server sends it (1.27.6). */
    line: (n: string, m?: string) => string
    none: string
    next: string
  }
  patients: { name: string; line: string; lineDoctor: string }
  messages: { name: string; line: (n: string) => string; none: string }
  requests: { name: string; line: (n: string) => string; none: string }
  myRequests: { name: string; line: (n: string) => string; none: string }
  followUps: { name: string; line: (n: string) => string; none: string }
  hours: { name: string; line: string }
  users: { name: string; line: string }
  act: { name: string; line: string }
  reports: { name: string; line: string }
  history: { name: string; line: string }
  patient: {
    next: string
    /** Begins the line under the date. */
    withDoctor: (name: string) => string
    seeOrCancel: string
    book: { name: string; line: string }
    messages: { name: string; line: (n: string) => string; none: string }
    details: { name: string; line: string }
    visits: { name: string; line: string }
    people: { name: string; line: (n: string) => string }
  }
  profile: {
    title: string
    number: string
    email: string
    role: string
    name: string
    tel: string
    status: string
    created: string
    last: string
    linked: string
    none: string
    never: string
    correctStaff: string
    correctPatient: string
    correctLink: string
  }
  acting: {
    title: string
    lead: string
    q: string
    role: string
    all: string
    search: string
    found: (n: string, q: string, one: boolean) => string
    foundRole: (n: string, one: boolean) => string
    none: (q: string) => string
    noneRole: string
    limited: string
    open: string
    last: string
    startHeading: string
    note: string
    newPassword: string
    errors: {
      q: { required: string; too_short: string; too_long: string }
      role: { invalid: string }
    }
  }
}

const fa: HomeDict = {
  title: 'خانه',
  openRecord: (name) => `پروندهٔ باز: ${name}`,
  phonePatient: 'به بیمار تلفن بزنید',
  visits: {
    name: 'نوبت‌های امروز',
    line: (n, m) => (m === undefined ? `${n} نوبت` : `${n} نوبت، ${m} نفر در مطب`),
    none: 'امروز نوبتی نیست',
    next: 'بعدی:',
  },
  patients: {
    name: 'بیماران',
    line: 'پیدا کردن یا ساختن پرونده',
    lineDoctor: 'پیدا کردن پرونده',
  },
  messages: { name: 'پیام‌ها', line: (n) => `${n} پیام تازه`, none: 'پیام تازه‌ای نیست' },
  requests: {
    name: 'درخواست‌ها',
    line: (n) => `${n} درخواست منتظر شماست`,
    none: 'درخواستی منتظر نیست',
  },
  myRequests: {
    name: 'درخواست‌های من',
    line: (n) => `${n} درخواست به مدیر، در انتظار`,
    none: 'درخواستی منتظر نیست',
  },
  followUps: {
    name: 'معاینه‌های پس از عمل',
    line: (n) => `${n} معاینه تا ۱۴ روز دیگر`,
    none: 'تا ۱۴ روز دیگر معاینه‌ای نیست',
  },
  hours: { name: 'برنامهٔ مطب', line: 'ساعت پزشکان و روزهای بسته' },
  users: { name: 'کاربران', line: 'حساب‌ها و رمز یک‌بارمصرف' },
  act: { name: 'کار به جای کاربر', line: 'دیدن سایت از چشم یک کاربر، با ثبت دلیل' },
  reports: { name: 'آمار مطب', line: 'نوبت‌ها، جراحی‌ها، پرداخت‌ها' },
  history: { name: 'سابقهٔ دسترسی و تغییرات', line: 'چه کسی، چه زمانی، چه کاری' },
  patient: {
    next: 'نوبت بعدی',
    withDoctor: (name) => `با ${name}`,
    seeOrCancel: 'دیدن یا لغو نوبت',
    book: { name: 'گرفتن نوبت', line: 'برای خودتان یا یکی از افراد این حساب' },
    messages: {
      name: 'پیام‌ها و پروندهٔ پزشکی',
      line: (n) => `${n} پرسش منتظر پاسخ شماست`,
      none: 'پیام تازه‌ای نیست',
    },
    details: { name: 'مشخصات شما', line: 'دیدن مشخصات یا درخواست تغییر' },
    visits: { name: 'نوبت‌ها', line: 'نوبت‌های پیش رو و گذشته' },
    people: { name: 'افراد این حساب', line: (n) => `${n} نفر` },
  },
  profile: {
    title: 'مشخصات من',
    number: 'شمارهٔ ورود',
    email: 'ایمیل',
    role: 'نقش',
    name: 'نام',
    tel: 'شمارهٔ موبایل',
    status: 'وضعیت',
    created: 'حساب ساخته شده',
    last: 'آخرین ورود',
    linked: 'پرونده‌های وصل',
    none: 'ثبت نشده',
    never: 'هنوز وارد نشده',
    correctStaff: 'برای اصلاح نام یا ایمیل، از مدیر بخواهید.',
    correctPatient: 'برای دیدن یا اصلاح مشخصات پرونده:', // (proposal)
    correctLink: 'مشخصات شما',
  },
  acting: {
    title: 'کار به جای کاربر',
    lead: 'کاربر را پیدا کنید، مشخصات او را ببینید و با ثبت دلیل، سایت را از چشم او ببینید. هر کاری انجام دهید به نام «مدیر به جای او» ثبت می‌شود. به جای مدیر دیگر نمی‌توان کار کرد.',
    q: 'نام، ایمیل، شمارهٔ پرونده یا شمارهٔ ورود کاربر',
    role: 'نقش',
    all: 'همه',
    search: 'جست‌وجو',
    found: (n, q) => `${n} کاربر برای «${q}»`,
    foundRole: (n) => `${n} کاربر با این نقش`, // (proposal)
    none: (q) =>
      `کاربری برای «${q}» پیدا نشد. املا را بررسی کنید یا با شمارهٔ پرونده جست‌وجو کنید. بیماری که حساب ندارد در این فهرست نیست.`,
    noneRole: 'کاربری با این نقش نیست.', // (proposal)
    limited:
      'در زمان کوتاهی جست‌وجوهای زیادی انجام شده است؛ لطفاً یک دقیقهٔ دیگر دوباره جست‌وجو کنید.',
    open: 'مشخصات',
    last: 'آخرین ورود',
    startHeading: 'کار به جای این کاربر',
    note: 'همان صفحه‌ها و همان دسترسی او را خواهید داشت، تا ۳۰ دقیقه یا تا وقتی «پایان» را بزنید. رمز و ایمیل ورود او را از این راه نمی‌توان عوض کرد. شروع، پایان و دلیل در سابقه ثبت می‌شود.',
    newPassword: 'رمز یک‌بارمصرف تازه',
    errors: {
      q: {
        required: 'نام، ایمیل یا شماره را بنویسید، یا یک نقش انتخاب کنید.',
        too_short: 'دست‌کم ۲ حرف بنویسید.', // (proposal)
        too_long: 'حداکثر ۸۰ حرف.',
      },
      role: { invalid: 'یک نقش از فهرست انتخاب کنید.' }, // (proposal)
    },
  },
}

const en: HomeDict = {
  title: 'Home',
  openRecord: (name) => `Open record: ${name}`,
  phonePatient: 'phone the patient',
  visits: {
    name: 'Today’s visits',
    line: (n, m) => (m === undefined ? `${n} booked` : `${n} booked, ${m} in the office`),
    none: 'No visits today',
    next: 'next:',
  },
  patients: { name: 'Patients', line: 'Find or create a record', lineDoctor: 'Find a record' }, // the doctor's: (proposal)
  messages: { name: 'Messages', line: (n) => `${n} new`, none: 'Nothing new' },
  requests: { name: 'Requests', line: (n) => `${n} waiting for you`, none: 'Nothing waiting' },
  myRequests: {
    name: 'My requests',
    line: (n) => `${n} waiting for the admin`, // (proposal)
    none: 'Nothing waiting',
  },
  followUps: {
    name: 'Check-ups after an operation',
    line: (n) => `${n} in the next 14 days`,
    none: 'None in the next 14 days',
  },
  hours: { name: 'Office hours', line: 'Doctors’ hours and closed days' },
  users: { name: 'Users', line: 'Accounts and one-time passwords' },
  act: { name: 'Act as a user', line: 'See the site as they do; the reason is recorded' },
  reports: { name: 'Office figures', line: 'Visits, operations, payments' },
  history: { name: 'Access and change history', line: 'Who, when, what' },
  patient: {
    next: 'Next visit',
    withDoctor: (name) => `With ${name}`,
    seeOrCancel: 'see or cancel the visit',
    book: { name: 'Book a visit', line: 'For yourself or someone on this account' },
    messages: {
      name: 'Messages and medical record',
      line: (n) => `${n} waiting for your answer`,
      none: 'Nothing new',
    },
    details: { name: 'Your details', line: 'See them or ask for a change' },
    visits: { name: 'Visits', line: 'Upcoming and past' },
    people: { name: 'People on this account', line: (n) => `${n} people` },
  },
  profile: {
    title: 'My profile',
    number: 'Sign-in number',
    email: 'Email',
    role: 'Role',
    name: 'Name',
    tel: 'Mobile number',
    status: 'Status',
    created: 'Account created',
    last: 'Last sign-in',
    linked: 'Linked records',
    none: 'Not recorded',
    never: 'Not signed in yet',
    correctStaff: 'To correct your name or email, ask the admin.',
    correctPatient: 'To see or correct the details on your record:', // (proposal)
    correctLink: 'Your details',
  },
  acting: {
    title: 'Act as a user',
    lead: 'Find the user, check their profile, give a reason, and see the site as they do. Everything you do is recorded as “admin as” that user. You cannot act as another admin.',
    q: 'The user’s name, email, patient number or sign-in number',
    role: 'Role',
    all: 'All',
    search: 'Search',
    found: (n, q, one) => (one ? `1 user for “${q}”` : `${n} users for “${q}”`),
    foundRole: (n, one) => (one ? '1 user with this role' : `${n} users with this role`), // (proposal)
    none: (q) =>
      `No user found for “${q}”. Check the spelling, or search by patient number. A patient without an account is not listed here.`,
    noneRole: 'No user has this role.', // (proposal)
    limited: 'There have been many searches in a short time; please search again in a minute.',
    open: 'Details',
    last: 'Last sign-in',
    startHeading: 'Act as this user',
    // (proposal) the English of admin.fa.html#act-profile
    note: 'You will have the same pages and the same access as this user, for 30 minutes or until you press “Stop acting”. Their password and sign-in email cannot be changed this way. The start, the end and the reason are recorded in the history.',
    newPassword: 'New one-time password',
    errors: {
      q: {
        required: 'Enter a name, email or number, or choose a role.',
        too_short: 'Enter at least 2 characters.', // (proposal)
        too_long: 'Up to 80 characters.',
      },
      role: { invalid: 'Choose a role from the list.' }, // (proposal)
    },
  },
}

export const homeDict = (lang: CoreLang): HomeDict => (lang === 'fa' ? fa : en)
