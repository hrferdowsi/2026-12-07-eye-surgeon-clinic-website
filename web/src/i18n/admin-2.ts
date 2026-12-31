// (cr-8-T40 part 2) The words of the requests pages (DS-78, DS-79), the merge (BA-55), the
// record's archive, restore and delete forms (R64, BA-56), the history (R88) and the figures
// (DS-81; R85, R97), in Persian and English. Persian from admin.fa.html and staff.fa.html; the
// rest is approved or written by marketing ("Words for the build, 2026-12-31", cr-11-T58).
import type {
  AdminRequestKind,
  CoreLang,
  Lang,
  PayMethod,
  Satisfaction,
  SwitchRow,
  SuggestPlace,
} from '@clinic/shared/core'

type Codes = Partial<Record<string, string>>

export interface Admin2Dict {
  sep: string
  /** (cr-8-T43) the raise form of a request to the admin (staff.fa.html#ask-admin, #my-reqs) */
  raise: {
    newRequest: string
    askDelete: string
    /** (cr-11-sit4-functional-01, R103) The patient asked, by phone or at the desk. */
    askErase: string
    askMerge: string
    /** What each of the two is for, so that the one is not taken for the other. */
    deleteAbout: string
    eraseAbout: string
    which: string
    other: string
    otherHint: string
    reason: string
    sees: string
    send: string
    /** (cr-9-T4) Before the record a refused form is about. */
    about: string
    errors: Partial<Record<'kind' | 'reason' | 'other_patient' | 'patient', Codes>>
  }
  requests: {
    titleAll: string
    titleOwn: string
    filterLabel: string
    kind: string
    status: string
    raisedBy: string
    all: string
    patients: string
    show: string
    none: string
    noMatch: string
    /** The status line above the list; `full`: the list holds no more, so there may be others. */
    shown: (count: string, n: number, full: boolean) => string
    reason: string
    patient: string
    other: string
    replyShown: (date: string) => string
    history: string
    events: Record<'raised' | 'done' | 'declined', (name: string) => string>
    reply: string
    replyHint: string
    done: string
    declined: string
    toMerge: string
    toRecord: string
    /** (cr-11-T55, R103) A request of kind `delete` with `erase`, and the way to its page. */
    erase: string
    toErase: string
    sealed: string
    problems: Record<'closed' | 'stale', string>
    errors: Partial<Record<string, Codes>>
    note: string
    kinds: Record<AdminRequestKind, string>
  }
  change: {
    title: string
    none: string
    caption: (name: string, no: string, date: string) => string
    detail: string
    now: string
    asked: string
    notSet: string
    why: string
    approve: string
    decline: string
    fields: Partial<Record<string, string>>
  }
  merge: {
    title: string
    back: string
    lead: string
    keep: string
    other: string
    compare: string
    caption: string
    detail: string
    keeps: (no: string) => string
    same: string
    noDiff: string
    what: (keep: string, other: string) => string
    moves: (
      visits: string,
      notes: string,
      messages: string,
      payments: string,
      links: string,
      other: string,
      keep: string,
    ) => string
    undo: string
    sure: string
    confirm: string
    cancel: string
    problems: Record<'same' | 'merged', string>
    errors: Partial<Record<string, Codes>>
  }
  record: {
    heading: string
    archive: string
    restore: string
    delete: string
    reason: string
    reasonHint: string
    sure: string
    deleteNote: string
    undo: string
    problems: Record<'already' | 'not_empty', string>
    /** (cr-9-T4, DS-64; admin.fa.html#archive; bugs cr-8-sit11-mobile-5, -functional-2) */
    archiveQ: { before: string; after: string }
    deleteQ: { before: string; after: string }
    archiveText: string
    archiveMore: string
    deleteText: string
    doArchive: string
    doDelete: string
    keep: string
    archivedNotice: string
    restoreNow: string
    requestInvalid: string
    /** (cr-11-sit4-functional-02) A link to the erase page follows it. */
    eraseAsked: string
  }
  audit: {
    title: string
    patientNo: string
    login: string
    action: string
    all: string
    from: string
    to: string
    show: string
    caption: (shown: string) => string
    cols: { at: string; who: string; what: string; patient: string }
    acting: (admin: string, user: string) => string
    patientWho: (name: string) => string
    reasonLine: (reason: string) => string
    fields: (list: string) => string
    /** (cr-11-T58) The names of changed fields that stand in no form's words. */
    names: Partial<Record<string, string>>
    /** (cr-11-T157, Q21) What a calendar line was on: the whole office, another doctor by number
     *  while the view model has no name, two days, a day's hours, the length of each visit. */
    office: string
    doctorNo: (n: string) => string
    days: (from: string, to: string) => string
    dayHours: (day: string, hours: string) => string
    each: (minutes: string) => string
    /** (contract 1.27.8) A moved visit: its day, hours and doctor, old then new. */
    moved: (old: string, now: string) => string
    /** (1.27.8, BA-130) `place=`: where the look-up was paused; (R103) `asked_by=`. */
    places: Partial<Record<string, string>> & Record<SuggestPlace | 'logins' | 'users', string>
    askedBy: Partial<Record<string, string>> & Record<'phone' | 'desk' | 'portal', string>
    none: string
    noRecord: string
    system: string
    note: string
    pager: string
    prev: string
    next: string
    page: (n: string, of: string) => string
    errors: Partial<Record<string, Codes>>
    actions: Partial<Record<string, string>>
    /** (cr-11; openapi Q20; messages.md, "Online services: the staff's list", History) One row of
     *  the list of online services: `row` in words, then one of the three sentences. */
    switches: {
      services: Record<SwitchRow['feature'], string>
      where: Record<SwitchRow['place'], string>
      languages: Record<Lang, string>
      inLanguages: (languages: string) => string
      inAll: string
      and: string
      off: (row: string) => string
      on: (row: string) => string
      both: (where: string, off: string, on: string) => string
    }
  }
  figures: {
    title: string
    from: string
    to: string
    doctor: string
    allDoctors: string
    show: string
    period: (from: string, to: string) => string
    status: string
    cols: { doctor: string; booked: string; seen: string; noShow: string; cancelled: string }
    success: string
    seenSurgical: string
    seenRoutine: string
    reachedRecommended: string
    reachedBooked: string
    newPatients: string
    wait: string
    minutes: (n: string) => string
    noWait: string
    bySource: string
    source: string
    count: string
    sources: Record<string, string>
    noName: string
    followUps: string
    followUpsDue: string
    followUpsBooked: string
    money: string
    methods: Record<PayMethod, string>
    free: string
    adjusted: string
    visits: (n: string) => string
    byDay: string
    day: string
    total: string
    paymentsCount: string
    satisfaction: string
    answers: Record<Satisfaction, string>
    comments: string
    commentCols: { at: string; doctor: string; answer: string; comment: string }
    empty: string
    note: string
    errors: Partial<Record<string, Codes>>
  }
}

