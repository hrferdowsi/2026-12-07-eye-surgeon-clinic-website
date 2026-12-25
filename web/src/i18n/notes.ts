// (cr-8-T35) The words of the record's notes, messages and conversation sections and of the
// versions page (staff.fa.html #rec-care, #rec-private, #rec-msgs, #rec-talk; DS-73 to DS-76;
// R73 to R78). Persian first; English pages say the same. "Who sees this" lines (DS-73) are
// whole sentences, joined to their box with aria-describedby.
import type { CoreLang } from '@clinic/shared/core'

export interface NotesDict {
  max: (n: string) => string
  text: { required: string; too_long: string }
  to: { required: string }
  heading: string
  noHeading: string
  you: string
  edited: string
  withdrawn: string
  sharedTag: string
  edit: string
  editSave: string
  cancel: string
  withdraw: string
  share: string
  unshare: string
  versions: string
  /** "Arash Kiani (administrator) for Dr Ferdousi" (R75: acting admin). */
  actingFor: (admin: string, name: string) => string
  problems: { withdrawn: string }
  care: {
    new: string
    label: string
    sees: string
    save: string
    list: string
    none: string
  }
  private: {
    label: string
    sees: string
    save: string
    list: string
    listAdmin: string
    none: string
  }
  messages: {
    new: string
    to: string
    choose: string
    all: string
    label: string
    sees: string
    send: string
    list: string
    none: string
    fromTo: (from: string, to: string) => string
    unread: string
    reply: string
  }
  talk: {
    heading: string
    none: string
    label: string
    sees: string
    question: string
    questionNote: string
    send: string
    waiting: string
    answered: string
    unread: string
    office: string
    patient: string
    shared: string
    sharedNone: string
    sharedNote: string
    /** (cr-9-T4, DS-92, D43, MK-50 strings 6 to 9) The 50 newest lines and the earlier pages. */
    latest: string
    earlier: string
    olderHeading: string
    range: (from: string, to: string) => string
    oneDay: (date: string) => string
    back: string
  }
  /** (cr-8-T35, S55, DS-76) The Messages section and one thread. */
  inbox: {
    title: string
    patients: string
    colleagues: string
    none: string
    answer: string
    about: string
    noPatient: string
    new: string
    newNote: string
    thread: string
    back: string
    replyHeading: string
    threadSees: string
    send: string
  }
  versionsPage: {
    title: string
    kinds: Record<'note' | 'staff_message' | 'patient_message' | 'payment', string>
    version: (n: string) => string
    none: string
    back: string
  }
}

