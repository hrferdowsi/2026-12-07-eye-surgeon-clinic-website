// Interface strings of the reading pages (area, topic, article, index, questions, privacy,
// abroad text). Wording from design/mockups/topic.*.html and area.fa.html; where a mockup has no
// string (marked "gap"), the wording follows the design's voice and is listed in the report.
import type { FixedPart } from '../content/loader.js'

export interface ReadingDict {
  crumbs: string
  home: string
  toc: string
  updated: (date: string) => string
  author: (name: string) => string
  reviewer: (name: string) => string
  ageLabel: string
  parts: Record<FixedPart, string>
  visitHeading: string
  visitLead: string
  request: string
  phone: string
  asideTopic: string
  asideArea: string
  areaTopics: (area: string) => string
  relatedArticles: string
  relatedPages: string
  articlesHeading: string
  questionsLink: string
  abroadAside: string
  abroadOffice: string
  /** cr-1-5: the abroad page's section on reaching the office (mockups/abroad.en.html, #reach). */
  abroadReach: string
  /** (cr-11-T19; abroad.*.html) The sentence with the link to "Request a call". */
  callFromIran: readonly [before: string, link: string, after: string]
  utcOffset: string
}

/** (cr-2-T6) What Arabic and Tajik pages read: no topic, article or related-pages strings and no
 *  call request (those pages exist in Persian and English only). */
export type KeyReadingDict = Omit<
  ReadingDict,
  | 'updated'
  | 'author'
  | 'reviewer'
  | 'ageLabel'
  | 'parts'
  | 'request'
  | 'callFromIran'
  | 'asideTopic'
  | 'relatedArticles'
  | 'relatedPages'
  | 'articlesHeading'
  | 'questionsLink'
>

export const readingFa: ReadingDict = {
  crumbs: 'مسیر صفحه',
  home: 'خانه',
  toc: 'در این صفحه',
  updated: (date) => `به‌روزرسانی: ${date}`,
  author: (name) => `نوشتهٔ ${name}`,
  reviewer: (name) => `بازبینی پزشکی: ${name}`,
  ageLabel: 'سن پذیرش:',
  parts: {
    what: 'این مشکل چیست',
    who: 'در چه کسانی',
    signs: 'نشانه‌ها',
    treatment: 'درمان',
    anaesthesia: 'بیهوشی',
    recovery: 'بهبودی',
    risks: 'خطرها',
  },
  visitHeading: 'برای معاینه نوبت بگیرید',
  visitLead:
    'روز و ساعت را انتخاب کنید؛ نوبتتان همان لحظه ثبت می‌شود. مطب فقط اگر زمان نوبت باید تغییر کند با شما تماس می‌گیرد.',
  request: 'درخواست تماس',
  phone: 'تلفن:',
  asideTopic: 'نوبت و صفحه‌های مرتبط',
  asideArea: 'نوبت',
  areaTopics: (area) => `دربارهٔ ${area} بخوانید`,
  relatedArticles: 'نوشته‌های مرتبط',
  relatedPages: 'صفحه‌های مرتبط',
  articlesHeading: 'نوشته‌ها',
  questionsLink: 'پرسش‌های کاربردی',
  abroadAside: 'مطب به‌طور خلاصه',
  abroadOffice: 'مطب',
  abroadReach: 'رسیدن به مطب',
  callFromIran: [
    'اگر می‌توانید به تماسی از ایران جواب بدهید، ',
    'درخواست تماس',
    ' هم می‌توانید بفرستید.',
  ],
  utcOffset: 'به وقت تهران (UTC+۳:۳۰)',
}

export const readingEn: ReadingDict = {
  crumbs: 'Breadcrumb',
  home: 'Home',
  toc: 'On this page',
  updated: (date) => `Updated ${date}`,
  author: (name) => `Written by ${name}`,
  reviewer: (name) => `Medically reviewed by ${name}`,
  ageLabel: 'Age:',
  parts: {
    what: 'What it is',
    who: 'Who it affects',
    signs: 'Signs',
    treatment: 'Treatment',
    anaesthesia: 'Anaesthesia',
    recovery: 'Recovery',
    risks: 'Risks',
  },
  visitHeading: 'Book an examination',
  visitLead:
    'Choose a day and time, and your visit is booked at once. The office will phone only if the time has to change.',
  request: 'Request a call',
  phone: 'Phone:',
  asideTopic: 'Booking and related pages',
  asideArea: 'Booking',
  areaTopics: () => 'Pages about this',
  relatedArticles: 'Related articles',
  relatedPages: 'Related pages',
  articlesHeading: 'Articles',
  questionsLink: 'Practical questions',
  abroadAside: 'The office at a glance',
  abroadOffice: 'The office',
  abroadReach: 'Reaching the office',
  callFromIran: ['If you can take a call from Iran, you can also ', 'request a call', '.'],
  utcOffset: '(UTC+3:30)',
}
