// Persian interface strings (R2: ی and ک, half-spaces). Wording from design/mockups/*.fa.html.
import { formsFa } from './forms-fa.js'
import { readingFa } from './reading.js'
import type { Dict } from './types.js'

export const fa: Dict = {
  dir: 'rtl',
  listSep: '، ',
  and: ' و ',
  skip: 'رفتن به متن صفحه',
  siteSections: 'بخش‌های سایت',
  menu: 'فهرست',
  call: 'تماس با مطب',
  book: 'گرفتن نوبت',
  callAndBook: 'تماس و نوبت',
  autoNote: null,
  dushanbe: {
    heading: 'مراجعه در دوشنبه، تاجیکستان',
    lead: 'دکتر فردوسی در دوشنبه هم بیماران را می‌بیند.',
    button: 'بپرسید دکتر کی در دوشنبه است',
    map: 'نقشه (گوگل)',
    callLine: (place) => [
      `اگر مستقیم با ${place} تماس می‌گیرید (`,
      ')، بگویید که برای دکتر احمدعلی فردوسی نوبت می‌خواهید.',
    ],
    sayName: 'نام دکتر به خط تاجیکی:',
    photoAlt:
      'دکتر احمدعلی فردوسی در اتاق معاینه با بیماری گفت‌وگو می‌کند؛ بیمار از پشت دیده می‌شود.',
  },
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
    signIn: 'ورود بیماران',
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
    areasHeading: 'آنچه دکتر درمان می‌کند',
    bookHeading: 'نوبت مطب را همین‌جا بگیرید',
    bookLead: 'زمان برای شما نگه داشته می‌شود؛ اگر لازم شود تغییر کند، مطب تماس می‌گیرد.',
    requestLine: 'زمان مناسبی نیست یا ترجیح می‌دهید با شما تماس بگیرند؟ شماره‌تان را بگذارید.',
    requestButton: 'درخواست تماس',
    privacyLine: 'آنچه می‌نویسید فقط برای نوبت شما در مطب به کار می‌رود و به کسی داده نمی‌شود.',
    aboutHeading: 'دربارهٔ دکتر',
    theatreAlt: (name) => `${name} با کلاه، ماسک و عینک، هنگام عمل جراحی`,
    theatreCaption: 'در اتاق عمل',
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
  building: {
    slot_3: {
      alt: () =>
        'نمای ساختمان مطب از آن سوی خیابان، با تابلوی داروخانه و تابلوهای پزشکان بالای ورودی',
      caption: 'ساختمان پلاک ۵۸ از آن سوی خیابان',
    },
    slot_4: {
      alt: (name) => `تابلوی ${name} بالای ورودی ساختمان`,
      caption: 'این تابلو را بالای ورودی پیدا کنید',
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
