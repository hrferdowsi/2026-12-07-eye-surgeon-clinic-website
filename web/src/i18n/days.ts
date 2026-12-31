// (cr-11-T126, cr-11-T127; R33a, R33b, R68a; MK-93) The words of the working days: content/messages.md,
// "Working days: opening and closing" and "Opening one day, the weekly hours, moving a visit". A
// line marked (proposal) is not in messages.md; marketing confirms it or replaces it.
import type { CoreLang } from '@clinic/shared/core'

/** The state of a day, as its one tag says it. */
export type DayTag = 'open' | 'closed' | 'part_closed' | 'opened'

export interface DaysDict {
  title: string
  own: string
  home: string
  forWhom: string
  office: string
  only: (doctor: string) => string
  /** A doctor's own closure, on their own page (schedule.fa.html#my-days). */
  onlyYou: string
  /** An optometrist's name with the title. */
  optometrist: (name: string) => string
  goDate: string
  show: string
  dateWrong: string
  months: string
  previous: string
  next: string
  tags: Record<DayTag, string>
  key: string
  keyNone: string
  visits: (n: string, one: boolean) => string
  mustChange: (n: string, one: boolean) => string
  range: (from: string, to: string) => string
  closedRange: (range: string) => string
  close: string
  open: string
  weekly: string
  changeWeekly: string
  slot: (n: string) => string
  /** After a day's name. */
  askDesk: string
  /** The list of closed days: heading, a run, whole days, its button. */
  closedList: string
  run: (from: string, to: string) => string
  wholeDay: string
  note: string
  openDay: (day: string) => string
  /** (proposal) Taking back a day opened outside the weekly hours. */
  removeOpening: (day: string) => string
  notices: {
    closedOffice: (date: string) => string
    closedDoctor: (date: string, doctor: string) => string
    opened: (date: string) => string
    /** (proposal) */
    removed: (date: string) => string
    still: (n: string, date: string, one: boolean) => string
    stillFor: (date: string, who: string) => string
    officeWho: string
    hours: (from: string, to: string) => string
  }
  /** The refusal to change or remove an opened day with a visit, around its link. */
  hasVisits: { before: string; link: string; after: string }
  fromDay: string
  toDay: string
  day: string
  howLong: string
  someHours: string
  fromHour: string
  toHour: string
  choose: string
  noteOptional: string
  /** `run`: more than one day is closed (the words for a run are a proposal). */
  booked: (n: string, one: boolean, run: boolean) => string
  notCancelled: (one: boolean, run: boolean) => string
  stand: string
  standYes: string
  standNo: string
  standNone: string
  cancel: string
  onlyThisDay: string
  officeClosed: string
  /** (proposal; marketing; bug cr-11-sit5-functional-2-01) The same to the admin or an assistant, who
   *  can open the office. */
  openOfficeFirst: { text: string; link: string }
  /** (proposal) The doctor's own calendar is closed that day. */
  doctorClosed: { text: string; link: string }
  worksThatDay: (doctor: string) => string
  /** (proposal) Several doctors were chosen and the server does not say which one works. */
  oneOfThem: string
  errors: Record<
    | 'dateRequired'
    | 'dateInvalid'
    | 'toDateInvalid'
    | 'toDateOrder'
    | 'hoursOneDay'
    | 'span'
    | 'from'
    | 'to'
    | 'toOrder'
    | 'toShort'
    | 'note'
    | 'doctor'
    | 'doctors',
    string
  >
}

