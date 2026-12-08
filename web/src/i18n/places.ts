// The words of the about page (S7, S22) and the office page (S5). Persian and the English about
// page are from mockups/about.*.html and office.fa.html; the English office page has no mockup
// ("Screens that reuse a template"), so its words and any other sentence the design does not give
// are marked "W7" and listed in the cycle report for the designer. Facts come from SiteConfig.
import type { Lang } from '@clinic/shared'

export interface PlacesDict {
  about: {
    /** The line under the name: role and city. */
    roleLine: (role: string) => string
    alsoWritten: string
    posts: string
    training: string
    note: string
    operates: string
    sees: string
    /** W7: the "where he sees patients" paragraph, built from the configured office facts. */
    seesLine: (officeLine: string, hours: string) => string
    officeLink: string
    /** Rendered only when the council number is set. */
    registration: string
    /** W7. */
    councilNumber: (n: string) => string
    publications: string
  }
  office: {
    address: string
    phones: string
    hours: string
    /** W7: the hours table's accessible name is its heading; the closing time cell. */
    span: (opens: string, closes: string) => string
    otherDays: string
    mapsIn: string
    coordinates: string
    metro: string
    nearStation: (station: string) => string
    car: string
    /** W7: the car line from the configured office line. */
    carLine: (officeLine: string) => string
    look: string
    /** The credit around the source's name, which is set in Latin letters. */
    mapCredit: readonly [string, string]
  }
}

const fa: PlacesDict = {
  about: {
    roleLine: (role) => `${role}، تهران.`,
    alsoWritten: 'نام دکتر این‌گونه هم نوشته می‌شود:',
    posts: 'سمت‌ها',
    training: 'آموزش',
    note: 'چند خط دربارهٔ دکتر',
    operates: 'چه چیزهایی را جراحی می‌کند',
    sees: 'کجا بیمار می‌بیند',
    seesLine: (line, hours) =>
      `مطب دکتر در ${line} است و ${hours} باز است. جراحی‌ها در بیمارستان انجام می‌شود.`,
    officeLink: 'نشانی، نقشه و مسیر',
    registration: 'نظام پزشکی',
    councilNumber: (n) => `شمارهٔ نظام پزشکی: ${n}`,
    publications: 'مقاله‌ها',
  },
  office: {
    address: 'نشانی',
    phones: 'تلفن مطب',
    hours: 'روزها و ساعت‌های مطب',
    span: (opens, closes) => `${opens} تا ${closes}`,
    otherDays: 'روزهای دیگر مطب بسته است. پیش از آمدن نوبت بگیرید.',
    mapsIn: 'باز کردن نشانی در برنامهٔ نقشه',
    coordinates: 'مختصات:',
    metro: 'با مترو',
    nearStation: (station) => `${station}. مطب نزدیک ایستگاه است.`,
    car: 'با خودرو',
    carLine: (line) => `مطب در ${line} است. نشانی را در برنامهٔ نقشهٔ خود باز کنید.`,
    look: 'ساختمان و مطب',
    mapCredit: ['نقشهٔ ساده، نه به مقیاس. دادهٔ نقشه: © مشارکت‌کنندگان ', ''],
  },
}

const en: PlacesDict = {
  about: {
    roleLine: (role) => `${role}, Tehran, Iran.`,
    alsoWritten: 'Also written:',
    posts: 'Posts',
    training: 'Training',
    note: 'A few lines about him',
    operates: 'What he operates on',
    sees: 'Where he sees patients',
    seesLine: (line, hours) =>
      `His own office is at ${line}. It is open on ${hours}. Operations are done at hospital.`,
    officeLink: 'Address, map and directions',
    registration: 'Registration',
    councilNumber: (n) => `Medical Council number: ${n}`,
    publications: 'Publications',
  },
  office: {
    address: 'Address',
    phones: 'Office phone',
    hours: 'Office days and hours',
    span: (opens, closes) => `${opens} to ${closes}`,
    otherDays: 'The office is closed on other days. Book before you come. Times are Tehran time.',
    mapsIn: 'Open the address in a map app',
    coordinates: 'Coordinates:',
    metro: 'By metro',
    nearStation: (station) => `${station}. The office is near the station.`,
    car: 'By car',
    carLine: (line) => `The office is at ${line}. Open the address in your map app.`,
    look: 'The building and the office',
    mapCredit: ['A simple map, not to scale. Map data: © ', ' contributors'],
  },
}

export function places(lang: Lang): PlacesDict {
  return lang === 'fa' ? fa : en
}
