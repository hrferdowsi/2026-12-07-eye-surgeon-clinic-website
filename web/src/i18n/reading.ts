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
  visitLead: 'زمان برای شما نگه داشته می‌شود؛ اگر لازم شود تغییر کند، مطب تماس می‌گیرد.',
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
  utcOffset: 'به وقت تهران (UTC+۳:۳۰)',
}

export const readingEn: ReadingDict = {
  crumbs: 'Where you are',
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
  visitLead: 'The time is kept for you. The office phones only if it has to change.',
  request: 'Ask to be called',
  phone: 'Phone:',
  asideTopic: 'Booking and related pages',
  asideArea: 'Booking',
  areaTopics: () => 'Pages on this subject',
  relatedArticles: 'Related articles',
  relatedPages: 'Related pages',
  articlesHeading: 'Articles',
  questionsLink: 'Practical questions',
  abroadAside: 'The office in short',
  abroadOffice: 'The office',
  abroadReach: 'Reaching the office',
  utcOffset: '(UTC+3:30)',
}
