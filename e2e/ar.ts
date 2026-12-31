// Arabic expected strings for the cr-2 Arabic and Tajik specs. Arabic is written with U+064A and U+0643;
// tools/scan.mjs (R2) exempts this file, so the specs import the text from here.
import { areaNames } from './cr3-support.js'

export const OFFICE_LANGUAGES_LINE_AR = /لغة العيادة هي الفارسية/
export const TEHRAN_TIME_AR = 'بتوقيت طهران'
export const IN_ENGLISH_AR = /بالإنجليزية/
export const SWITCH_NAME_AR = 'العربية'

export const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
]
export const DECEMBER_AR = 'ديسمبر'

/** The five area names as the content files give them (cr-3-T3: read, not spelled, so a new wording does not break the suite). */
export const AREA_NAMES_AR = areaNames('ar')
export const DOCTOR_NAME_AR = 'فردوسي'
export const IRAN_AR = /إيران/

export const WHEN_AR = /الاثنين 14 ديسمبر 2026،? 16:00 بتوقيت طهران/
export const JALALI_AR = /بالتقويم الإيراني: الاثنين 23 آذر 1405/

export const STREET_NAME_AR = 'شارع شريعتي'
export const STREET_AR = /شارع شريعتي/g
export const STREET_OR_ZIBA_AR = /شارع شريعتي|شارع زيبا/g
export const SOUTH_AR = /الجنوبي|جنوب/u
export const REPLY_IN_ARABIC_AR = /(?:يتحدث|نتحدث|تتحدث)[^.]*العربية/u

/** Israel in Arabic spellings; the product carries none (01-scope.md constraint). */
export const ISRAEL_AR = 'اسرائيل|إسرائيل'

/** The strabismus area as the cr-3 change retired it (MK-18, MK-19): the old name and the old description. */
export const OLD_AREA_NAME_AR = 'الحَوَل'
export const OLD_DESCRIPTIONS_AR = [
  'الحول (انحراف العين) عند الأطفال والكبار',
  'الحَوَل (انحراف العين) عند الأطفال والكبار',
]

// cr-5: the Arabic alt text of the earlier theatre print, retired with it (MK-30). Kept here because tools/scan.mjs (R2) exempts this file.
export const RETIRED_THEATRE_ALT_AR = 'بثوب الجراحة والكمامة، أثناء عملية'

// cr-11: the words the about page's spec looks for.
export const ABOUT_AR = {
  surgeon: 'جرّاح عيون',
  university: 'جامعة الشهيد بهشتي للعلوم الطبية',
  medicine: (n: string) => `أكثر من ${n} عامًا من الخبرة في الطب`,
  family: 'عائلت',
}
export const ABOUT_GONE_AR = ['أين يستقبل المرضى']

/** The drawn map (content/messages.md, "The drawn map"; cr-11-55, MK-69): the labels, in the
 *  drawing's order, and the text alternative. */
export const MAP_LABELS_AR = [
  'شارع شريعتي',
  'شارع زيبا(كودكان ميناب)',
  'نحو ظفر',
  'نحو ميرداماد',
  'العيادة، رقم 58',
  'مترو شريعتي',
]
export const MAP_NAME_AR =
  'خريطة الطريق إلى العيادة؛ علامة الشمال تشير إلى الأعلى واليمين. يمتد شارع شريعتي من ظفر شمالًا إلى ميرداماد جنوبًا. العيادة في رقم 58، شارع زيبا (كودكان ميناب): شرق شارع شريعتي، على الجانب الجنوبي من شارع زيبا. يوجد موقف حافلات على الجانب نفسه من شارع شريعتي، جنوب شارع زيبا بقليل. مترو شريعتي على الجانب الغربي من شارع شريعتي، أبعد نحو الجنوب.'

// cr-11-T150 (cr11-services-abroad.spec.ts): the form for patients from abroad and booking switched
// off (content/messages.md, "Online services switched off").
export const ABROAD_CLOSED_AR = {
  heading: 'اتصل بالعيادة',
  text: 'نموذج الأسئلة غير متاح في هذه الصفحة حاليًا. يُرجى الاتصال بالعيادة.',
  refused: 'لم يُرسل سؤالك، لأن إرسال الأسئلة من هذه الصفحة غير متاح حاليًا. اتصل بالعيادة:',
}
export const ABROAD_FOOTER_AR = 'المرضى من خارج إيران'
export const CALL_THE_OFFICE_AR = 'اتصل بالعيادة:'
export const NOT_BOOKABLE_HERE_AR = 'لا يمكنك الحجز عبر الإنترنت من هنا حاليًا.'
export const SEND_WORDS_AR = 'أرسل سؤالك|إرسال سؤال|أرسل التفاصيل'
export const PREFERENCES_NAV_AR = 'اللغة، تسجيل الدخول'