const fa: DaysDict = {
  title: 'روزهای کاری',
  own: 'روزهای کاری من',
  home: 'خانه',
  forWhom: 'برای',
  office: 'همهٔ مطب',
  only: (doctor) => `فقط ${doctor}`,
  onlyYou: 'فقط شما',
  optometrist: (name) => `${name}، بینایی‌سنج`,
  goDate: 'رفتن به تاریخ',
  show: 'نمایش',
  dateWrong: 'تاریخ را مثل نمونه بنویسید: از ۲۴ ماه پیش تا ۱۲ ماه بعد.',
  months: 'ماه',
  previous: 'ماه قبل',
  next: 'ماه بعد',
  tags: {
    open: 'باز',
    closed: 'بسته',
    part_closed: 'چند ساعت بسته',
    opened: 'باز، خارج از برنامهٔ هفتگی',
  },
  key: 'هر روز یک برچسب دارد:',
  keyNone: 'روز بی‌برچسب در برنامهٔ هفتگی نیست.',
  visits: (n) => `${n} نوبت`,
  mustChange: (n) => `${n} نوبت باید تغییر کند`,
  range: (from, to) => `${from} تا ${to}`,
  closedRange: (range) => `${range} بسته`,
  close: 'بستن این روز',
  open: 'باز کردن این روز',
  weekly: 'ساعت کار هفتگی',
  changeWeekly: 'تغییر ساعت کار هفتگی',
  slot: (n) => `هر نوبت ${n} دقیقه`,
  askDesk: 'مطب در این روز بسته است. برای باز کردن آن با مدیر یا منشی صحبت کنید.',
  closedList: 'روزها و ساعت‌های بسته',
  run: (from, to) => `${from} تا ${to}`,
  wholeDay: 'همهٔ روز',
  note: 'یادداشت:',
  openDay: (day) => `باز کردن ${day}`,
  removeOpening: (day) => `برداشتن ${day}`,
  notices: {
    closedOffice: (date) => `${date} برای همهٔ مطب بسته شد.`,
    closedDoctor: (date, doctor) => `${date} برای ${doctor} بسته شد.`,
    opened: (date) => `${date} باز شد.`,
    removed: (date) => `${date} دیگر خارج از برنامهٔ هفتگی باز نیست.`,
    still: (n, date) =>
      `زمان ${n} نوبت در ${date} هنوز بسته است و باید تغییر کند. به بیمار تلفن بزنید.`,
    stillFor: (date, who) => `${date} هنوز برای ${who} بسته است.`,
    officeWho: 'همهٔ مطب',
    hours: (from, to) => `، از ساعت ${from} تا ${to}`,
  },
  hasVisits: {
    before:
      'روی این روز نوبت ثبت شده است و نمی‌توان ساعت آن را تغییر داد یا آن را برداشت. به جای آن، «',
    link: 'بستن این روز',
    after: '» را بزنید.',
  },
  fromDay: 'از روز',
  toDay: 'تا روز',
  day: 'روز',
  howLong: 'چه مدت؟',
  someHours: 'چند ساعت',
  fromHour: 'از ساعت',
  toHour: 'تا ساعت',
  choose: 'انتخاب کنید',
  noteOptional: '(اختیاری؛ فقط کارکنان می‌بینند)',
  booked: (n, _one, run) =>
    run ? `در این روزها ${n} نوبت ثبت شده است.` : `در این روز ${n} نوبت ثبت شده است.`,
  notCancelled: (_one, run) =>
    run ? 'بستن روزها آن‌ها را لغو نمی‌کند.' : 'بستن روز آن‌ها را لغو نمی‌کند.',
  stand: 'این نوبت‌ها انجام می‌شوند؟',
  standYes: 'بله، فقط نوبت تازه گرفته نشود',
  standNo: 'نه، زمانشان باید تغییر کند',
  standNone: 'بگویید این نوبت‌ها انجام می‌شوند یا نه.',
  cancel: 'انصراف',
  onlyThisDay:
    'فقط همین یک روز باز می‌شود. ساعت کار هفتگی و ساعت‌هایی که در سایت نوشته شده تغییر نمی‌کند.',
  officeClosed: 'مطب در این روز بسته است. برای باز کردن آن با مدیر یا منشی صحبت کنید.',
  openOfficeFirst: {
    text: 'مطب در این روز بسته است. اول خود مطب را باز کنید، بعد روز را برای پزشک باز کنید:',
    link: 'روزهای کاری',
  },
  doctorClosed: {
    text: 'این روز برای این پزشک بسته است. آن را از فهرست روزهای بسته باز کنید:',
    link: 'روزهای کاری',
  },
  worksThatDay: (doctor) => `${doctor} در این روز کار می‌کند. لازم نیست آن را باز کنید.`,
  oneOfThem: 'یکی از این پزشکان',
  errors: {
    dateRequired: 'روز را انتخاب کنید.',
    dateInvalid: 'روزی از امروز تا ۱۲ ماه بعد انتخاب کنید.',
    toDateInvalid: 'روزی از امروز تا ۱۲ ماه بعد انتخاب کنید.',
    toDateOrder: 'روز پایان باید همان روز شروع یا بعد از آن باشد.',
    hoursOneDay: 'چند ساعت را فقط در یک روز می‌توان بست. روز پایان را همان روز شروع بگذارید.',
    span: 'بنویسید همهٔ روز بسته شود یا چند ساعت.',
    from: 'ساعت شروع را انتخاب کنید.',
    to: 'ساعت پایان را انتخاب کنید.',
    toOrder: 'ساعت پایان باید بعد از ساعت شروع باشد.',
    toShort: 'این مدت از طول یک نوبت کوتاه‌تر است.',
    note: 'یادداشت بیش از ۱۲۰ حرف است.',
    doctor: 'همهٔ مطب یا یک پزشک را انتخاب کنید.',
    doctors: 'دست‌کم یک پزشک را انتخاب کنید.',
  },
}

