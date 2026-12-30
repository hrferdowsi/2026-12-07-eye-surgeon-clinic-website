// (cr-8-T40) The words of the admin pages (admin.fa.html #home, #users, #user-new, #act-start;
// DS-80; R56, R58, R84). Persian first; English pages say the same.
import type {
  AdminRequestKind,
  AdminRequestStatus,
  CoreLang,
  DoctorTitle,
  LoginStatus,
} from '@clinic/shared/core'
import { names as namesFa } from './forms-fa.js'

type Codes = Partial<
  Record<'required' | 'invalid' | 'too_long' | 'too_short' | 'taken' | 'chars', string>
>

export interface AdminDict {
  navLabel: string
  nav: { home: string; users: string; requests: string; figures: string; history: string }
  optional: string
  back: string
  cancel: string
  titles: Record<DoctorTitle, string>
  statuses: Record<LoginStatus, string>
  kinds: Record<AdminRequestKind, string>
  requestStatus: Record<AdminRequestStatus, string>
  from: (name: string, role: string) => string
  users: {
    title: string
    q: string
    role: string
    status: string
    all: string
    from: string
    to: string
    year: string
    month: string
    day: string
    show: string
    caption: (n: string, total: string) => string
    captionNote: string
    export: string
    cols: {
      name: string
      role: string
      signIn: string
      status: string
      linked: string
      created: string
      last: string
      actions: string
    }
    none: string
    never: string
    noMatch: string
    disable: string
    enable: string
    newUser: string
    note: string
    page: (n: string, of: string) => string
    prev: string
    next: string
    pager: string
    errors: Partial<Record<'q' | 'from' | 'to', Codes>>
    /** (bugs cr-8-sit10-mobile-3, cr-8-c15-regression-1; admin.fa.html#users) the row actions */
    password: string
    passwordNote: string
    /** (bug cr-11-sit3-functional-3-01) The form was sent a second time. For marketing. */
    passwordReused: string
    staffTick: string
    /** (1.18.0) the 409 of a users op */
    problems: Record<'self' | 'last_admin', string>
  }
  newUser: {
    title: string
    names: Record<'first_fa' | 'last_fa' | 'first_en' | 'last_en', string>
    role: string
    title2: string
    title2Note: string
    titles: Record<DoctorTitle, string>
    titleHint: string
    email: string
    emailHint: string
    /** (R56, BA-105) content/messages.md, "Two staff and sign-in strings". */
    calendar: string
    /** `n`, the bookings to come, when the server sends it. */
    calendarOf: (name: string, n: string | null, one: boolean) => string
    calendarNew: string
    calendarHint: string
    create: string
    problems: Record<'email_taken' | 'token_reused', string>
    errors: Partial<
      Record<
        'first_fa' | 'last_fa' | 'first_en' | 'last_en' | 'role' | 'title' | 'email' | 'doctor',
        Codes
      >
    >
  }
  act: {
    reason: string
    reasonHint: string
    problems: Record<'admin' | 'disabled', string>
    errors: Partial<Record<'reason', Codes>>
  }
}