const fa: Admin2Dict = {
  sep: '، ',
  raise: {
    newRequest: 'درخواست تازه',
    askDelete: 'درخواست حذف از مدیر',
    askErase: 'درخواست پاک کردن اطلاعات بیمار',
    deleteAbout:
      'اگر خود بیمار خواسته است اطلاعاتش پاک شود، به جای این «درخواست پاک کردن اطلاعات بیمار» را بزنید.',
    eraseAbout:
      'وقتی خود بیمار، تلفنی یا حضوری، خواسته است اطلاعاتش پاک شود. در دلیل بنویسید کی و چطور خواست. مدیر پیش از پاک کردن می‌بیند چه پاک می‌شود و چه می‌ماند.',
    askMerge: 'درخواست یکی کردن دو پرونده',
    which: 'چه درخواستی؟',
    other: 'شمارهٔ پروندهٔ دیگر',
    otherHint: 'شمارهٔ پرونده‌ای که باید با این پرونده یکی شود.',
    reason: 'دلیل (لازم)',
    sees: 'چه کسی این را می‌بیند: شما، و مدیر سایت.',
    send: 'فرستادن برای مدیر',
    about: 'دربارهٔ',
    errors: {
      kind: { required: 'نوع درخواست را انتخاب کنید.', invalid: 'نوع درخواست را انتخاب کنید.' },
      reason: { required: 'دلیل را بنویسید.', too_long: 'دلیل حداکثر ۱۰۰۰ حرف است.' },
      other_patient: {
        required: 'شمارهٔ پروندهٔ دیگر را بنویسید.',
        invalid: 'شمارهٔ پرونده‌ای دیگر را بنویسید، نه شمارهٔ همین پرونده.',
      },
      patient: { required: 'پرونده پیدا نشد.', invalid: 'پرونده پیدا نشد.' },
    },
  },
  requests: {
    titleAll: 'همهٔ درخواست‌ها',
    titleOwn: 'درخواست‌های من از مدیر',
    filterLabel: 'پالایش درخواست‌ها',
    kind: 'نوع',
    status: 'وضعیت',
    raisedBy: 'از طرف',
    all: 'همه',
    patients: 'بیماران',
    show: 'نمایش',
    none: 'درخواستی نیست.',
    noMatch: 'با این مشخصات درخواستی نیست.',
    shown: (count, _, full) => (full ? `${count} درخواست تازه‌تر` : `${count} درخواست`),
    reason: 'دلیل:',
    patient: 'پرونده:',
    other: 'پروندهٔ دیگر:',
    replyShown: (date) => `پاسخ مدیر (${date}):`,
    history: 'تاریخچه',
    events: {
      raised: (name) => `${name} درخواست را فرستاد.`,
      done: (name) => `${name}: انجام شد.`,
      declined: (name) => `${name}: انجام نشد.`,
    },
    reply: 'پاسخ مدیر',
    replyHint: 'برای «انجام نشد» لازم است. فرستندهٔ درخواست آن را می‌بیند.',
    done: 'انجام شد',
    declined: 'انجام نشد',
    toMerge: 'یکی کردن دو پرونده',
    toRecord: 'بایگانی یا حذف',
    erase: 'پاک کردن اطلاعات بیمار',
    toErase: 'پاک کردن اطلاعات',
    sealed: 'پرونده‌های قفل‌شده',
    problems: {
      closed: 'این درخواست پیش‌تر پاسخ گرفته است.',
      stale:
        'مشخصات این پرونده پس از این درخواست تغییر کرده است. پرونده را ببینید و دوباره تصمیم بگیرید.',
    },
    errors: {
      reply: {
        required: 'برای «انجام نشد» پاسخی بنویسید.',
        too_long: 'پاسخ بیش از ۱۰۰۰ حرف است.',
      },
      decision: { required: 'یکی از دو دکمه را بزنید.', invalid: 'یکی از دو دکمه را بزنید.' },
      kind: { invalid: 'نوع را از فهرست انتخاب کنید.' },
      status: { invalid: 'وضعیت را از فهرست انتخاب کنید.' },
      raised_by: { invalid: 'فرستنده را از فهرست انتخاب کنید.' },
    },
    note: 'تغییر مشخصات بیماران را مدیر از همان صفحهٔ منشی تأیید یا رد می‌کند؛ این‌جا همه با هم فهرست می‌شوند.',
    kinds: {
      general: 'درخواست دیگر',
      archive: 'بایگانی پرونده',
      delete: 'حذف پرونده',
      merge: 'یکی کردن دو پرونده',
      detail_change: 'تغییر مشخصات (از بیمار)',
    },
  },
  change: {
    title: 'تغییر مشخصات بیماران',
    none: 'درخواست تغییر مشخصاتی منتظر نیست.',
    caption: (name, no, date) => `${name}، شمارهٔ پرونده ${no} · ${date}`,
    detail: 'مشخصه',
    now: 'اکنون',
    asked: 'درخواست بیمار',
    notSet: 'ثبت نشده',
    why: 'اگر انجام نمی‌دهید، دلیل (بیمار آن را می‌بیند)',
    approve: 'تأیید: مشخصات تغییر کند',
    decline: 'انجام نشود',
    fields: {
      tel: 'شمارهٔ موبایل',
      email: 'ایمیل',
      reason: 'دلیل',
      first_en: 'نام به انگلیسی',
      last_en: 'نام خانوادگی به انگلیسی',
      em_first: 'تماس ضروری: نام',
      em_last: 'تماس ضروری: نام خانوادگی',
    },
  },
  merge: {
    title: 'یکی کردن دو پرونده',
    back: 'درخواست‌ها',
    // content/messages.md, "The look-up", merging (cr-11-52)
    lead: 'دو پروندهٔ یک بیمار را انتخاب کنید. در گام بعد آن‌ها را کنار هم می‌بینید. تا تأیید نکنید، چیزی یکی نمی‌شود.',
    keep: 'پروندهٔ اول',
    other: 'پروندهٔ دوم',
    compare: 'مقایسهٔ دو پرونده',
    caption: 'برای هر مشخصه‌ای که فرق دارد، یکی را انتخاب کنید',
    detail: 'مشخصه',
    keeps: (no) => `${no} (می‌ماند)`,
    same: 'یکی است',
    noDiff: 'مشخصات دو پرونده فرقی ندارند.',
    what: (keep, other) =>
      `دو پرونده یکی می‌شوند: نوبت‌ها، یادداشت‌ها و پرداخت‌های ${other} به ${keep} منتقل می‌شود و ${other} دیگر به کار نمی‌رود.`,
    moves: (visits, notes, messages, payments, links, other, keep) =>
      `آنچه منتقل می‌شود: ${visits} نوبت، ${notes} یادداشت، ${messages} پیام، ${payments} پرداخت، ${links} حساب. جست‌وجو و ورود با ${other} از این پس به ${keep} می‌رسد.`,
    undo: 'این کار برگشت ندارد.',
    sure: 'هر دو پرونده را دیده‌ام و مطمئنم یک نفرند.',
    confirm: 'یکی شوند',
    cancel: 'انصراف',
    problems: {
      same: 'در هر دو خانه یک پرونده انتخاب شده است. دو پروندهٔ جدا انتخاب کنید.',
      merged: 'یکی از این دو پرونده پیش‌تر در پروندهٔ دیگری یکی شده است.',
    },
    errors: {
      // (cr-9-T4, bugs cr-8-accessibility-p1-3, cr-8-sit11-accessibility-2; 1.20.0 422)
      keep: {
        invalid: 'پرونده‌ای با این شمارهٔ پرونده نیست. شماره را دوباره ببینید.',
      },
      other: {
        invalid: 'پرونده‌ای با این شمارهٔ پرونده نیست. شماره را دوباره ببینید.',
      },
      sure: { required: 'برای یکی کردن، تأیید کنید که هر دو پرونده را دیده‌اید.' },
    },
  },
  record: {
    heading: 'کارهای مدیر روی این پرونده',
    archive: 'بایگانی پرونده',
    restore: 'بیرون آوردن از بایگانی',
    delete: 'حذف پرونده',
    reason: 'دلیل',
    reasonHint: 'تا ۳۰۰ حرف. فقط مدیر آن را می‌بیند.',
    sure: 'مطمئنم.',
    deleteNote:
      'حذف فقط برای پرونده‌ای است که هیچ ویزیت انجام‌شده، یادداشت، پیام، پرداخت، مسیر جراحی یا معاینهٔ پس از عمل ندارد. مشخصات پاک می‌شود و شمارهٔ پرونده دوباره به کار نمی‌رود.',
    undo: 'حذف برگشت ندارد.',
    problems: {
      already: 'این کار پیش‌تر روی این پرونده انجام شده است.',
      not_empty:
        'این پرونده ویزیت انجام‌شده، یادداشت، پیام، پرداخت، مسیر جراحی یا معاینهٔ پس از عمل دارد و حذف نمی‌شود. به جای آن بایگانی کنید.',
    },
    archiveQ: { before: 'پروندهٔ ', after: ' بایگانی شود؟' },
    deleteQ: { before: 'پروندهٔ ', after: ' برای همیشه حذف شود؟' },
    archiveText:
      'این پرونده بایگانی می‌شود: از جست‌وجو و فهرست‌ها بیرون می‌رود و فقط مدیر آن را باز می‌کند. هیچ چیز آن پاک نمی‌شود.',
    archiveMore: 'نوبت تازه‌ای برای آن گرفته نمی‌شود. هر وقت بخواهید آن را برمی‌گردانید.',
    deleteText: 'حذف برای همیشه. فقط برای پروندهٔ تکراری یا کسی که هرگز بیمار مطب نبوده است.',
    doArchive: 'بایگانی شود',
    doDelete: 'حذف شود',
    keep: 'بماند',
    archivedNotice: 'بایگانی شده.',
    restoreNow: 'برگرداندن پرونده',
    requestInvalid:
      'درخواستی که این کار برای آن بود پیش‌تر پاسخ گرفته یا دربارهٔ کار یا پروندهٔ دیگری است. اگر این کار هنوز لازم است، دوباره بفرستید؛ این بار درخواستی بسته نمی‌شود.',
    eraseAsked:
      'بیمار خواسته است اطلاعاتش پاک شود و درخواست او هنوز باز است. این کار از صفحهٔ دیگری انجام می‌شود، نه با این حذف.',
  },
  audit: {
    title: 'سابقهٔ دسترسی و تغییرات',
    patientNo: 'شمارهٔ پرونده',
    login: 'کاربر (نام ورود یا ایمیل)',
    action: 'کار',
    all: 'همه',
    from: 'از',
    to: 'تا',
    show: 'نمایش',
    caption: (shown) => `چه کسی، چه زمانی، چه کاری · ${shown} خط`,
    cols: { at: 'زمان', who: 'چه کسی', what: 'چه کاری', patient: 'پرونده' },
    acting: (admin, user) => `${admin} (مدیر) به جای ${user}`,
    patientWho: (name) => `${name} (بیمار)`,
    reasonLine: (reason) => `دلیل: ${reason}`,
    fields: (list) => `(${list})`,
    names: {
      text: 'متن',
      heading: 'عنوان',
      withdrawn: 'پس گرفته شد',
      shared: 'نشان دادن به بیمار',
      status: 'وضعیت',
      stage: 'مرحله',
      next_step: 'قدم بعدی',
      verified: 'بررسی مشخصات',
      confirmed_at: 'تأیید نوبت',
      starts_at: 'روز و ساعت',
      doctor: 'پزشک',
      kind: 'نوع',
      amount: 'مبلغ',
      percent: 'درصد',
      why: 'دلیل',
      name: 'نام',
      phone: 'شمارهٔ تلفن',
      is_child: 'برای کودک',
      age: 'سن',
      note: 'یادداشت',
      password: 'رمز',
      agree: 'موافقت',
    },
    office: 'همهٔ مطب',
    doctorNo: (n) => `پزشک ${n}`,
    days: (from, to) => `از ${from} تا ${to}`,
    dayHours: (day, hours) => `${day} ${hours}`,
    each: (minutes) => `هر نوبت ${minutes}`,
    moved: (old, now) => `قبلاً: ${old}؛ اکنون: ${now}`,
    places: {
      find: 'در صفحهٔ بیماران',
      visit: 'هنگام ثبت نوبت',
      check_in: 'هنگام پذیرش',
      message: 'در پیام تازه',
      merge: 'هنگام یکی کردن دو پرونده',
      logins: 'هنگام وصل کردن حساب',
      users: 'هنگام انتخاب کاربر',
    },
    askedBy: { phone: 'درخواست تلفنی', desk: 'درخواست حضوری', portal: 'درخواست از صفحهٔ بیمار' },
    none: 'با این مشخصات چیزی در سابقه نیست.',
    noRecord: 'ندارد',
    system: 'سامانه',
    note: 'این فهرست را کسی نمی‌تواند تغییر دهد یا پاک کند. مقدار مشخصات در آن نوشته نمی‌شود؛ فقط نام مشخصه‌ای که عوض شده است.',
    pager: 'صفحه‌های سابقه',
    prev: 'صفحهٔ قبل',
    next: 'صفحهٔ بعد',
    page: (n, of) => `صفحهٔ ${n} از ${of}`,
    errors: {
      patient_no: { invalid: 'شمارهٔ پرونده را درست بنویسید.' },
      login: { invalid: 'کاربری با این نام ورود یا ایمیل نیست.' },
      from: { invalid: 'تاریخ را درست بنویسید.' },
      to: { invalid: 'تاریخ «تا» را درست و پس از «از» بنویسید.' },
    },
    actions: {
      sign_in: 'ورود',
      sign_in_wrong: 'ورود ناموفق',
      sign_in_locked: 'قفل شدن حساب',
      sign_out: 'خروج',
      password_change: 'تغییر رمز',
      open: 'باز کردن پرونده',
      patient_create: 'ساختن پرونده',
      patient_edit: 'تغییر مشخصات',
      patient_verify: 'بررسی مشخصات',
      link_add: 'وصل کردن حساب',
      link_remove: 'جدا کردن حساب',
      login_create: 'ساختن حساب',
      otp_issue: 'رمز یک‌بارمصرف',
      sign_up: 'ساختن حساب بیمار',
      login_disable: 'بستن حساب',
      login_enable: 'باز کردن حساب',
      visit_check_in: 'رسیدن بیمار',
      visit_link: 'وصل کردن نوبت به پرونده',
      booking_relink: 'وصل کردن نوبت به پروندهٔ دیگر',
      booking_unlink: 'جدا کردن نوبت از پرونده',
      visit_state: 'وضعیت ویزیت',
      booking_cancel: 'لغو نوبت',
      change_request: 'درخواست تغییر مشخصات',
      act_start: 'شروع کار به جای کاربر',
      act_end: 'پایان کار به جای کاربر',
      profile_open: 'دیدن مشخصات کاربر',
      search_limit: 'جست‌وجوی بیش از حد؛ متوقف شد',
      suggest_limit: 'جست‌وجوی بیش از حد؛ متوقف شد',
      booking_move: 'جابه‌جا کردن نوبت',
      booking_create: 'ثبت نوبت',
      booking_edit: 'تغییر نوبت',
      booking_delete: 'حذف نوبت',
      booking_confirm: 'تأیید نوبت',
      closure_create: 'بستن روز یا ساعت',
      closure_reopen: 'باز کردن روز یا ساعت',
      opening_create: 'باز کردن روز، خارج از برنامهٔ هفتگی',
      opening_delete: 'برداشتن روزِ بازشده',
      hours_set: 'ساعت کار',
      request_mark: 'درخواست تماس',
      request_edit: 'تغییر درخواست تماس',
      request_delete: 'حذف درخواست تماس',
      payment_record: 'ثبت پرداخت',
      payment_correct: 'اصلاح پرداخت',
      fee_set: 'هزینهٔ ویزیت',
      fee_clear: 'برداشتن تغییر هزینه',
      note_create: 'نوشتن یادداشت',
      note_edit: 'اصلاح یادداشت',
      note_withdraw: 'پس گرفتن یادداشت',
      note_share: 'نشان دادن یادداشت به بیمار',
      note_unshare: 'برداشتن یادداشت از صفحهٔ بیمار',
      users_export: 'خروجی کاربران',
      admin_request_raise: 'درخواست به مدیر',
      admin_request_decide: 'پاسخ به درخواست',
      message_send: 'فرستادن پیام',
      message_edit: 'اصلاح پیام',
      message_withdraw: 'پس گرفتن پیام',
      talk_write: 'پیام با بیمار',
      satisfaction_answer: 'نظر پس از ویزیت',
      pathway_set: 'مسیر جراحی',
      patient_merge: 'یکی کردن پرونده‌ها',
      patient_archive: 'بایگانی پرونده',
      patient_restore: 'بیرون آوردن از بایگانی',
      patient_erase: 'پاک کردن اطلاعات بیمار',
      sealed_open: 'باز کردن پروندهٔ قفل‌شده',
      patient_delete: 'حذف پرونده',
      switches: 'تغییر خدمات آنلاین',
    },
    switches: {
      services: {
        booking: 'نوبت‌گیری آنلاین',
        call: 'درخواست تماس',
        abroad: 'فرم بیماران خارج از ایران',
      },
      where: { public: 'در سایت', portal: 'در صفحهٔ بیمار' },
      languages: { fa: 'فارسی', en: 'انگلیسی', ar: 'عربی', tg: 'تاجیکی' },
      inLanguages: (languages) => `به ${languages}`,
      inAll: 'در همهٔ زبان‌ها',
      and: ' و ',
      off: (row) => `${row} را خاموش کرد`,
      on: (row) => `${row} را روشن کرد`,
      both: (where, off, on) => `${where}: ${off} خاموش؛ ${on} روشن`,
    },
  },
  figures: {
    title: 'آمار مطب',
    from: 'از',
    to: 'تا',
    doctor: 'پزشک',
    allDoctors: 'همه',
    show: 'نمایش',
    period: (from, to) => `${from} تا ${to}`,
    status: 'نوبت‌ها بر اساس وضعیت',
    cols: {
      doctor: 'پزشک',
      booked: 'نوبت',
      seen: 'ویزیت شد',
      noShow: 'مراجعه نکرد',
      cancelled: 'لغو شد',
    },
    success: 'ویزیت‌ها و مسیر جراحی',
    seenSurgical: 'ویزیت شد، در مسیر جراحی',
    seenRoutine: 'ویزیت شد، ویزیت معمول',
    reachedRecommended: 'به پیشنهاد جراحی رسید',
    reachedBooked: 'تاریخ جراحی تعیین شد',
    newPatients: 'بیمار تازه',
    wait: 'میانگین انتظار، از رسیدن تا معاینه',
    minutes: (n) => `${n} دقیقه`,
    noWait: 'ثبت نشده',
    bySource: 'نوبت‌های جراحی بر اساس معرف',
    source: 'معرف',
    count: 'تعداد',
    sources: {
      acquaintance: 'آشنا یا بیمار قبلی',
      doctor: 'پزشک یا بینایی‌سنج دیگر',
      search: 'جست‌وجو در گوگل',
      hospital: 'بیمارستان',
      'booking-site': 'سایت نوبت‌دهی',
      instagram: 'اینستاگرام',
      map: 'نقشه',
      other: 'مورد دیگر',
      none: 'ثبت نشده',
    },
    noName: 'بدون نام',
    followUps: 'معاینه‌های پس از عمل',
    followUpsDue: 'موعد در این دوره',
    followUpsBooked: 'نوبت گرفته شد',
    money: 'پرداخت‌ها بر اساس روش (تومان)',
    methods: {
      card_machine: 'کارت‌خوان',
      cash: 'نقد',
      card_to_card: 'کارت به کارت',
      other: 'دیگر',
    },
    free: 'بدون هزینه',
    adjusted: 'تغییر مبلغ ویزیت',
    visits: (n) => `${n} ویزیت`,
    byDay: 'پرداخت‌های هر روز (تومان)',
    day: 'روز',
    total: 'جمع',
    paymentsCount: 'تعداد پرداخت',
    satisfaction: 'نظر بیماران پس از ویزیت (هرگز منتشر نمی‌شود)',
    answers: { good: 'خوب', could_be_better: 'می‌توانست بهتر باشد', poor: 'بد' },
    comments: 'نوشته‌های بیماران',
    commentCols: { at: 'زمان', doctor: 'پزشک', answer: 'نظر', comment: 'نوشته' },
    empty: 'در این دوره ویزیتی ثبت نشده است.',
    note: 'هیچ عددی هدف شمار عمل نیست.',
    errors: {
      from: { required: 'تاریخ «از» را بنویسید.', invalid: 'تاریخ «از» را درست بنویسید.' },
      to: {
        required: 'تاریخ «تا» را بنویسید.',
        invalid: 'تاریخ «تا» را درست، پس از «از» و در یک سال بنویسید.',
      },
      doctor: { invalid: 'پزشک را از فهرست انتخاب کنید.' },
    },
  },
}

