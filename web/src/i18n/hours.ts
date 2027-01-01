// (cr-11-T145; R68a, BA-157, DS-170) The words of a doctor's weekly hours: content/messages.md,
// "Opening one day, the weekly hours, moving a visit" and the paragraph under the doctors' table.
import type { CoreLang } from '@clinic/shared/core'

export interface HoursDict {
  own: string
  of: (doctor: string) => string
  backOwn: string
  days: string
  from: string
  to: string
  /** The hidden end of a select's name, so that each names its day. */
  ofDay: (day: string) => string
  length: string
  minutes: (n: string) => string
  choose: string
  stay: string
  save: string
  cancel: string
  /** The one-shot notice, to the doctor and to the desk (bug cr-11-sit3-functional-3). */
  savedOwn: string
  savedFor: (doctor: string) => string
  noDay: string
  both: string
  order: string
  /** Under the doctors' table: Dr Ferdousi's hours, and what the other hours do. */
  fixed: string
  table: string
}

const fa: HoursDict = {
  own: 'ساعت کار هفتگی من',
  of: (doctor) => `ساعت کار هفتگی ${doctor}`,
  backOwn: 'روزهای کاری من',
  days: 'روزهای هفته',
  from: 'از ساعت',
  to: 'تا ساعت',
  ofDay: (day) => `، ${day}`,
  length: 'طول هر نوبت',
  minutes: (n) => `${n} دقیقه`,
  choose: 'انتخاب کنید',
  stay: 'نوبت‌هایی که پیش از این ثبت شده‌اند سر جای خود می‌مانند.',
  save: 'ثبت',
  cancel: 'انصراف',
  savedOwn: 'ساعت کار هفتگی ثبت شد.',
  savedFor: (doctor) => `ساعت کار هفتگی ${doctor} ثبت شد.`,
  noDay: 'دست‌کم یک روز را انتخاب کنید.',
  both: 'ساعت شروع و ساعت پایان را انتخاب کنید.',
  order: 'ساعت پایان باید بعد از ساعت شروع باشد.',
  fixed:
    'ساعت کار دکتر فردوسی در همهٔ صفحه‌های سایت نوشته شده است و از اینجا تغییر نمی‌کند؛ برای بستن یا باز کردن یک روز به «روزهای کاری» بروید.',
  table:
    'بیماری که در قدم اول «بینایی‌سنج» را انتخاب می‌کند فقط نوبت‌های او را می‌بیند. تا وقتی ساعتی برای او ثبت نشده، بیمار به جای نوبت‌ها شمارهٔ مطب را می‌بیند. نوبتی را می‌توان در همان ساعت به پزشک دیگری داد، اگر او در آن ساعت کار کند و نوبت دیگری نداشته باشد («دادن به پزشک دیگر» در کارهای نوبت).',
}

const en: HoursDict = {
  own: 'My weekly hours',
  of: (doctor) => `Weekly hours: ${doctor}`,
  backOwn: 'My working days',
  days: 'Days of the week',
  from: 'From (time)',
  to: 'To (time)',
  ofDay: (day) => `, ${day}`,
  length: 'Length of each visit',
  minutes: (n) => `${n} minutes`,
  choose: 'Choose',
  stay: 'Visits already booked stay as they are.',
  save: 'Save',
  cancel: 'Cancel',
  savedOwn: 'Your weekly hours are saved.',
  savedFor: (doctor) => `The weekly hours of ${doctor} are saved.`,
  noDay: 'Choose at least one day.',
  both: 'Choose a start time and an end time.',
  order: 'The end time must be later than the start time.',
  fixed:
    'Dr Ferdousi’s hours are shown on every page of the site and cannot be changed here. To close or open a day, go to “Working days”.',
  table:
    'A patient who chooses the optometrist in the first step sees only the optometrist’s times. Until hours are set for the optometrist, the patient sees the office number instead. A visit can be given to another doctor at the same time if that doctor works then and has no other booking (“Move to another doctor” in the visit’s actions).',
}

export const hoursDict = (lang: CoreLang): HoursDict => (lang === 'fa' ? fa : en)
