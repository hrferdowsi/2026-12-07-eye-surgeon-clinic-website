// Persian interface strings (R2: ی and ک, half-spaces). Wording from design/mockups/*.fa.html.
import { formsFa } from './forms-fa.js'
import { readingFa } from './reading.js'
import type { Dict } from './types.js'

export const fa: Dict = {
  dir: 'rtl',
  listSep: '، ',
  cant: {
    ask: 'وقت مناسبی پیدا نکردید؟',
    ways: 'با مطب تماس بگیرید، یا درخواست تماس بدهید تا مطب با شما تماس بگیرد.',
    callOnly: 'با مطب تماس بگیرید.',
    optometrist: 'فعلاً زمان خالی برای بینایی‌سنج نیست. با مطب تماس بگیرید یا درخواست تماس بدهید.',
    optometristOnly: 'فعلاً زمان خالی برای بینایی‌سنج نیست. با مطب تماس بگیرید.',
    call: 'تماس با مطب:',
    hours: 'روزها و ساعت‌های مطب:',
    go: 'درخواست تماس',
  },
  bookingOff: {
    heading: 'نوبت خود را تلفنی بگیرید',
    text: 'فعلاً از اینجا نمی‌توانید آنلاین نوبت بگیرید. برای گرفتن نوبت با مطب تماس بگیرید',
    existing: ['نوبت دارید؟ آن را در ', '«پیگیری نوبت»', ' ببینید یا لغو کنید.'],
    refused:
      'این نوبت ثبت نشد، چون فعلاً از اینجا نمی‌توانید آنلاین نوبت بگیرید. برای گرفتن نوبت با مطب تماس بگیرید:',
  },
  abroadOff: {
    heading: 'تماس با مطب',
    text: 'فرم پرسش فعلاً در این صفحه نیست. لطفاً با مطب تماس بگیرید.',
    refused:
      'پرسش شما فرستاده نشد، چون فعلاً نمی‌توانید از این صفحه پرسش بفرستید. با مطب تماس بگیرید:',
    had: 'اگر پیش‌تر برای همین پرسش کد پیگیری گرفته‌اید، پرسش به مطب رسیده است.',
  },
  messageKind: {
    information: 'برای اطلاع:',
    success: 'انجام شد:',
    warning: 'هشدار:',
    error: 'خطا:',
  },
  and: ' و ',
  skip: 'رفتن به متن صفحه',
  siteSections: 'بخش‌های سایت',
  menu: 'فهرست',
  call: 'تماس با مطب',
  book: 'گرفتن نوبت',
  callAndBook: 'تماس و نوبت',
  langKept: 'زبانی که انتخاب کنید در این دستگاه به یاد می‌ماند.',
  autoNote: null,
  officeLabel: 'مطب:',
  tehranTime: 'به وقت تهران',
  rangeTo: 'تا',
  nav: {
    about: 'دربارهٔ دکتر',
    office: 'مطب و مسیر',
    articles: 'نوشته‌ها و پرسش‌ها',
    articlesMenu: 'نوشته‌ها',
    abroad: 'بیماران خارج از ایران',
    check: 'پیگیری نوبت',
    signIn: 'ورود به حساب',
    privacy: 'حریم خصوصی',
  },
  weekdays: {
    sat: 'شنبه',
    sun: 'یکشنبه',
    mon: 'دوشنبه',
    tue: 'سه‌شنبه',
    wed: 'چهارشنبه',
    thu: 'پنجشنبه',
    fri: 'جمعه',
  },
  weekdayLetters: { sat: 'ش', sun: 'ی', mon: 'د', tue: 'س', wed: 'چ', thu: 'پ', fri: 'ج' },
  hoursLine: (days, opens, closes) => `${days}، ${opens} تا ${closes}`,
  title: (name, role) => `${name} | ${role}، تهران`,
  home: {
    portraitAlt: (name) => `${name} در باغ، کنار برگ‌های سرخ پاییز`,
    areasHeading: 'زمینه‌های تخصصی',
    bookHeading: 'نوبت خود را آنلاین بگیرید',
    bookLead:
      'روز و ساعت را انتخاب کنید؛ نوبتتان همان لحظه ثبت می‌شود. مطب فقط اگر زمان نوبت باید تغییر کند با شما تماس می‌گیرد.',
    bookHours: 'روزها و ساعت‌های مطب:',
    aboutHeading: 'دربارهٔ دکتر',
    theatreAlt: (name) => `${name} با کلاه، ماسک و عینک، هنگام عمل جراحی`,
    alsoWritten: () => '',
    aboutLink: 'آموزش، سمت‌ها و بیمارستان‌ها',
    officeHeading: 'مطب',
    officePhone: 'تلفن مطب',
    daysAndHours: 'روزها و ساعت‌ها',
    readHeading: 'پیش از مراجعه بخوانید',
    allArticles: 'همهٔ نوشته‌ها و پرسش‌ها',
    abroadHeading: 'خارج از ایران زندگی می‌کنید؟',
    // (cr-4-T14, MK-27) message 9 as revised in cr-4.
    abroadLead: 'پرسش خود را برای مطب بفرستید. معاینه و جراحی در تهران انجام می‌شود.',
    abroadLeadNoForm: 'معاینه و جراحی در تهران انجام می‌شود.',
    abroadButton: 'راهنمای بیماران خارج از ایران',
  },
  maps: { google: 'گوگل', neshan: 'نشان', balad: 'بلد', order: ['neshan', 'balad', 'google'] },
  footer: {
    treatments: 'درمان‌ها',
    site: 'سایت',
    general: 'نوشته‌های این سایت اطلاعات عمومی است و جای معاینهٔ پزشک را نمی‌گیرد.',
    outside: { question: 'خارج از ایران زندگی می‌کنید؟', link: 'پرسش خود را برای مطب بفرستید' },
    profiles: {
      lead: 'دکتر فردوسی در:',
      instagram: { text: 'اینستاگرام', name: 'دکتر فردوسی در اینستاگرام' },
      linkedin: { text: 'لینکدین', name: 'دکتر فردوسی در لینکدین' },
    },
  },
  photo: {
    exam: {
      alt: (name) => `${name} چشم پسری را با دستگاه معاینهٔ چشم (اسلیت‌لمپ) معاینه می‌کند.`,
      caption: 'معاینهٔ چشم در مطب',
    },
  },
  licence: {
    label: 'پروانهٔ تبلیغات',
    qrAlt: 'رمزینهٔ پروانهٔ تبلیغات',
    sideAlt: 'تصویر پروانهٔ تبلیغات',
  },
  testPage: {
    heading: 'صفحهٔ آزمایشی',
    text: 'این صفحه فقط برای آزمودن پوستهٔ سند است.',
  },
  reading: readingFa,
  forms: formsFa,
}
