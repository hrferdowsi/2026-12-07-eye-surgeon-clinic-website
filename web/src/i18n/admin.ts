// (cr-8-T40) The words of the admin pages (admin.fa.html #home, #users, #user-new, #act-start;
// DS-80; R56, R58, R84). Persian first; English pages say the same.
import type {
  AdminRequestKind,
  AdminRequestStatus,
  CoreLang,
  DoctorTitle,
  LoginStatus,
} from '@clinic/shared/core'

type Codes = Partial<Record<'required' | 'invalid' | 'too_long' | 'too_short' | 'taken', string>>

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
  home: {
    title: string
    open: string
    none: string
    all: string
    reply: string
    tasks: string
    taskUsers: string
    taskNew: string
    taskAct: string
    people: string
  }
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
    actAs: string
    password: string
    passwordNote: string
    staffTick: string
    /** (1.18.0) the 409 of a users op */
    problems: Record<'self' | 'last_admin', string>
  }
  newUser: {
    title: string
    nameFa: string
    nameEn: string
    role: string
    title2: string
    titleHint: string
    email: string
    emailHint: string
    calendar: string
    calendarNone: string
    create: string
    problems: Record<'email_taken' | 'token_reused', string>
    errors: Partial<Record<'name_fa' | 'name_en' | 'role' | 'title' | 'email' | 'doctor', Codes>>
  }
  act: {
    title: string
    who: string
    choose: string
    reason: string
    reasonHint: string
    start: string
    none: string
    problems: Record<'admin' | 'disabled', string> & { search_limited?: string }
    errors: Partial<Record<'login' | 'reason', Codes>>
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
  back: 'بازگشت به کاربران',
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
  home: {
    title: 'مدیریت',
    open: 'درخواست‌های باز',
    none: 'درخواست بازی نیست.',
    all: 'همهٔ درخواست‌ها، از هر نقش',
    reply: 'پاسخ',
    tasks: 'کارهای مدیر',
    taskUsers: 'کاربران: ساختن، بستن حساب، رمز یک‌بارمصرف',
    taskNew: 'حساب تازه برای کارکنان',
    taskAct: 'کار به جای یک کاربر',
    people: 'حساب‌ها',
  },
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
    actAs: 'کار به جای او',
    password: 'رمز تازه',
    passwordNote:
      'رمز فعلی این حساب از کار می‌افتد و هر جا باز مانده باشد بسته می‌شود. پیامک یا ایمیلی فرستاده نمی‌شود؛ رمز را خودتان به او می‌دهید.',
    staffTick: 'بررسی کردم که درخواست‌کننده خود صاحب این حساب است.',
    problems: {
      self: 'حساب خودتان را نمی‌توانید ببندید.',
      last_admin: 'آخرین مدیر فعال را نمی‌توان بست.',
    },
  },
  newUser: {
    title: 'حساب تازه برای کارکنان',
    nameFa: 'نام به فارسی',
    nameEn: 'نام به انگلیسی',
    role: 'نقش',
    title2: 'عنوان (فقط برای نقش پزشک)',
    titleHint: 'بینایی‌سنج همان دسترسی پزشک را دارد؛ فقط نام و تقویمش جداست.',
    email: 'ایمیل',
    emailHint: 'با این ایمیل وارد می‌شود.',
    calendar: 'تقویم موجود بدون حساب (فقط برای پزشک)',
    calendarNone: 'تقویم تازه',
    create: 'ساختن حساب و نشان دادن رمز یک‌بارمصرف',
    problems: {
      email_taken: 'این ایمیل برای حساب دیگری است.',
      token_reused: 'این فرم پیش‌تر فرستاده شده است؛ فهرست کاربران را ببینید.',
    },
    errors: {
      name_fa: { required: 'نام به فارسی را بنویسید.', too_long: 'حداکثر ۸۰ حرف.' },
      name_en: { required: 'نام به انگلیسی را بنویسید.', too_long: 'حداکثر ۸۰ حرف.' },
      role: { required: 'نقش را انتخاب کنید.', invalid: 'نقش را انتخاب کنید.' },
      title: { invalid: 'عنوان را انتخاب کنید.' },
      email: {
        required: 'ایمیل را بنویسید.',
        invalid: 'ایمیل را درست بنویسید، مثل name@example.com.',
        taken: 'این ایمیل برای حساب دیگری است.',
      },
      doctor: { invalid: 'این تقویم را نمی‌توان داد.' },
    },
  },
  act: {
    title: 'کار به جای یک کاربر',
    who: 'کاربر',
    choose: 'انتخاب کنید',
    reason: 'دلیل (لازم)',
    reasonHint: 'حداکثر ۲۰۰ حرف. در سابقهٔ دسترسی و تغییرات ثبت می‌شود.',
    start: 'شروع',
    none: 'کاربری نیست که بتوان به جایش کار کرد.',
    problems: {
      admin: 'به جای مدیر دیگر نمی‌توان کار کرد.',
      disabled: 'این حساب بسته است.',
    },
    errors: {
      login: { required: 'کاربر را انتخاب کنید.', invalid: 'کاربر را انتخاب کنید.' },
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
  back: 'Back to users',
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
  home: {
    // "Administration" is too wide for 360 px at 200% text
    title: 'Admin',
    open: 'Open requests',
    none: 'No open request.',
    all: 'All requests, from every role',
    reply: 'Reply',
    tasks: 'Administrator tasks',
    taskUsers: 'Users: create, close an account, one-time password',
    taskNew: 'New staff account',
    taskAct: 'Act as a user',
    people: 'Accounts',
  },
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
    captionNote: 'The export gives these rows and is recorded in the history.',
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
    note: 'Staff accounts are closed, not deleted: they can no longer sign in and their name stays on what they wrote. The last active administrator cannot be closed. You cannot act as another administrator.',
    page: (n, of) => `Page ${n} of ${of}`,
    prev: 'Previous page',
    next: 'Next page',
    pager: 'Pages of the list',
    errors: {
      q: { too_long: 'Up to 80 characters.' },
      from: { invalid: 'This date does not exist.' },
      to: { invalid: 'This date does not exist.' },
    },
    actAs: 'Work as them',
    password: 'New password',
    passwordNote:
      'The account’s current password stops working, and it is signed out wherever it is open. No text or email is sent: you give the password to them yourself.',
    staffTick: 'I have checked that the person asking owns this account.',
    problems: {
      self: 'You cannot close your own account.',
      last_admin: 'The last active administrator cannot be closed.',
    },
  },
  newUser: {
    title: 'New staff account',
    nameFa: 'Name in Persian',
    nameEn: 'Name in English',
    role: 'Role',
    title2: 'Title (doctors only)',
    titleHint: 'An optometrist has the same access as a doctor; only the name and calendar differ.',
    email: 'Email',
    emailHint: 'They sign in with this email.',
    calendar: 'Existing calendar without an account (doctors only)',
    calendarNone: 'A new calendar',
    create: 'Create the account and show the one-time password',
    problems: {
      email_taken: 'This email belongs to another account.',
      token_reused: 'This form was already sent; see the users list.',
    },
    errors: {
      name_fa: { required: 'Write the name in Persian.', too_long: 'Up to 80 characters.' },
      name_en: { required: 'Write the name in English.', too_long: 'Up to 80 characters.' },
      role: { required: 'Choose the role.', invalid: 'Choose the role.' },
      title: { invalid: 'Choose the title.' },
      email: {
        required: 'Write the email.',
        invalid: 'Write the email in full, like name@example.com.',
        taken: 'This email belongs to another account.',
      },
      doctor: { invalid: 'This calendar cannot be given.' },
    },
  },
  act: {
    title: 'Act as a user',
    who: 'User',
    choose: 'Choose',
    reason: 'Reason (required)',
    reasonHint: 'Up to 200 characters. Recorded in the access and change history.',
    start: 'Start',
    none: 'There is no user you can act as.',
    problems: {
      admin: 'You cannot act as another administrator.',
      disabled: 'This account is closed.',
    },
    errors: {
      login: { required: 'Choose the user.', invalid: 'Choose the user.' },
      reason: {
        required: 'Write the reason.',
        too_short: 'Write a fuller reason (at least 5 characters).',
        too_long: 'The reason is up to 200 characters.',
      },
    },
  },
}

export const adminDict = (lang: CoreLang): AdminDict => (lang === 'fa' ? fa : en)