const en: DaysDict = {
  title: 'Working days',
  own: 'My working days',
  home: 'Home',
  forWhom: 'For',
  office: 'The whole office',
  only: (doctor) => `${doctor} only`,
  onlyYou: 'You only',
  optometrist: (name) => `${name}, optometrist`,
  goDate: 'Go to date',
  show: 'Show',
  dateWrong: 'Write the date as in the example: from 24 months ago to 12 months ahead.',
  months: 'Month',
  previous: 'Previous month',
  next: 'Next month',
  tags: {
    open: 'Open',
    closed: 'Closed',
    part_closed: 'Closed for some hours',
    opened: 'Open, outside the weekly hours',
  },
  key: 'Each day has one label:',
  keyNone: 'A day without a label is not in the weekly hours.',
  visits: (n, one) => (one ? `${n} visit` : `${n} visits`),
  mustChange: (n, one) => (one ? `${n} visit must change` : `${n} visits must change`),
  range: (from, to) => `${from} to ${to}`,
  closedRange: (range) => `${range} closed`,
  close: 'Close this day',
  open: 'Open this day',
  weekly: 'Weekly hours',
  changeWeekly: 'Change weekly hours',
  slot: (n) => `${n} minutes for each visit`,
  askDesk: 'The office is closed on this day. To open it, speak to the admin or an assistant.',
  closedList: 'Closed days and hours',
  run: (from, to) => `${from} to ${to}`,
  wholeDay: 'the whole day',
  note: 'Note:',
  openDay: (day) => `Open ${day}`,
  removeOpening: (day) => `Remove ${day}`,
  notices: {
    closedOffice: (date) => `${date} is closed for the whole office.`,
    closedDoctor: (date, doctor) => `${date} is closed for ${doctor}.`,
    opened: (date) => `${date} is open.`,
    removed: (date) => `${date} is no longer open outside the weekly hours.`,
    still: (n, date, one) =>
      one
        ? `${n} visit on ${date} still needs a new time, because that time is still closed. Phone the patient.`
        : `${n} visits on ${date} still need a new time, because that time is still closed. Phone the patients.`,
    stillFor: (date, who) => `${date} is still closed for ${who}.`,
    officeWho: 'the whole office',
    hours: (from, to) => `, from ${from} to ${to}`,
  },
  hasVisits: {
    before:
      'A visit is booked on this day, so its hours cannot be changed and it cannot be removed. Use “',
    link: 'Close this day',
    after: '” instead.',
  },
  fromDay: 'From',
  toDay: 'To',
  day: 'Day',
  howLong: 'For how long?',
  someHours: 'Some hours',
  fromHour: 'From (time)',
  toHour: 'To (time)',
  choose: 'Choose',
  noteOptional: '(optional; only staff see it)',
  booked: (n, one, run) =>
    `${n} ${one ? 'visit is' : 'visits are'} booked on ${run ? 'these days' : 'this day'}.`,
  notCancelled: (one, run) =>
    `Closing the ${run ? 'days' : 'day'} does not cancel ${one ? 'it' : 'them'}.`,
  stand: 'Will these visits still take place?',
  standYes: 'Yes, only stop new bookings',
  standNo: 'No, their time must change',
  standNone: 'Say whether these visits will take place.',
  cancel: 'Cancel',
  onlyThisDay:
    'Only this one day is opened. The weekly hours and the hours shown on the site do not change.',
  officeClosed: 'The office is closed on this day. To open it, speak to the admin or an assistant.',
  openOfficeFirst: {
    text: 'The office is closed on this day. Open the office first, then open the day for the doctor:',
    link: 'Working days',
  },
  doctorClosed: {
    text: 'This day is closed for this doctor. Open it from the list of closed days:',
    link: 'Working days',
  },
  worksThatDay: (doctor) => `${doctor} already works on this day. You do not need to open it.`,
  oneOfThem: 'One of these doctors',
  errors: {
    dateRequired: 'Choose the day.',
    dateInvalid: 'Choose a day from today to 12 months ahead.',
    toDateInvalid: 'Choose a day from today to 12 months ahead.',
    toDateOrder: 'The last day must be the first day or later.',
    hoursOneDay: 'Some hours can be closed on one day only. Set the last day to the first day.',
    span: 'Choose whether the whole day or some hours are closed.',
    from: 'Choose the start time.',
    to: 'Choose the end time.',
    toOrder: 'The end time must be later than the start time.',
    toShort: 'This is shorter than one visit.',
    note: 'The note is longer than 120 characters.',
    doctor: 'Choose the whole office or one doctor.',
    doctors: 'Choose at least one doctor.',
  },
}

export const daysDict = (lang: CoreLang): DaysDict => (lang === 'fa' ? fa : en)
