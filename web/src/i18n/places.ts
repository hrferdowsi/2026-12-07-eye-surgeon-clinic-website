// The words of the about page (S7, S22) and the office page (S5). Persian and the English about
// page are from mockups/about.*.html and office.fa.html; the English office page has no mockup
// ("Screens that reuse a template"), so its words and any other sentence the design does not give
// are marked "W7" and listed in the cycle report for the designer. Facts come from SiteConfig.
import type { Lang } from '@clinic/shared/core'
import { placesAr } from './ar.js'
import { placesTg } from './tg.js'

export interface PlacesDict {
  about: {
    /** Before the other spelling of his name, a line of its own under his titles (DS-182). */
    alsoWritten: string
    /** (cr-11-71) The one heading of the page: his interests. */
    outside: string
    /** (cr-11-72, MK-98) The photograph beside it. */
    cliffAlt: (name: string) => string
    /** The link to the office page: in the footer, on the home page and on the abroad pages. */
    officeLink: string
    /** W7. One plain line each, only when set. */
    councilNumber: (n: string) => string
    publications: (items: readonly string[]) => string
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
    /** cr-1-5: the one block that opens with the configured location line (Decisions cr-1 5). */
    directions: string
    openInApp: string
    /** cr-1-13 (R14a): the heading of the services list in the band's second column. */
    services: string
    /** The credit around the source's name, which is set in Latin letters. */
    mapCredit: readonly [string, string]
    /** (cr-2, MK-12, DS-19) The label over the Persian address shown for a driver on the Arabic
     *  and Tajik office pages; null where the page's own address is the Persian one or none is
     *  shown (Persian, English). */
    persianAddress: string | null
    /** (cr-9-1) The postal code line under the address; the code already in the page's digits. */
    postalCode: (code: string) => string
  }
}

const fa: PlacesDict = {
  about: {
    alsoWritten: 'نام دکتر این‌گونه هم نوشته می‌شود:',
    outside: 'بیرون از مطب',
    cliffAlt: (name) => `${name} روی صخره‌ای بر فراز دریا نشسته است.`,
    officeLink: 'نشانی، نقشه و مسیر',
    councilNumber: (n) => `شمارهٔ نظام پزشکی: ${n}`,
    publications: (items) => `مقاله‌ها: ${items.join('؛ ')}`,
  },
  office: {
    persianAddress: null,
    postalCode: (code) => `کد پستی: ${code}`,
    address: 'نشانی',
    phones: 'تلفن مطب',
    hours: 'روزها و ساعت‌های مطب',
    span: (opens, closes) => `${opens} تا ${closes}`,
    otherDays: 'روزهای دیگر مطب بسته است. پیش از آمدن نوبت بگیرید.',
    mapsIn: 'باز کردن نشانی در برنامهٔ نقشه',
    coordinates: 'مختصات:',
    directions: 'مسیر',
    openInApp: 'نشانی را در برنامهٔ نقشهٔ خود باز کنید.',
    services: 'در مطب',
    mapCredit: ['نقشهٔ ساده، نه به مقیاس. دادهٔ نقشه: © مشارکت‌کنندگان ', ''],
  },
}

const en: PlacesDict = {
  about: {
    alsoWritten: 'Also written:',
    outside: 'Away from work',
    cliffAlt: (name) => `${name} sitting on a rocky cliff above the sea`,
    officeLink: 'Address, map and directions',
    councilNumber: (n) => `Medical Council number: ${n}`,
    publications: (items) => `Publications: ${items.join('; ')}`,
  },
  office: {
    persianAddress: null,
    postalCode: (code) => `Postal code: ${code}`,
    address: 'Address',
    phones: 'Office phone',
    hours: 'Office days and hours',
    span: (opens, closes) => `${opens} to ${closes}`,
    otherDays: 'The office is closed on other days. Book before you come. Times are Tehran time.',
    mapsIn: 'Open the address in a map app',
    coordinates: 'Coordinates:',
    directions: 'Directions',
    openInApp: 'Open the address in your map app.',
    services: 'At the office',
    mapCredit: ['A simple map, not to scale. Map data: © ', ' contributors'],
  },
}

const PLACES: Record<Lang, PlacesDict> = { fa, en, ar: placesAr, tg: placesTg }

export function places(lang: Lang): PlacesDict {
  return PLACES[lang]
}