const en: Admin2Dict = {
  sep: ', ',
  raise: {
    newRequest: 'New request',
    askDelete: 'Ask the admin to delete',
    askErase: 'Ask to delete the patient’s information',
    deleteAbout:
      'If the patient asked for their information to be deleted, use “Ask to delete the patient’s information” instead.',
    eraseAbout:
      'For when the patient has asked, by phone or in person, for their information to be deleted. Say in the reason when and how they asked. Before deleting, the admin sees what goes and what stays.',
    askMerge: 'Ask to merge with another record',
    which: 'What should be done?',
    other: 'The other record’s number',
    otherHint: 'The number of the record to merge with this one.',
    reason: 'Reason (required)',
    sees: 'Who sees this: you and the site admin.',
    send: 'Send to the admin',
    about: 'About',
    errors: {
      kind: { required: 'Choose what should be done.', invalid: 'Choose what should be done.' },
      reason: { required: 'Write the reason.', too_long: 'The reason is up to 1000 characters.' },
      other_patient: {
        required: 'Enter the other record’s number.',
        invalid: 'Enter the number of another record, not this one.',
      },
      patient: { required: 'The record was not found.', invalid: 'The record was not found.' },
    },
  },
  requests: {
    titleAll: 'All requests',
    titleOwn: 'My requests to the admin',
    filterLabel: 'Filter the requests',
    kind: 'Kind',
    status: 'Status',
    raisedBy: 'From',
    all: 'All',
    patients: 'Patients',
    show: 'Show',
    none: 'No requests.',
    noMatch: 'No request matches.',
    shown: (count, n, full) =>
      full ? `The ${count} newest requests` : `${count} ${n === 1 ? 'request' : 'requests'}`,
    reason: 'Reason:',
    patient: 'Record:',
    other: 'Other record:',
    replyShown: (date) => `Admin's reply (${date}):`,
    history: 'History',
    events: {
      raised: (name) => `${name} sent the request.`,
      done: (name) => `${name}: done.`,
      declined: (name) => `${name}: not done.`,
    },
    reply: "Admin's reply",
    replyHint: 'Needed for "Not done". The person who asked sees it.',
    done: 'Done',
    declined: 'Not done',
    toMerge: 'Merge two records',
    toRecord: 'Archive or delete',
    erase: 'Delete a patient’s information',
    toErase: 'Delete the information',
    sealed: 'Locked records',
    problems: {
      closed: 'This request has already been answered.',
      stale:
        "This record's details changed after the request. Look at the record and decide again.",
    },
    errors: {
      reply: {
        required: 'Write a reply to say why it is not done.',
        too_long: 'The reply is longer than 1000 characters.',
      },
      decision: {
        required: 'Press one of the two buttons.',
        invalid: 'Press one of the two buttons.',
      },
      kind: { invalid: 'Choose a kind from the list.' },
      status: { invalid: 'Choose a status from the list.' },
      raised_by: { invalid: 'Choose who raised it from the list.' },
    },
    note: "The admin approves or declines patients' changes of details on the assistant's page; here they are all listed together.",
    kinds: {
      general: 'Other request',
      archive: 'Archive a record',
      delete: 'Delete a record',
      merge: 'Merge two records',
      detail_change: 'Change of details (from the patient)',
    },
  },
  change: {
    title: "Patients' changes of details",
    none: 'No change of details is waiting.',
    caption: (name, no, date) => `${name}, patient number ${no} · ${date}`,
    detail: 'Detail',
    now: 'Now',
    asked: 'Patient asks for',
    notSet: 'Not recorded',
    why: 'If you decline, the reason (the patient sees it)',
    approve: 'Approve: change the details',
    decline: 'Decline',
    fields: {
      tel: 'Mobile number',
      email: 'Email',
      reason: 'Reason',
      first_en: 'First name in English',
      last_en: 'Last name in English',
      em_first: 'Emergency contact: first name',
      em_last: 'Emergency contact: last name',
    },
  },
  merge: {
    title: 'Merge two records',
    back: 'Requests',
    lead: 'Choose the two records of one patient. In the next step you see them side by side. Nothing is merged until you confirm.',
    keep: 'First record',
    other: 'Second record',
    compare: 'Compare the two records',
    caption: 'For each detail that differs, choose one',
    detail: 'Detail',
    keeps: (no) => `${no} (stays)`,
    same: 'the same',
    noDiff: 'The two records have the same details.',
    what: (keep, other) =>
      `The two records become one: the visits, notes and payments of ${other} move to ${keep}, and ${other} is no longer used.`,
    moves: (visits, notes, messages, payments, links, other, keep) =>
      `What moves: ${visits} visits, ${notes} notes, ${messages} messages, ${payments} payments, ${links} accounts. A search or sign-in with ${other} reaches ${keep} from now on.`,
    undo: 'This cannot be undone.',
    sure: 'I have checked both records and they are the same person.',
    confirm: 'Merge them',
    cancel: 'Cancel',
    problems: {
      same: 'The same record is chosen in both fields. Choose two different records.',
      merged: 'One of these records has already been merged into another.',
    },
    errors: {
      keep: {
        invalid: 'No record has this patient number. Check the number.',
      },
      other: {
        invalid: 'No record has this patient number. Check the number.',
      },
      sure: { required: 'To merge, confirm that you have checked both records.' },
    },
  },
  record: {
    heading: "The admin's actions on this record",
    archive: 'Archive the record',
    restore: 'Restore the record',
    delete: 'Delete the record',
    reason: 'Reason',
    reasonHint: 'Up to 300 characters. Only the admin sees it.',
    sure: 'I am sure.',
    deleteNote:
      'Delete is only for a record with no checked-in visit, note, message, payment, surgical pathway or check-up. The details are erased and the patient number is never used again.',
    undo: 'A deletion cannot be undone.',
    problems: {
      already: 'This has already been done to this record.',
      not_empty:
        'This record has a checked-in visit, a note, a message, a payment, a surgical pathway or a check-up, so it cannot be deleted. Archive it instead.',
    },
    archiveQ: { before: 'Archive the record of ', after: '?' },
    deleteQ: { before: 'Delete record ', after: ' for good?' },
    archiveText:
      'The record is archived: it leaves the search and the lists, and only the admin opens it. Nothing in it is erased.',
    archiveMore: 'No new visit is booked for it. You can bring it back whenever you want.',
    deleteText:
      'Deleted for good. Only for a duplicate record or someone who was never a patient of the office.',
    doArchive: 'Archive it',
    doDelete: 'Delete it',
    keep: 'Keep it',
    archivedNotice: 'Archived.',
    restoreNow: 'Restore the record',
    requestInvalid:
      'The request this was for has already been answered, or is about something else. If this is still needed, send it again; no request will be marked done this time.',
    eraseAsked:
      'The patient has asked for their information to be deleted, and that request is still open. That is done on a page of its own, not with this delete.',
  },
  audit: {
    title: 'Access and change history',
    patientNo: 'Patient number',
    login: 'User (sign-in name or email)',
    action: 'Action',
    all: 'All',
    from: 'From',
    to: 'To',
    show: 'Show',
    caption: (shown) => `Who did what, and when · ${shown} lines`,
    cols: { at: 'When', who: 'Who', what: 'What', patient: 'Record' },
    acting: (admin, user) => `${admin} (admin) for ${user}`,
    patientWho: (name) => `${name} (patient)`,
    reasonLine: (reason) => `Reason: ${reason}`,
    fields: (list) => `(${list})`,
    names: {
      text: 'text',
      heading: 'heading',
      withdrawn: 'withdrawn',
      shared: 'shown to the patient',
      status: 'status',
      stage: 'stage',
      next_step: 'next step',
      verified: 'details checked',
      confirmed_at: 'confirmation',
      starts_at: 'day and time',
      doctor: 'doctor',
      kind: 'kind',
      amount: 'amount',
      percent: 'percentage',
      why: 'reason',
      name: 'name',
      phone: 'phone number',
      is_child: 'for a child',
      age: 'age',
      note: 'note',
      password: 'password',
      agree: 'agreement',
    },
    office: 'the whole office',
    doctorNo: (n) => `doctor ${n}`,
    days: (from, to) => `${from} to ${to}`,
    dayHours: (day, hours) => `${day} ${hours}`,
    each: (minutes) => `each visit ${minutes}`,
    moved: (old, now) => `before: ${old}; now: ${now}`,
    places: {
      find: 'on the Patients page',
      visit: 'while adding a visit',
      check_in: 'while checking in',
      message: 'in a new message',
      merge: 'while merging two records',
      logins: 'while linking an account',
      users: 'while choosing a user',
    },
    askedBy: {
      phone: 'asked by phone',
      desk: 'asked in person',
      portal: 'asked from the patient’s page',
    },
    none: 'Nothing in the history matches.',
    noRecord: 'None',
    system: 'The system',
    note: 'Nobody can change or delete this list. It holds no values of the details, only the name of the detail that changed.',
    pager: 'Pages of the history',
    prev: 'Previous page',
    next: 'Next page',
    page: (n, of) => `Page ${n} of ${of}`,
    errors: {
      patient_no: { invalid: 'Enter the patient number correctly.' },
      login: { invalid: 'No user has this sign-in name or email.' },
      from: { invalid: 'Enter the date correctly.' },
      to: { invalid: 'Enter the "To" date correctly, after "From".' },
    },
    actions: {
      sign_in: 'Signed in',
      sign_in_wrong: 'Sign-in failed',
      sign_in_locked: 'Account locked',
      sign_out: 'Signed out',
      password_change: 'Password changed',
      open: 'Opened the record',
      patient_create: 'Record created',
      patient_edit: 'Details changed',
      patient_verify: 'Details checked',
      link_add: 'Account linked',
      link_remove: 'Account unlinked',
      login_create: 'Account created',
      otp_issue: 'One-time password',
      sign_up: 'Patient account created',
      login_disable: 'Account closed',
      login_enable: 'Account opened',
      visit_check_in: 'Patient arrived',
      visit_link: 'Visit linked to the record',
      booking_relink: 'Visit linked to another record',
      booking_unlink: 'Visit’s link to the record removed',
      visit_state: 'Visit status',
      booking_cancel: 'Booking cancelled',
      change_request: 'Change of details requested',
      act_start: 'Started acting for a user',
      act_end: 'Stopped acting for a user',
      profile_open: 'User profile opened',
      search_limit: 'Too many searches; paused',
      suggest_limit: 'Too many searches; paused',
      booking_move: 'Booking moved',
      booking_create: 'Booking made',
      booking_edit: 'Booking changed',
      booking_delete: 'Booking deleted',
      booking_confirm: 'Booking confirmed',
      closure_create: 'Day or hours closed',
      closure_reopen: 'Day or hours opened',
      opening_create: 'Day opened, outside the weekly hours',
      opening_delete: 'Opened day removed',
      hours_set: 'Working hours',
      request_mark: 'Call request',
      request_edit: 'Call request changed',
      request_delete: 'Call request deleted',
      payment_record: 'Payment recorded',
      payment_correct: 'Payment corrected',
      fee_set: 'Visit fee',
      fee_clear: 'Fee change removed',
      note_create: 'Note written',
      note_edit: 'Note corrected',
      note_withdraw: 'Note withdrawn',
      note_share: 'Note shown to the patient',
      note_unshare: 'Note taken off the patient page',
      users_export: 'Users exported',
      admin_request_raise: 'Request to the admin',
      admin_request_decide: 'Request answered',
      message_send: 'Message sent',
      message_edit: 'Message corrected',
      message_withdraw: 'Message withdrawn',
      talk_write: 'Message with the patient',
      satisfaction_answer: 'Answer after a visit',
      pathway_set: 'Surgical pathway',
      patient_merge: 'Records merged',
      patient_archive: 'Record archived',
      patient_restore: 'Record restored',
      patient_erase: 'Patient’s information erased',
      sealed_open: 'Locked record opened',
      patient_delete: 'Record deleted',
      switches: 'Online services changed',
    },
    switches: {
      services: {
        booking: 'online booking',
        call: 'call requests',
        abroad: 'form for patients from abroad',
      },
      where: { public: 'on the public site', portal: 'on the patient page' },
      languages: { fa: 'Persian', en: 'English', ar: 'Arabic', tg: 'Tajik' },
      inLanguages: (languages) => `in ${languages}`,
      inAll: 'in all languages',
      and: ' and ',
      off: (row) => `Turned off ${row}`,
      on: (row) => `Turned on ${row}`,
      both: (where, off, on) =>
        `${where.charAt(0).toUpperCase()}${where.slice(1)}: ${off} off; ${on} on`,
    },
  },
  figures: {
    title: 'Office figures',
    from: 'From',
    to: 'To',
    doctor: 'Doctor',
    allDoctors: 'All',
    show: 'Show',
    period: (from, to) => `${from} to ${to}`,
    status: 'Bookings by status',
    cols: {
      doctor: 'Doctor',
      booked: 'Booked',
      seen: 'Seen',
      noShow: 'Did not attend',
      cancelled: 'Cancelled',
    },
    success: 'Visits and the surgical pathway',
    seenSurgical: 'Seen, on the surgical pathway',
    seenRoutine: 'Seen, routine visit',
    reachedRecommended: 'Operation advised',
    reachedBooked: 'Operation date set',
    newPatients: 'New patients',
    wait: 'Average wait, from arrival to exam',
    minutes: (n) => `${n} minutes`,
    noWait: 'Not recorded',
    bySource: 'Surgery bookings by who referred them',
    source: 'Referred by',
    count: 'Number',
    sources: {
      acquaintance: 'Someone they know or a past patient',
      doctor: 'Another doctor or optometrist',
      search: 'A Google search',
      hospital: 'A hospital',
      'booking-site': 'A booking website',
      instagram: 'Instagram',
      map: 'A map',
      other: 'Something else',
      none: 'Not recorded',
    },
    noName: 'no name',
    followUps: 'Check-ups after an operation',
    followUpsDue: 'Due in this period',
    followUpsBooked: 'Booked',
    money: 'Payments by method (toman)',
    methods: {
      card_machine: 'Card machine',
      cash: 'Cash',
      card_to_card: 'Card to card',
      other: 'Other',
    },
    free: 'No charge',
    adjusted: 'Fee adjusted',
    visits: (n) => `${n} visits`,
    byDay: 'Payments each day (toman)',
    day: 'Day',
    total: 'Total',
    paymentsCount: 'Payments',
    satisfaction: "Patients' answers after a visit (never published)",
    answers: { good: 'Good', could_be_better: 'Could be better', poor: 'Poor' },
    comments: "Patients' comments",
    commentCols: { at: 'When', doctor: 'Doctor', answer: 'Answer', comment: 'Comment' },
    empty: 'No visit was recorded in this period.',
    note: 'No figure is a target for the number of operations.',
    errors: {
      from: { required: 'Enter the "From" date.', invalid: 'Enter the "From" date correctly.' },
      to: {
        required: 'Enter the "To" date.',
        invalid: 'Enter the "To" date correctly, after "From" and within a year.',
      },
      doctor: { invalid: 'Choose a doctor from the list.' },
    },
  },
}

export const admin2Dict = (lang: CoreLang): Admin2Dict => (lang === 'fa' ? fa : en)