const fa: NotesDict = {
  max: (n) => `حداکثر ${n} حرف`,
  text: { required: 'متن را بنویسید.', too_long: 'متن بیش از اندازه بلند است؛ کوتاه‌ترش کنید.' },
  to: { required: 'گیرندهٔ پیام را انتخاب کنید.' },
  heading: 'عنوان',
  noHeading: 'بدون عنوان',
  you: 'شما',
  edited: 'اصلاح شده',
  withdrawn: 'پس گرفته شد',
  sharedTag: 'برای بیمار دیده می‌شود',
  edit: 'اصلاح',
  editSave: 'ثبت اصلاح',
  cancel: 'انصراف',
  withdraw: 'پس گرفتن',
  share: 'نشان دادن به بیمار',
  unshare: 'برداشتن از صفحهٔ بیمار',
  versions: 'نسخه‌های قبلی',
  actingFor: (admin, name) => `${admin} (مدیر) به جای ${name}`,
  problems: { withdrawn: 'این مورد پس گرفته شده است و دیگر تغییر نمی‌کند.' },
  care: {
    new: 'یادداشت تازه',
    label: 'یادداشت کادر درمان',
    sees: 'چه کسی این را می‌بیند: همهٔ کارکنان مطب. بیمار نمی‌بیند.',
    save: 'ثبت یادداشت',
    list: 'یادداشت‌ها، تازه‌ترین اول',
    none: 'هنوز یادداشتی برای این بیمار نوشته نشده است.',
  },
  private: {
    label: 'یادداشت خصوصی',
    sees: 'چه کسی این را می‌بیند: فقط شما، و مدیر سایت.',
    save: 'ثبت یادداشت خصوصی',
    list: 'یادداشت‌های خصوصی شما',
    listAdmin: 'یادداشت‌های خصوصی',
    none: 'هنوز یادداشت خصوصی ننوشته‌اید.',
  },
  messages: {
    new: 'پیام تازه دربارهٔ این بیمار',
    to: 'به',
    choose: 'انتخاب کنید',
    all: 'همهٔ کارکنان مطب',
    label: 'پیام به همکار',
    sees: 'چه کسی این را می‌بیند: کسی که برایش می‌فرستید (یا همهٔ کارکنان، اگر آن را انتخاب کنید)، و مدیر سایت. بیمار نمی‌بیند.',
    send: 'فرستادن پیام',
    list: 'پیام‌هایی که فرستاده‌اید یا به شما رسیده است',
    none: 'پیامی دربارهٔ این بیمار نیست.',
    fromTo: (from, to) => `${from} به ${to}`,
    unread: 'خوانده نشده',
    reply: 'پاسخ',
  },
  talk: {
    heading: 'گفت‌وگو با بیمار',
    none: 'هنوز پیامی رد و بدل نشده است.',
    label: 'پیام برای بیمار',
    sees: 'چه کسی این را می‌بیند: بیمار (و هر کس با حساب او وارد شود) و کارکنان مطب.',
    question: 'پرسش است: پاسخ بیمار لازم است',
    questionNote:
      'بیمار فقط وقتی این پرسش را می‌بیند که وارد صفحهٔ بیمار شود؛ پیامک یا ایمیلی فرستاده نمی‌شود. اگر فوری است، تماس بگیرید.',
    send: 'فرستادن برای بیمار',
    waiting: 'پرسش: منتظر پاسخ',
    answered: 'پرسش: پاسخ داده شد',
    unread: 'خوانده نشده',
    office: 'مطب',
    patient: 'بیمار',
    shared: 'آنچه از پرونده برای بیمار دیده می‌شود',
    sharedNone: 'هنوز یادداشتی به بیمار نشان داده نشده است.',
    sharedNote:
      'فقط پزشک یادداشت خودش را به بیمار نشان می‌دهد یا برمی‌دارد (از «یادداشت کادر درمان»). یادداشت خصوصی هرگز نشان داده نمی‌شود.',
    latest: '۵۰ پیام آخر را می‌بینید.',
    earlier: 'پیام‌های قدیمی‌تر',
    olderHeading: 'گفت‌وگو با بیمار: پیام‌های قدیمی‌تر',
    range: (from, to) => `از ${from} تا ${to}.`,
    oneDay: (date) => `${date}.`,
    back: 'بازگشت به تازه‌ترین پیام‌ها',
  },
  inbox: {
    title: 'پیام‌ها',
    patients: 'پاسخ‌های تازهٔ بیماران',
    colleagues: 'پیام‌های همکاران',
    none: 'پیام تازه‌ای نیست.',
    answer: 'پاسخ به پرسش',
    about: 'دربارهٔ',
    noPatient: 'بدون بیمار',
    new: 'پیام تازه به همکار',
    newNote:
      'پیام تازه از این‌جا بیمار ندارد (مثلاً پزشک به پزشک)؛ برای پیام دربارهٔ یک بیمار، از پروندهٔ او بنویسید.',
    thread: 'گفت‌وگو با همکاران',
    back: 'بازگشت به پیام‌ها',
    replyHeading: 'پاسخ در همین گفت‌وگو',
    threadSees:
      'چه کسی این را می‌بیند: کسانی که در این گفت‌وگو هستند، و مدیر سایت. بیمار نمی‌بیند.',
    send: 'فرستادن پاسخ',
  },
  versionsPage: {
    title: 'نسخه‌های قبلی',
    kinds: {
      note: 'نسخه‌های قبلی یادداشت',
      staff_message: 'نسخه‌های قبلی پیام به همکار',
      patient_message: 'نسخه‌های قبلی پیام برای بیمار',
      payment: 'نسخه‌های قبلی پرداخت',
    },
    version: (n) => `نسخهٔ ${n}`,
    none: 'این مورد نسخهٔ قبلی ندارد.',
    back: 'بازگشت به پرونده',
  },
}

