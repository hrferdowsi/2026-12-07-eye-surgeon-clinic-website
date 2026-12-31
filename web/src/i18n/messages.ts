// (cr-11-T47; DS-117, DS-118; BA-109, R102) The words of the messages as a messaging app: the list
// of conversations and the open one (design/mockups/staff.fa.html and staff.en.html, #messages,
// #thread). The "who sees this" lines are content/messages.md, "Who sees what you write". Words
// the record's messages share with these pages stay in notes.ts.
import type { CoreLang } from '@clinic/shared/core'

export interface MessagesDict {
  filter: string
  all: string
  patients: string
  colleagues: string
  patient: string
  colleague: string
  unread: string
  none: string
  back: string
  /** From a message's earlier versions. */
  toThread: string
  menu: string
  placeholder: string
  placeholderTo: (name: string) => string
  send: string
  /** The names as one: "Sample Doctor and Sample Administrator". */
  names: (names: readonly string[]) => string
  seesColleague: (names: string) => string
  seesAll: string
  seesPatient: string
  /** A row's time, when it is not today. */
  yesterday: string
  /** After a colleague's row: the patient the conversation is about. */
  about: (name: string) => string
  /** A patient's account in the other language of the portal, on their row. */
  language: Record<CoreLang, string>
  /** (cr-11-T91) The page of a new message. */
  aboutPatient: string
  cancel: string
}

const list = (locale: string) => {
  const f = new Intl.ListFormat(locale, { type: 'conjunction' })
  return (names: readonly string[]) => f.format(names)
}

const fa: MessagesDict = {
  filter: 'کدام گفت‌وگوها',
  all: 'همه',
  patients: 'بیماران',
  colleagues: 'همکاران',
  patient: 'بیمار',
  colleague: 'همکار',
  unread: 'خوانده نشده',
  none: 'گفت‌وگویی نیست.',
  back: 'بازگشت به فهرست پیام‌ها',
  toThread: 'بازگشت به گفت‌وگو',
  menu: 'کارهای این پیام',
  placeholder: 'پاسخ در همین گفت‌وگو',
  placeholderTo: (name) => `پاسخ به ${name}`,
  send: 'فرستادن',
  names: list('fa'),
  seesColleague: (names) => `چه کسی این را می‌بیند: ${names}، و مدیر سایت. بیمار نمی‌بیند.`,
  seesAll: 'چه کسی این را می‌بیند: همهٔ کارکنان مطب. بیمار نمی‌بیند.',
  seesPatient: 'چه کسی این را می‌بیند: بیمار (و هر کس با حساب او وارد شود) و کارکنان مطب.',
  yesterday: 'دیروز',
  about: (name) => `دربارهٔ ${name}`,
  language: { fa: 'فارسی', en: 'انگلیسی' },
  aboutPatient: 'دربارهٔ بیمار',
  cancel: 'انصراف',
}

const en: MessagesDict = {
  filter: 'Which conversations',
  all: 'All',
  patients: 'Patients',
  colleagues: 'Colleagues',
  patient: 'Patient',
  colleague: 'Colleague',
  unread: 'Unread',
  // The sentence of an empty conversation: the design names no English one for an empty list.
  none: 'No conversations.',
  back: 'Back to the list of messages',
  toThread: 'Back to the conversation',
  menu: 'Actions for this message',
  placeholder: 'Reply in this conversation',
  // The Persian mockup alone names the patient here; English keeps the approved words.
  placeholderTo: () => 'Reply in this conversation',
  send: 'Send',
  names: list('en-GB'),
  seesColleague: (names) => `Who sees this: ${names}, and the site admin. The patient does not.`,
  seesAll: 'Who sees this: all office staff. The patient does not.',
  seesPatient:
    'Who sees this: the patient (and anyone who signs in to their account) and the office staff.',
  yesterday: 'Yesterday',
  about: (name) => `about ${name}`,
  language: { fa: 'Persian', en: 'English' },
  aboutPatient: 'About a patient',
  cancel: 'Cancel',
}

export const messagesDict = (lang: CoreLang): MessagesDict => (lang === 'fa' ? fa : en)