const fa: AdminDict = {
  navLabel: 'مدیریت',
  nav: {
    home: 'خانه',
    users: 'کاربران',
    requests: 'درخواست‌ها',
    figures: 'آمار مطب',
    history: 'سابقهٔ دسترسی و تغییرات',
  },
  optional: '(اختیاری)',
  back: 'کاربران',
  cancel: 'انصراف',
  titles: { doctor: 'پزشک', optometrist: 'بینایی‌سنج' },
  statuses: {
    active: 'فعال',
    must_change: 'باید رمز را عوض کند',
    locked: 'بسته موقت (رمز نادرست)',
    disabled: 'بسته شده',
  },
  kinds: {
    general: 'درخواست دیگر',
    archive: 'بایگانی پرونده',
    delete: 'حذف پرونده',
    merge: 'یکی کردن دو پرونده',
    detail_change: 'تغییر مشخصات',
  },
  requestStatus: { open: 'باز', done: 'انجام شد', declined: 'انجام نشد' },
  from: (name, role) => `از ${name}، ${role}`,
  users: {
    title: 'کاربران',
    q: 'نام، شماره یا ایمیل',
    role: 'نقش',
    status: 'وضعیت',
    all: 'همه',
    from: 'ساخته شده از',
    to: 'تا',
    year: 'سال',
    month: 'ماه',
    day: 'روز',
    show: 'نمایش',
    caption: (n, total) => `${n} کاربر از ${total}`,
    captionNote: 'خروجی همین ردیف‌ها را می‌دهد و در سابقه ثبت می‌شود.',
    export: 'خروجی برای اکسل',
    cols: {
      name: 'نام',
      role: 'نقش',
      signIn: 'ورود با',
      status: 'وضعیت',
      linked: 'پرونده‌های وصل',
      created: 'ساخته شده',
      last: 'آخرین ورود',
      actions: 'کارها',
    },
    none: 'ندارد',
    never: 'هنوز وارد نشده',
    noMatch: 'کاربری با این شرایط نیست.',
    disable: 'بستن حساب',
    enable: 'باز کردن حساب',
    newUser: 'حساب تازه برای کارکنان',
    note: 'حساب کارکنان حذف نمی‌شود، بسته می‌شود: دیگر وارد نمی‌شوند و نامشان روی نوشته‌هایشان می‌ماند. آخرین مدیر فعال را نمی‌توان بست. به جای مدیر دیگر نمی‌توان کار کرد.',
    page: (n, of) => `صفحهٔ ${n} از ${of}`,
    prev: 'صفحهٔ قبل',
    next: 'صفحهٔ بعد',
    pager: 'صفحه‌های فهرست',
    errors: {
      q: { too_long: 'حداکثر ۸۰ حرف.' },
      from: { invalid: 'این تاریخ وجود ندارد.' },
      to: { invalid: 'این تاریخ وجود ندارد.' },
    },
    password: 'رمز تازه',
    passwordNote:
      'رمز فعلی این حساب از کار می‌افتد و هر جا باز مانده باشد بسته می‌شود. پیامک یا ایمیلی فرستاده نمی‌شود؛ رمز را خودتان به او می‌دهید.',
    passwordReused:
      'با این فرم پیش‌تر یک رمز ساخته شده است و آن رمز دوباره نشان داده نمی‌شود. اگر آن را ندارید، رمز تازه‌ای بسازید؛ رمز قبلی از کار می‌افتد.', // W9
    staffTick: 'بررسی کردم که درخواست‌کننده خود صاحب این حساب است.',
    problems: {
      self: 'حساب خودتان را نمی‌توانید ببندید.',
      last_admin: 'آخرین مدیر فعال را نمی‌توان بست.',
    },
  },
  newUser: {
    title: 'حساب تازه برای کارکنان',
    names: {
      first_fa: 'نام',
      last_fa: 'نام خانوادگی',
      first_en: 'نام به انگلیسی',
      last_en: 'نام خانوادگی به انگلیسی',
    },
    role: 'نقش',
    title2: 'عنوان',
    title2Note: '(فقط برای نقش پزشک)',
    titles: { doctor: 'پزشک', optometrist: 'بینایی‌سنج (اپتومتریست)' },
    titleHint: 'بینایی‌سنج همان دسترسی پزشک را دارد؛ فقط نام و تقویمش جداست.',
    email: 'ایمیل',
    emailHint: 'با این ایمیل وارد می‌شود.',
    calendar: 'این پزشک از کدام تقویم استفاده می‌کند؟',
    calendarOf: (name, n) => (n === null ? `تقویم ${name}` : `تقویم ${name} (${n} نوبت پیش رو)`),
    calendarNew: 'یک تقویم تازه و خالی',
    calendarHint: 'اگر تقویم موجود را انتخاب کنید، نوبت‌های آن در همین حساب دیده می‌شود.',
    create: 'ساختن حساب و نشان دادن رمز یک‌بارمصرف',
    problems: {
      email_taken: 'این ایمیل برای حساب دیگری است.',
      token_reused: 'این فرم پیش‌تر فرستاده شده است؛ فهرست کاربران را ببینید.',
    },
    errors: {
      // (proposal) here the first pair is in Persian letters only; the rest as "Names (cr-11-3)"
      first_fa: { ...namesFa.first, chars: 'نام را فقط با حروف فارسی بنویسید، بدون عدد و نشانه.' },
      last_fa: {
        ...namesFa.last,
        chars: 'نام خانوادگی را فقط با حروف فارسی بنویسید، بدون عدد و نشانه.',
      },
      first_en: { ...namesFa.first_en, required: 'نام به انگلیسی را بنویسید.' },
      last_en: { ...namesFa.last_en, required: 'نام خانوادگی به انگلیسی را بنویسید.' },
      role: { required: 'نقش را انتخاب کنید.', invalid: 'نقش را انتخاب کنید.' },
      title: { invalid: 'عنوان را انتخاب کنید.' },
      email: {
        required: 'ایمیل را بنویسید.',
        invalid: 'ایمیل را درست بنویسید، مثل name@example.com.',
        taken: 'این ایمیل برای حساب دیگری است.',
      },
      doctor: {
        required: 'مشخص کنید این پزشک از کدام تقویم استفاده می‌کند.',
        invalid: 'این تقویم را نمی‌توان داد.',
      },
    },
  },
  act: {
    reason: 'دلیل (لازم)',
    reasonHint: 'حداکثر ۲۰۰ حرف. در سابقهٔ دسترسی و تغییرات ثبت می‌شود.',
    problems: {
      admin: 'به جای مدیر دیگر نمی‌توان کار کرد.',
      disabled: 'این حساب بسته است.',
    },
    errors: {
      reason: {
        required: 'دلیل را بنویسید.',
        too_short: 'دلیل را کامل‌تر بنویسید (دست‌کم ۵ حرف).',
        too_long: 'دلیل حداکثر ۲۰۰ حرف است.',
      },
    },
  },
}

