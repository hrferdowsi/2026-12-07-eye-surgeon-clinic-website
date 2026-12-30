// (cr-11-T128; R26b, BA-149, MK-88) The words of the list of online services, its question, its history
// and its reminder: content/messages.md, "Online services: the staff's list". What patients read is
// not here: it is read from the pages' own words, so the preview cannot say something else.
// "(proposal)" marks words that document does not give; they are listed in the cycle's report.
import type { CoreLang, Lang, SwitchFeature, SwitchPlace } from '@clinic/shared/core'

export interface SwitchesDict {
  title: string
  state: { on: string; some: string; off: string }
  /** The intro's first sentence, which a doctor reads too, and the rest. */
  intro: readonly [forAll: string, forWhoChanges: string]
  language: string
  columns: { service: string; where: string; languages: string }
  service: Record<SwitchFeature, string>
  /** The service inside a sentence. */
  serviceIn: Record<SwitchFeature, string>
  place: Record<SwitchPlace, string>
  where: Record<SwitchPlace, string>
  langs: Record<Lang, string>
  on: string
  off: string
  allOn: string
  allOff: string
  offIn: (langs: string) => string
  /** The languages of a sentence: some, and every one of the row. */
  inLangs: (langs: string) => string
  inAll: string
  and: string
  /** `when` holds the day and the time. */
  last: (when: string, name: string) => string
  doctorOnly: string
  save: string
  cancel: string
  row: { off: string; on: string }
  every: { off: string; on: string; hint: string }
  unchanged: string
  notSaved: string
  ask: {
    one: (row: string) => string
    many: string
    all: string
    alsoOn: string
    stays: string
    booking: string
    requests: string
    elsewhere: string
    preview: string
    label: (serviceWhere: string, lang: string) => string
    means: string
    same: (langs: string) => string
    go: string
  }
  saved: {
    off: (row: string) => string
    on: (row: string) => string
    allOff: string
    allOn: string
  }
  history: {
    heading: string
    off: (row: string) => string
    on: (row: string) => string
    both: (serviceWhere: string, off: string, on: string) => string
  }
  actingAs: (admin: string, user: string) => string
  reminder: { some: string; all: string; go: string; doctor: string }
  myDays: { name: string; line: string }
}

const fa: SwitchesDict = {
  title: 'خدمات آنلاین',
  state: { on: 'همه روشن است', some: 'بعضی خاموش است', off: 'همه خاموش است' },
  intro: [
    'هر سطر یک خدمت است و جایی که بیمار آن را می‌بیند.',
    'اگر مطب نمی‌تواند به خدمتی رسیدگی کند، یا به یک زبان نمی‌تواند، آن را خاموش کنید. بیماران به جای آن شمارهٔ مطب را می‌بینند.',
  ],
  language:
    'زبان یعنی زبان صفحه‌ای که بیمار باز کرده است. بیمار می‌تواند زبان را عوض کند و اگر آنجا روشن باشد از آن استفاده کند.',
  columns: { service: 'خدمت', where: 'کجا', languages: 'زبان‌ها' },
  service: {
    booking: 'نوبت‌گیری آنلاین',
    call: 'درخواست تماس',
    abroad: 'فرم بیماران خارج از ایران',
  },
  serviceIn: {
    booking: 'نوبت‌گیری آنلاین',
    call: 'درخواست تماس',
    abroad: 'فرم بیماران خارج از ایران',
  },
  place: { public: 'سایت', portal: 'صفحهٔ بیمار (پس از ورود)' },
  where: { public: 'در سایت', portal: 'در صفحهٔ بیمار' },
  langs: { fa: 'فارسی', en: 'انگلیسی', ar: 'عربی', tg: 'تاجیکی' },
  on: 'روشن',
  off: 'خاموش',
  allOn: 'در همهٔ زبان‌ها روشن',
  allOff: 'در همهٔ زبان‌ها خاموش',
  offIn: (langs) => `خاموش به ${langs}`,
  inLangs: (langs) => `به ${langs}`,
  inAll: 'در همهٔ زبان‌ها',
  and: ' و ',
  last: (when, name) => `آخرین تغییر: ${when}، ${name}`,
  doctorOnly: 'مدیر و منشی‌ها می‌توانند این فهرست را تغییر دهند.',
  save: 'ثبت تغییرات',
  cancel: 'انصراف',
  row: { off: 'خاموش کردن در همهٔ زبان‌ها', on: 'روشن کردن در همهٔ زبان‌ها' },
  every: {
    off: 'خاموش کردن همه',
    on: 'روشن کردن همه',
    hint: 'هرچه را پیش از این هم خاموش بوده روشن می‌کند.',
  },
  unchanged: 'چیزی تغییر نکرده است.',
  notSaved: 'تغییر ثبت نشد. دوباره تلاش کنید.',
  ask: {
    one: (row) => `${row} خاموش شود؟`,
    many: 'این‌ها خاموش شوند؟',
    all: 'همهٔ خدمات آنلاین خاموش شود؟',
    alsoOn: 'هم‌زمان روشن می‌شود:',
    stays: 'تا وقتی کسی دوباره روشنش کند خاموش می‌ماند.',
    booking: 'نوبت‌های ثبت‌شده لغو نمی‌شوند و شما همچنان می‌توانید نوبت تلفنی ثبت کنید.',
    requests: 'درخواست‌های رسیده سر جای خود می‌مانند.',
    elsewhere: 'در زبان‌ها و جاهای دیگر روشن می‌ماند.',
    preview: 'بیماران این را می‌بینند:',
    label: (what, lang) => `${what}، به ${lang}`,
    means: 'معنی به فارسی:',
    same: (langs) => `همین پیام به ${langs}`,
    go: 'خاموش کردن',
  },
  saved: {
    off: (row) => `خاموش شد: ${row}.`,
    on: (row) => `روشن شد: ${row}.`,
    allOff: 'همهٔ خدمات آنلاین خاموش شد.',
    allOn: 'همهٔ خدمات آنلاین روشن شد.',
  },
  history: {
    heading: 'سابقه',
    off: (row) => `${row} را خاموش کرد`,
    on: (row) => `${row} را روشن کرد`,
    both: (what, off, on) => `${what}: ${off} خاموش؛ ${on} روشن`,
  },
  actingAs: (admin, user) => `${admin} به جای ${user}`,
  reminder: {
    some: 'بعضی خدمات آنلاین خاموش است',
    all: 'همهٔ خدمات آنلاین خاموش است',
    go: 'رفتن به خدمات آنلاین',
    doctor: 'برای تغییر آن با مدیر یا منشی صحبت کنید.',
  },
  myDays: { name: 'روزهای کاری من', line: 'بستن یا باز کردن روز در تقویم خودم' },
}