const en: NotesDict = {
  max: (n) => `Up to ${n} characters`,
  text: { required: 'Write the text.', too_long: 'The text is too long; shorten it.' },
  to: { required: 'Choose who the message is for.' },
  heading: 'Heading',
  noHeading: 'No heading',
  you: 'You',
  edited: 'Edited',
  withdrawn: 'Withdrawn',
  sharedTag: 'Seen by the patient',
  edit: 'Edit',
  editSave: 'Save the change',
  cancel: 'Cancel',
  withdraw: 'Withdraw',
  share: 'Show to the patient',
  unshare: 'Take off the patient’s page',
  versions: 'Earlier versions',
  actingFor: (admin, name) => `${admin} (administrator) for ${name}`,
  problems: { withdrawn: 'This entry was withdrawn and can no longer be changed.' },
  care: {
    new: 'New note',
    label: 'Care team note',
    sees: 'Who sees this: everyone on the office staff. The patient does not.',
    save: 'Save note',
    list: 'Notes, newest first',
    none: 'No notes have been written for this patient yet.',
  },
  private: {
    label: 'Private note',
    sees: 'Who sees this: only you, and the site administrator.',
    save: 'Save private note',
    list: 'Your private notes',
    listAdmin: 'Private notes',
    none: 'You have not written a private note yet.',
  },
  messages: {
    new: 'New message about this patient',
    to: 'To',
    choose: 'Choose',
    all: 'All office staff',
    label: 'Message to a colleague',
    sees: 'Who sees this: the person you send it to (or all staff, if you choose that), and the site administrator. The patient does not.',
    send: 'Send message',
    list: 'Messages you sent or received',
    none: 'No messages about this patient.',
    fromTo: (from, to) => `${from} to ${to}`,
    unread: 'Unread',
    reply: 'Reply',
  },
  talk: {
    heading: 'Conversation with the patient',
    none: 'No messages yet.',
    label: 'Message for the patient',
    sees: 'Who sees this: the patient (and anyone who signs in with their account) and the office staff.',
    question: 'This is a question: the patient needs to answer',
    questionNote:
      'The patient sees this question only when they sign in to their page; no text message or email is sent. If it is urgent, phone them.',
    send: 'Send to the patient',
    waiting: 'Question: waiting for an answer',
    answered: 'Question: answered',
    unread: 'Unread',
    office: 'office',
    patient: 'patient',
    shared: 'What the patient sees of the record',
    sharedNone: 'No note has been shown to the patient yet.',
    sharedNote:
      'Only a doctor shows their own note to the patient or takes it off (from “Care team notes”). A private note is never shown.',
    latest: 'You are seeing the latest 50 messages.',
    earlier: 'Earlier messages',
    olderHeading: 'Conversation with the patient: earlier messages',
    range: (from, to) => `From ${from} to ${to}.`,
    oneDay: (date) => `${date}.`,
    back: 'Back to the latest messages',
  },
  inbox: {
    title: 'Messages',
    patients: 'New replies from patients',
    colleagues: 'Messages from colleagues',
    none: 'No new messages.',
    answer: 'Answer to a question',
    about: 'About',
    noPatient: 'No patient',
    new: 'New message to a colleague',
    newNote:
      'A new message from here is about no patient (doctor to doctor, for example); to write about a patient, write from their record.',
    thread: 'Messages with colleagues',
    back: 'Back to messages',
    replyHeading: 'Reply in this conversation',
    threadSees:
      'Who sees this: the people in this conversation, and the site administrator. The patient does not.',
    send: 'Send reply',
  },
  versionsPage: {
    title: 'Earlier versions',
    kinds: {
      note: 'Earlier versions of the note',
      staff_message: 'Earlier versions of the message to a colleague',
      patient_message: 'Earlier versions of the message for the patient',
      payment: 'Earlier versions of the payment',
    },
    version: (n) => `Version ${n}`,
    none: 'This entry has no earlier version.',
    back: 'Back to the record',
  },
}

export const notesDict = (lang: CoreLang): NotesDict => (lang === 'fa' ? fa : en)