const en: AdminDict = {
  navLabel: 'Administration',
  nav: {
    home: 'Home',
    users: 'Users',
    requests: 'Requests',
    figures: 'Office figures',
    history: 'Access and change history',
  },
  optional: '(optional)',
  back: 'Users',
  cancel: 'Cancel',
  titles: { doctor: 'Doctor', optometrist: 'Optometrist' },
  statuses: {
    active: 'Active',
    must_change: 'Must change password',
    locked: 'Locked (wrong password)',
    disabled: 'Closed',
  },
  kinds: {
    general: 'Other request',
    archive: 'Archive a record',
    delete: 'Delete a record',
    merge: 'Merge two records',
    detail_change: 'Change of details',
  },
  requestStatus: { open: 'Open', done: 'Done', declined: 'Not done' },
  from: (name, role) => `From ${name}, ${role}`,
  users: {
    title: 'Users',
    q: 'Name, number or email',
    role: 'Role',
    status: 'Status',
    all: 'All',
    from: 'Created from',
    to: 'To',
    year: 'Year',
    month: 'Month',
    day: 'Day',
    show: 'Show',
    caption: (n, total) => `${n} of ${total} users`,
    captionNote: 'The export contains these rows and is recorded in the history.',
    export: 'Export for Excel',
    cols: {
      name: 'Name',
      role: 'Role',
      signIn: 'Signs in with',
      status: 'Status',
      linked: 'Linked records',
      created: 'Created',
      last: 'Last sign-in',
      actions: 'Actions',
    },
    none: 'None',
    never: 'Not yet',
    noMatch: 'No user matches.',
    disable: 'Close account',
    enable: 'Reopen account',
    newUser: 'New staff account',
    note: 'Staff accounts are closed, not deleted: they can no longer sign in and their name stays on what they wrote. The last active admin cannot be closed. You cannot act as another admin.',
    page: (n, of) => `Page ${n} of ${of}`,
    prev: 'Previous page',
    next: 'Next page',
    pager: 'Pages of the list',
    errors: {
      q: { too_long: 'Up to 80 characters.' },
      from: { invalid: 'This date does not exist.' },
      to: { invalid: 'This date does not exist.' },
    },
    password: 'New password',
    passwordNote:
      'The account’s current password stops working, and it is signed out wherever it is open. No text or email is sent: you give the password to them yourself.',
    passwordReused:
      'A password was already made with this form, and it is not shown again. If you do not have it, make a new one; the earlier one then stops working.', // W9
    staffTick: 'I have checked that the person asking owns this account.',
    problems: {
      self: 'You cannot close your own account.',
      last_admin: 'The last active admin cannot be closed.',
    },
  },
  newUser: {
    title: 'New staff account',
    // (proposal) the first pair; the page is only drawn in Persian
    names: {
      first_fa: 'First name in Persian',
      last_fa: 'Last name in Persian',
      first_en: 'First name in English',
      last_en: 'Last name in English',
    },
    role: 'Role',
    title2: 'Title',
    title2Note: '(doctors only)',
    titles: { doctor: 'Doctor', optometrist: 'Optometrist' },
    titleHint: 'An optometrist has the same access as a doctor; only the name and calendar differ.',
    email: 'Email',
    emailHint: 'They sign in with this email.',
    calendar: 'Which calendar does this doctor use?',
    calendarOf: (name, n, one) =>
      n === null
        ? `${name}’s calendar`
        : `${name}’s calendar (${n} upcoming ${one ? 'booking' : 'bookings'})`,
    calendarNew: 'A new, empty calendar',
    calendarHint: 'Choose the existing one to see its bookings in this account.',
    create: 'Create the account and show the one-time password',
    problems: {
      email_taken: 'This email belongs to another account.',
      token_reused: 'This form was already sent; see the users list.',
    },
    errors: {
      // (proposal)
      first_fa: {
        required: 'Enter the first name in Persian.',
        chars: 'Use only Persian letters for the first name in Persian.',
        too_long: 'The first name in Persian is longer than 40 letters.',
      },
      last_fa: {
        required: 'Enter the last name in Persian.',
        chars: 'Use only Persian letters for the last name in Persian.',
        too_long: 'The last name in Persian is longer than 40 letters.',
      },
      first_en: {
        required: 'Enter the first name in English.',
        chars: 'Use only English letters for the first name in English.',
        too_long: 'The first name in English is longer than 40 letters.',
      },
      last_en: {
        required: 'Enter the last name in English.',
        chars: 'Use only English letters for the last name in English.',
        too_long: 'The last name in English is longer than 40 letters.',
      },
      role: { required: 'Choose the role.', invalid: 'Choose the role.' },
      title: { invalid: 'Choose the title.' },
      email: {
        required: 'Enter the email.',
        invalid: 'Enter the email in full, for example name@example.com.',
        taken: 'This email belongs to another account.',
      },
      doctor: {
        required: 'Choose which calendar this doctor uses.',
        invalid: 'This calendar cannot be given.',
      },
    },
  },
  act: {
    reason: 'Reason (required)',
    reasonHint: 'Up to 200 characters. Recorded in the access and change history.',
    problems: {
      admin: 'You cannot act as another admin.',
      disabled: 'This account is closed.',
    },
    errors: {
      reason: {
        required: 'Write the reason.',
        too_short: 'Write a fuller reason (at least 5 characters).',
        too_long: 'The reason is up to 200 characters.',
      },
    },
  },
}

export const adminDict = (lang: CoreLang): AdminDict => (lang === 'fa' ? fa : en)