const en: SwitchesDict = {
  title: 'Online services',
  state: { on: 'Everything is on', some: 'Some are off', off: 'Everything is off' },
  intro: [
    'Each row is one service and the place where patients see it.',
    'If the office cannot handle a service, or not in one language, turn it off. Patients see the office number instead.',
  ],
  language:
    'The language is that of the page the patient has open. A patient can change the language and use the service there if it is on.',
  columns: { service: 'Service', where: 'Where', languages: 'Languages' },
  service: {
    booking: 'Online booking',
    call: 'Call requests',
    abroad: 'Form for patients from abroad',
  },
  serviceIn: {
    booking: 'online booking',
    call: 'call requests',
    abroad: 'the form for patients from abroad',
  },
  place: { public: 'Public site', portal: 'Patient page (after sign-in)' },
  where: { public: 'on the public site', portal: 'on the patient page' },
  langs: { fa: 'Persian', en: 'English', ar: 'Arabic', tg: 'Tajik' },
  on: 'On',
  off: 'Off',
  allOn: 'On in all languages',
  allOff: 'Off in all languages',
  offIn: (langs) => `Off in ${langs}`,
  inLangs: (langs) => `in ${langs}`,
  inAll: 'in all languages',
  and: ' and ',
  last: (when, name) => `Last change: ${when}, by ${name}`,
  doctorOnly: 'The admin and the assistants can change this list.',
  save: 'Save changes',
  cancel: 'Cancel',
  row: { off: 'Turn off in all languages', on: 'Turn on in all languages' },
  every: {
    off: 'Turn everything off',
    on: 'Turn everything on',
    hint: 'This also turns on whatever was off before.',
  },
  unchanged: 'Nothing has changed.',
  notSaved: 'The change was not saved. Try again.',
  ask: {
    one: (row) => `Turn off ${row}?`,
    many: 'Turn these off?',
    all: 'Turn all online services off?',
    alsoOn: 'Turned on at the same time:',
    stays: 'It stays off until someone turns it on again.',
    booking:
      'Visits already booked are not cancelled, and you can still add visits booked by phone.',
    requests: 'Requests already received stay where they are.',
    elsewhere: 'It stays on in the other languages and places.',
    preview: 'Patients will see this:',
    label: (what, lang) => `${what}, in ${lang}`,
    means: 'In English:',
    same: (langs) => `The same message in ${langs}`,
    go: 'Turn off',
  },
  saved: {
    off: (row) => `Turned off: ${row}.`,
    on: (row) => `Turned on: ${row}.`,
    allOff: 'All online services are off.',
    allOn: 'All online services are on.',
  },
  history: {
    heading: 'History',
    off: (row) => `Turned off ${row}`,
    on: (row) => `Turned on ${row}`,
    both: (what, off, on) => `${what}: ${off} off; ${on} on`,
  },
  actingAs: (admin, user) => `${admin} as ${user}`,
  reminder: {
    some: 'Some online services are off',
    all: 'All online services are off',
    go: 'Go to online services',
    doctor: 'To change this, speak to the admin or an assistant.',
  },
  // the line: (proposal)
  myDays: { name: 'My working days', line: 'Close or open a day in my own calendar' },
}

export const switchesDict = (lang: CoreLang): SwitchesDict => (lang === 'fa' ? fa : en)
